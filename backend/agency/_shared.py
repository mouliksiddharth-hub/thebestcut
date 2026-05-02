"""
Shared state, helpers, and request models for the agency package.

The real `db`, `EMERGENT_LLM_KEY`, and `UPLOADS_DIR` values are populated by
`init()` at FastAPI startup. Submodules access them via
`from . import _shared as s` and reference `s.db` / `s.UPLOADS_DIR` / etc.
so they always see the live, post-init values (a plain `from . import db`
would capture the stale `None` binding).
"""
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime, timezone
from llm_shim import LlmChat, UserMessage  # re-exported for submodules
import os
import uuid
import json
import asyncio  # noqa: F401  re-exported in case future submodules use it
import logging

logger = logging.getLogger("agency")

router = APIRouter(prefix="/agency", tags=["agency"])

# ── Live state (set at startup by init() called from server.py) ────────────
db = None
EMERGENT_LLM_KEY = ""
UPLOADS_DIR = None


def init(database, llm_key, uploads_dir):
    """Wire runtime dependencies into the shared module.

    Called once from server.py at startup. After this returns, every
    submodule that does `from . import _shared as s` will see the live
    references on attribute access (s.db, s.UPLOADS_DIR, ...).
    """
    global db, EMERGENT_LLM_KEY, UPLOADS_DIR
    db = database
    EMERGENT_LLM_KEY = llm_key
    UPLOADS_DIR = uploads_dir


# ============ CREDIT GATING ============
# Every AI / image / render action in Agency Mode costs credits. Non-admin
# users without enough credits are blocked with HTTP 402 before any
# expensive work starts. Admins (from ADMIN_EMAILS env) bypass all charges.
# Non-generative actions (uploads, approvals, comments, lists, PUTs) remain free.

_ADMIN_EMAILS = {
    e.strip().lower()
    for e in os.environ.get("ADMIN_EMAILS", "").split(",")
    if e.strip()
}

AGENCY_COSTS = {
    # Brief stage
    "brief_parse":                    50,
    "brief_reference_video":          100,
    "brief_brand_guidelines_parse":   50,
    "brief_brand_guidelines_summary": 50,
    # Character stage
    "character_ai_suggest":           100,
    "character_guide_write":          100,
    "character_guide_upload_parse":   100,
    "character_guide_enhance":        100,
    # Script stage
    "script_upload_parse":            50,
    "script_write":                   100,
    "script_enhance":                 100,
    "script_generate":                200,
    # Storyboard stage
    "storyboard_generate":            500,
    # PM / feedback assistants
    "pm_chat":                        10,
    "feedback_summary":               50,
}


def _is_admin(user: dict) -> bool:
    return (user.get("email") or "").lower() in _ADMIN_EMAILS


async def _charge_or_block(user: dict, action_key: str) -> int:
    """Validate & deduct credits for an Agency action. Raises 402 if the user
    can't afford it. Admins bypass entirely (returns 0). Returns the cost
    deducted so callers can refund via `_refund()` on failure."""
    if _is_admin(user):
        return 0
    cost = AGENCY_COSTS.get(action_key, 0)
    if cost <= 0:
        return 0
    fresh = await db.users.find_one(
        {"user_id": user["user_id"]},
        {"_id": 0, "credits": 1, "credits_remaining": 1},
    ) or {}
    available = fresh.get("credits_remaining")
    if available is None:
        available = fresh.get("credits", 0) or 0
    if available < cost:
        raise HTTPException(
            status_code=402,
            detail=(f"Insufficient credits. '{action_key}' costs {cost} credits, "
                    f"you have {available}. Top up to continue."),
        )
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$inc": {"credits": -cost, "credits_remaining": -cost},
         "$push": {"credit_history": {
             "amount": -cost,
             "description": f"Agency · {action_key}",
             "timestamp": datetime.now(timezone.utc).isoformat(),
         }}},
    )
    return cost


async def _refund(user: dict, cost: int):
    """Refund a previously-deducted charge (e.g. after an LLM/fal failure)."""
    if cost > 0 and not _is_admin(user):
        await db.users.update_one(
            {"user_id": user["user_id"]},
            {"$inc": {"credits": cost, "credits_remaining": cost}},
        )


# ============ MODELS ============

PIPELINE_STAGES = ["brief", "script", "character", "storyboard", "production", "delivery"]


class CreateAgencyRequest(BaseModel):
    name: str


class CreateProjectRequest(BaseModel):
    name: str
    description: Optional[str] = ""
    client_name: Optional[str] = ""


class BriefSubmitRequest(BaseModel):
    raw_text: str


class CharacterVersionRequest(BaseModel):
    image_url: str
    notes: Optional[str] = ""


class CharacterStatusRequest(BaseModel):
    status: str  # pending, changes_requested, approved
    tags: Optional[List[str]] = []


class CommentRequest(BaseModel):
    stage: str
    target_id: Optional[str] = None
    text: str
    mentions: Optional[List[str]] = []


class StageApprovalRequest(BaseModel):
    approved: bool
    notes: Optional[str] = ""
    action: Optional[str] = ""  # "approve" | "request_changes" | "reject"


class InviteMemberRequest(BaseModel):
    email: str
    role: str  # client, vendor
    name: Optional[str] = ""


# ============ AUTH HELPER ============

async def get_current_user(request: Request):
    session_token = request.cookies.get("session_token")
    if not session_token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            session_token = auth_header[7:]
    if not session_token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    session = await db.user_sessions.find_one({"session_token": session_token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")

    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


async def require_paid_user(request: Request):
    """Auth + credit gate for any **write** action in Agency Mode.

    Rules (per product owner):
    - Admins (in ADMIN_EMAILS) always pass with unlimited access.
    - Everyone else must have `credits_remaining > 0` to mutate anything —
      create an agency, create/edit a project, run AI, upload a file, etc.
    - 0-credit users get HTTP 402 → frontend axios interceptor pops the
      global `<CreditPaywall />` so they can top up.
    - GET endpoints stay open (still use `get_current_user`) so 0-credit
      users can navigate the UI as a "demo" but can't actually do anything.
    """
    user = await get_current_user(request)
    if _is_admin(user):
        return user
    fresh = await db.users.find_one(
        {"user_id": user["user_id"]},
        {"_id": 0, "credits": 1, "credits_remaining": 1},
    ) or {}
    available = fresh.get("credits_remaining")
    if available is None:
        available = fresh.get("credits", 0) or 0
    if available <= 0:
        raise HTTPException(
            status_code=402,
            detail=("Agency Mode is in demo mode for free accounts. "
                    "Top up credits to create projects, run AI, or upload files."),
        )
    return user
