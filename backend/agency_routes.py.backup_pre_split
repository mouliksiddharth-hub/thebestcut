from fastapi import APIRouter, HTTPException, Request, UploadFile, File, Form
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone
from motor.motor_asyncio import AsyncIOMotorClient
from llm_shim import LlmChat, UserMessage
import os
import uuid
import json
import asyncio
import logging

logger = logging.getLogger("agency")

router = APIRouter(prefix="/agency", tags=["agency"])

# These will be set from server.py
db = None
EMERGENT_LLM_KEY = ""
UPLOADS_DIR = None

def init(database, llm_key, uploads_dir):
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
    # Re-read the user to avoid stale credit values inside this request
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

# ============ AGENCY CRUD ============

@router.post("/create")
async def create_agency(req: CreateAgencyRequest, request: Request):
    user = await get_current_user(request)
    
    existing = await db.agencies.find_one({"created_by": user["user_id"]}, {"_id": 0})
    if existing:
        return existing
    
    agency = {
        "agency_id": f"agency_{uuid.uuid4().hex[:12]}",
        "name": req.name,
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.agencies.insert_one(agency)
    
    await db.agency_members.insert_one({
        "agency_id": agency["agency_id"],
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user.get("name", ""),
        "role": "admin",
        "joined_at": datetime.now(timezone.utc).isoformat()
    })
    
    return {k: v for k, v in agency.items() if k != "_id"}

@router.get("/me")
async def get_my_agency(request: Request):
    user = await get_current_user(request)
    
    member = await db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        return {"agency": None, "role": None}
    
    agency = await db.agencies.find_one({"agency_id": member["agency_id"]}, {"_id": 0})
    return {"agency": agency, "role": member["role"], "user": user}

# ============ PROJECTS ============

@router.post("/projects")
async def create_project(req: CreateProjectRequest, request: Request):
    user = await get_current_user(request)
    member = await db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    stages = {}
    for stage in PIPELINE_STAGES:
        stages[stage] = {
            "status": "locked" if stage != "brief" else "active",
            "approved": False,
            "approved_by": None,
            "approved_at": None
        }
    
    project = {
        "project_id": f"proj_{uuid.uuid4().hex[:12]}",
        "agency_id": member["agency_id"],
        "name": req.name,
        "description": req.description,
        "client_name": req.client_name,
        "current_stage": "brief",
        "stages": stages,
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.projects.insert_one(project)
    return {k: v for k, v in project.items() if k != "_id"}

@router.get("/projects")
async def list_projects(request: Request):
    user = await get_current_user(request)
    member = await db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    projects = await db.projects.find({"agency_id": member["agency_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return projects

@router.get("/projects/{project_id}")
async def get_project(project_id: str, request: Request):
    user = await get_current_user(request)
    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project

class RenameProjectRequest(BaseModel):
    name: str

@router.put("/projects/{project_id}/rename")
async def rename_project(project_id: str, body: RenameProjectRequest, request: Request):
    """Rename a project."""
    user = await get_current_user(request)
    if not body.name.strip():
        raise HTTPException(status_code=400, detail="Name cannot be empty")
    await db.projects.update_one(
        {"project_id": project_id},
        {"$set": {"name": body.name.strip()}}
    )
    updated = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    return updated

# ============ BRIEF INTAKE + AI ============

@router.post("/projects/{project_id}/brief")
async def submit_brief(project_id: str, req: BriefSubmitRequest, request: Request):
    user = await get_current_user(request)
    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    parsed_data = {}
    ai_summary = ""
    
    if EMERGENT_LLM_KEY:
        await _charge_or_block(user, 'brief_parse')
        try:
            chat = LlmChat(
                api_key=EMERGENT_LLM_KEY,
                session_id=f"brief_parse_{uuid.uuid4().hex[:8]}",
                system_message="You are a creative brief analyst for video ad projects. Extract structured information from briefs and return valid JSON only."
            ).with_model("openai", "gpt-4o-mini")
            prompt = f"""Analyze this creative brief for a video ad project. Extract structured information and return ONLY valid JSON (no markdown, no code blocks).

Brief:
{req.raw_text}

Return this exact JSON structure:
{{
  "character_profile": "description of the main character/persona (age, gender, ethnicity, style)",
  "tone": "the overall tone/mood (e.g., casual, emotional, humorous, aspirational)",
  "platform": "target platform (e.g., Instagram Reels, YouTube Shorts, TikTok)",
  "target_audience": "who this ad is targeting",
  "visual_references": "any visual style notes or references mentioned",
  "key_message": "the core message or CTA",
  "brand_values": "brand values or constraints mentioned",
  "summary": "a 2-3 sentence summary of the brief"
}}"""
            
            response = await chat.send_message(UserMessage(text=prompt))
            
            response_text = response.strip()
            if response_text.startswith("```"):
                response_text = response_text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
            
            parsed_data = json.loads(response_text)
            ai_summary = parsed_data.get("summary", "")
        except Exception as e:
            logger.error(f"AI brief parsing failed: {e}")
            parsed_data = {
                "character_profile": "",
                "tone": "",
                "platform": "",
                "target_audience": "",
                "visual_references": "",
                "key_message": "",
                "brand_values": "",
                "summary": "AI parsing failed — please fill in manually."
            }
            ai_summary = "AI parsing unavailable"
    
    brief = {
        "brief_id": f"brief_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "raw_text": req.raw_text,
        "parsed_data": parsed_data,
        "ai_summary": ai_summary,
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    existing = await db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    if existing:
        await db.briefs.update_one(
            {"project_id": project_id},
            {"$set": {
                "raw_text": req.raw_text,
                "parsed_data": parsed_data,
                "ai_summary": ai_summary,
                "updated_at": datetime.now(timezone.utc).isoformat()
            }}
        )
        updated = await db.briefs.find_one({"project_id": project_id}, {"_id": 0})
        return updated
    
    await db.briefs.insert_one(brief)
    return {k: v for k, v in brief.items() if k != "_id"}

@router.get("/projects/{project_id}/brief")
async def get_brief(project_id: str, request: Request):
    user = await get_current_user(request)
    brief = await db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    if not brief:
        return {"brief": None}
    return brief

@router.put("/projects/{project_id}/brief/fields")
async def update_brief_fields(project_id: str, request: Request):
    user = await get_current_user(request)
    body = await request.json()
    
    brief = await db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    if not brief:
        raise HTTPException(status_code=404, detail="Brief not found")
    
    parsed = brief.get("parsed_data", {})
    parsed.update(body)
    
    await db.briefs.update_one(
        {"project_id": project_id},
        {"$set": {"parsed_data": parsed, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    
    updated = await db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    return updated

# ============ BRIEF ATTACHMENTS (Reference Videos + Brand Guidelines) ============

@router.post("/projects/{project_id}/brief/reference-video")
async def upload_reference_video(project_id: str, request: Request, file: UploadFile = File(...), notes: str = Form("")):
    """Upload a reference video (max 3 per project)"""
    user = await get_current_user(request)
    
    existing = await db.brief_attachments.find(
        {"project_id": project_id, "type": "reference_video"}, {"_id": 0}
    ).to_list(10)
    if len(existing) >= 3:
        raise HTTPException(status_code=400, detail="Maximum 3 reference videos allowed")
    
    ext = file.filename.split(".")[-1].lower()
    if ext not in ["mp4", "mov", "webm", "avi"]:
        raise HTTPException(status_code=400, detail="Supported: mp4, mov, webm, avi")
    
    filename = f"refvid_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = UPLOADS_DIR / filename
    with open(filepath, "wb") as f:
        content = await file.read()
        f.write(content)
    
    attachment = {
        "attachment_id": f"att_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "type": "reference_video",
        "file_url": f"/api/uploads/{filename}",
        "original_name": file.filename,
        "notes": notes,
        "uploaded_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.brief_attachments.insert_one(attachment)
    return {k: v for k, v in attachment.items() if k != "_id"}

@router.post("/projects/{project_id}/brief/brand-guidelines")
async def upload_brand_guidelines(project_id: str, request: Request, file: UploadFile = File(...)):
    """Upload brand guidelines file (max 1, replaces existing)"""
    user = await get_current_user(request)
    
    ext = file.filename.split(".")[-1].lower()
    if ext not in ["pdf", "png", "jpg", "jpeg", "webp", "doc", "docx", "txt"]:
        raise HTTPException(status_code=400, detail="Supported: pdf, png, jpg, webp, doc, docx, txt")
    
    filename = f"brand_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = UPLOADS_DIR / filename
    with open(filepath, "wb") as f:
        content = await file.read()
        f.write(content)
    
    # If text-readable, generate AI summary
    ai_summary = ""
    if ext in ["txt"] and EMERGENT_LLM_KEY:
        await _charge_or_block(user, 'brief_brand_guidelines_parse')
        try:
            text_content = content.decode("utf-8", errors="ignore")[:3000]
            chat = LlmChat(
                api_key=EMERGENT_LLM_KEY,
                session_id=f"brand_sum_{uuid.uuid4().hex[:8]}",
                system_message="You summarize brand guidelines into concise, actionable briefs for creative teams."
            ).with_model("openai", "gpt-4o-mini")
            response = await chat.send_message(UserMessage(
                text=f"Summarize these brand guidelines in 3-5 key points for a video production team:\n\n{text_content}"
            ))
            ai_summary = response.strip()
        except Exception as e:
            logger.error(f"Brand guidelines summary failed: {e}")
    
    # Remove previous brand guidelines
    await db.brief_attachments.delete_many({"project_id": project_id, "type": "brand_guidelines"})
    
    attachment = {
        "attachment_id": f"att_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "type": "brand_guidelines",
        "file_url": f"/api/uploads/{filename}",
        "original_name": file.filename,
        "ai_summary": ai_summary,
        "uploaded_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.brief_attachments.insert_one(attachment)
    return {k: v for k, v in attachment.items() if k != "_id"}

@router.post("/projects/{project_id}/brief/brand-guidelines/summarize")
async def summarize_brand_guidelines(project_id: str, request: Request):
    """AI-summarize the uploaded brand guidelines"""
    user = await get_current_user(request)
    
    bg = await db.brief_attachments.find_one(
        {"project_id": project_id, "type": "brand_guidelines"}, {"_id": 0}
    )
    if not bg:
        raise HTTPException(status_code=404, detail="No brand guidelines uploaded")
    
    body = await request.json()
    manual_text = body.get("text", "")
    
    if not manual_text and not EMERGENT_LLM_KEY:
        raise HTTPException(status_code=400, detail="Provide text or enable AI")
    
    await _charge_or_block(user, 'brief_brand_guidelines_summary')
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"brand_sum_{uuid.uuid4().hex[:8]}",
            system_message="You summarize brand guidelines into concise, actionable briefs for creative teams."
        ).with_model("openai", "gpt-4o-mini")
        
        prompt_text = manual_text if manual_text else f"Brand guidelines file: {bg.get('original_name', 'unknown')}. Provide a general brand guidelines summary template covering colors, typography, tone of voice, logo usage, and dos/donts."
        
        response = await chat.send_message(UserMessage(
            text=f"Summarize these brand guidelines in 3-5 key points for a video production team:\n\n{prompt_text}"
        ))
        ai_summary = response.strip()
    except Exception as e:
        logger.error(f"Brand guidelines summary failed: {e}")
        ai_summary = "Unable to generate summary"
    
    await db.brief_attachments.update_one(
        {"attachment_id": bg["attachment_id"]},
        {"$set": {"ai_summary": ai_summary}}
    )
    
    updated = await db.brief_attachments.find_one({"attachment_id": bg["attachment_id"]}, {"_id": 0})
    return updated

@router.get("/projects/{project_id}/brief/attachments")
async def list_brief_attachments(project_id: str, request: Request):
    user = await get_current_user(request)
    attachments = await db.brief_attachments.find({"project_id": project_id}, {"_id": 0}).sort("created_at", 1).to_list(10)
    return attachments

@router.delete("/projects/{project_id}/brief/attachments/{attachment_id}")
async def delete_brief_attachment(project_id: str, attachment_id: str, request: Request):
    user = await get_current_user(request)
    att = await db.brief_attachments.find_one({"attachment_id": attachment_id, "project_id": project_id}, {"_id": 0})
    if not att:
        raise HTTPException(status_code=404, detail="Attachment not found")
    if att.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete this")
    await db.brief_attachments.delete_one({"attachment_id": attachment_id, "project_id": project_id})
    return {"deleted": True}

# ============ CHARACTERS ============

@router.post("/projects/{project_id}/characters")
async def add_character(project_id: str, request: Request):
    user = await get_current_user(request)
    body = await request.json()
    
    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    existing = await db.characters.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    version_num = len(existing) + 1
    
    character = {
        "character_id": f"char_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version_num,
        "image_url": body.get("image_url", ""),
        "notes": body.get("notes", ""),
        "status": "pending",
        "tags": [],
        "locked": False,
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.characters.insert_one(character)
    return {k: v for k, v in character.items() if k != "_id"}

@router.get("/projects/{project_id}/characters")
async def list_characters(project_id: str, request: Request):
    user = await get_current_user(request)
    chars = await db.characters.find({"project_id": project_id}, {"_id": 0}).sort("version", 1).to_list(100)
    return chars

@router.put("/projects/{project_id}/characters/{character_id}/lock")
async def lock_character(project_id: str, character_id: str, request: Request):
    """Lock one character as the final approved version. Unlocks all others."""
    user = await get_current_user(request)
    
    # Unlock all characters for this project
    await db.characters.update_many(
        {"project_id": project_id},
        {"$set": {"locked": False}}
    )
    # Lock the selected one and set it to approved
    await db.characters.update_one(
        {"character_id": character_id, "project_id": project_id},
        {"$set": {"locked": True, "status": "approved"}}
    )
    
    chars = await db.characters.find({"project_id": project_id}, {"_id": 0}).sort("version", 1).to_list(100)
    return chars

@router.put("/projects/{project_id}/characters/{character_id}/status")
async def update_character_status(project_id: str, character_id: str, req: CharacterStatusRequest, request: Request):
    user = await get_current_user(request)
    
    update_data = {"status": req.status}
    if req.tags:
        update_data["tags"] = req.tags
    
    await db.characters.update_one(
        {"character_id": character_id, "project_id": project_id},
        {"$set": update_data}
    )
    
    char = await db.characters.find_one({"character_id": character_id}, {"_id": 0})
    return char

@router.post("/projects/{project_id}/characters/{character_id}/ai-suggest")
async def ai_suggest_character(project_id: str, character_id: str, request: Request):
    user = await get_current_user(request)
    
    char = await db.characters.find_one({"character_id": character_id}, {"_id": 0})
    if not char:
        raise HTTPException(status_code=404, detail="Character not found")
    
    brief = await db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    brief_context = brief.get("parsed_data", {}) if brief else {}
    
    body = await request.json()
    feedback = body.get("feedback", "")
    
    await _charge_or_block(user, 'character_ai_suggest')
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"char_suggest_{uuid.uuid4().hex[:8]}",
            system_message="You are a creative director reviewing character designs for video ads. Provide specific, actionable feedback."
        ).with_model("openai", "gpt-4o-mini")
        prompt = f"""You are a creative director reviewing a character design for a video ad.

Brief context: {json.dumps(brief_context)}
Character version: v{char.get('version', 1)}
Current tags: {char.get('tags', [])}
Feedback: {feedback}

Suggest 3-5 specific, actionable improvements. Return ONLY valid JSON:
{{
  "suggestions": [
    "specific improvement 1",
    "specific improvement 2",
    "specific improvement 3"
  ],
  "overall_note": "brief overall assessment"
}}"""
        
        response = await chat.send_message(UserMessage(text=prompt))
        
        text = response.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        
        return json.loads(text)
    except Exception as e:
        logger.error(f"AI character suggestion failed: {e}")
        return {"suggestions": ["AI suggestions temporarily unavailable"], "overall_note": ""}

@router.delete("/projects/{project_id}/characters/{character_id}")
async def delete_character(project_id: str, character_id: str, request: Request):
    """Delete a character version. Only the uploader can delete."""
    user = await get_current_user(request)
    char = await db.characters.find_one({"character_id": character_id, "project_id": project_id}, {"_id": 0})
    if not char:
        raise HTTPException(status_code=404, detail="Character not found")
    if char.get("created_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete this")
    if char.get("locked"):
        raise HTTPException(status_code=400, detail="Cannot delete a locked character")
    await db.characters.delete_one({"character_id": character_id, "project_id": project_id})
    return {"deleted": True}

@router.put("/projects/{project_id}/characters/{character_id}/undo-changes")
async def undo_character_changes(project_id: str, character_id: str, request: Request):
    """Undo a change request: revert status to pending, clear tags, delete associated feedback comment."""
    user = await get_current_user(request)
    char = await db.characters.find_one({"character_id": character_id, "project_id": project_id}, {"_id": 0})
    if not char:
        raise HTTPException(status_code=404, detail="Character not found")
    if char.get("status") != "changes_requested":
        raise HTTPException(status_code=400, detail="No change request to undo")

    await db.characters.update_one(
        {"character_id": character_id, "project_id": project_id},
        {"$set": {"status": "pending", "tags": []}}
    )

    # Delete the most recent feedback comment targeting this character by this user
    latest_comment = await db.comments.find_one(
        {"project_id": project_id, "stage": "character", "target_id": character_id, "author_id": user["user_id"]},
        {"_id": 0},
        sort=[("created_at", -1)]
    )
    deleted_comment = None
    if latest_comment:
        await db.comments.delete_one({"comment_id": latest_comment["comment_id"]})
        deleted_comment = latest_comment.get("comment_id")

    updated = await db.characters.find_one({"character_id": character_id}, {"_id": 0})
    return {"character": updated, "deleted_comment": deleted_comment}

# ============ CHARACTER GUIDE (Text Description) ============

@router.get("/projects/{project_id}/character/guide")
async def get_character_guide(project_id: str, request: Request):
    """Get the character guide text for a project."""
    user = await get_current_user(request)
    guide = await db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    return guide or {"project_id": project_id, "content": "", "source": None}

class WriteGuideRequest(BaseModel):
    content: str

@router.post("/projects/{project_id}/character/guide/write")
async def write_character_guide(project_id: str, body: WriteGuideRequest, request: Request):
    """Write or update the character guide. AI-formats to industry standard."""
    user = await get_current_user(request)

    # AI-format into proper character breakdown
    formatted = body.content
    if body.content.strip():
        await _charge_or_block(user, 'character_guide_write')
        try:
            chat = LlmChat(
                api_key=EMERGENT_LLM_KEY,
                session_id=f"char_guide_{uuid.uuid4().hex[:8]}",
                system_message="You format character descriptions into professional ad/film industry character breakdowns. Return ONLY the formatted text, no JSON."
            ).with_model("openai", "gpt-4o-mini")

            prompt = f"""Format this character description into a professional ad/film industry character breakdown.

Use this structure for EACH character:
CHARACTER NAME
Role: [their role in the ad]
Age/Demo: [age range, demographic]
Appearance: [physical description — build, hair, skin, clothing, styling]
Personality: [traits, energy, vibe]
Delivery: [how they speak — tone, pace, accent, mannerisms]
Wardrobe: [specific clothing/styling notes]
Key Actions: [what they do in the ad]

If there are multiple characters, separate each with a line break.
Keep it concise but detailed enough for casting and wardrobe departments.

Raw text:
{body.content[:4000]}"""

            response = await chat.send_message(UserMessage(text=prompt))
            formatted = response.strip()
        except Exception as e:
            logger.error(f"AI character guide formatting failed: {e}")

    guide = await db.character_guides.find_one({"project_id": project_id})
    if guide:
        await db.character_guides.update_one(
            {"project_id": project_id},
            {"$set": {"content": formatted, "raw_text": body.content, "source": "manual", "updated_by": user["user_id"], "updated_at": datetime.now(timezone.utc).isoformat()}}
        )
    else:
        await db.character_guides.insert_one({
            "project_id": project_id,
            "content": formatted,
            "raw_text": body.content,
            "source": "manual",
            "created_by": user["user_id"],
            "updated_by": user["user_id"],
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat()
        })
    result = await db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    return result

@router.post("/projects/{project_id}/character/guide/upload")
async def upload_character_guide(project_id: str, request: Request):
    """Upload a doc/pdf/txt as the character guide. AI-formats to industry standard."""
    user = await get_current_user(request)
    form = await request.form()
    file = form.get("file")
    if not file:
        raise HTTPException(status_code=400, detail="No file provided")

    content = await file.read()
    ext = os.path.splitext(file.filename)[1].lower()
    filename = f"char_guide_{uuid.uuid4().hex[:8]}{ext}"
    filepath = os.path.join(UPLOADS_DIR, filename)
    with open(filepath, "wb") as f:
        f.write(content)

    extracted = ""
    if ext in [".txt", ".md"]:
        extracted = content.decode("utf-8", errors="ignore")
    elif ext == ".pdf":
        try:
            from PyPDF2 import PdfReader
            reader = PdfReader(filepath)
            pages = []
            for page in reader.pages:
                t = page.extract_text() or ""
                cleaned = t.replace(" \n", " ").replace("\n ", " ").replace("\n\n", "||PARA||").replace("\n", " ").replace("||PARA||", "\n\n")
                pages.append(cleaned.strip())
            extracted = "\n\n".join(pages)
        except Exception as e:
            logger.error(f"PDF extraction failed: {e}")
            extracted = ""
    else:
        extracted = content.decode("utf-8", errors="ignore")

    # AI-format
    formatted = extracted
    if extracted.strip():
        await _charge_or_block(user, 'character_guide_upload_parse')
        try:
            chat = LlmChat(
                api_key=EMERGENT_LLM_KEY,
                session_id=f"char_guide_upload_{uuid.uuid4().hex[:8]}",
                system_message="You format character descriptions into professional ad/film industry character breakdowns. Return ONLY the formatted text, no JSON."
            ).with_model("openai", "gpt-4o-mini")

            prompt = f"""Format this character description into a professional ad/film industry character breakdown.

Use this structure for EACH character:
CHARACTER NAME
Role: [their role in the ad]
Age/Demo: [age range, demographic]
Appearance: [physical description — build, hair, skin, clothing, styling]
Personality: [traits, energy, vibe]
Delivery: [how they speak — tone, pace, accent, mannerisms]
Wardrobe: [specific clothing/styling notes]
Key Actions: [what they do in the ad]

If there are multiple characters, separate each with a line break.
Keep it concise but detailed enough for casting and wardrobe departments.

Raw text:
{extracted[:4000]}"""

            response = await chat.send_message(UserMessage(text=prompt))
            formatted = response.strip()
        except Exception as e:
            logger.error(f"AI character guide upload formatting failed: {e}")

    guide = await db.character_guides.find_one({"project_id": project_id})
    if guide:
        await db.character_guides.update_one(
            {"project_id": project_id},
            {"$set": {"content": formatted, "raw_text": extracted, "source": "uploaded", "source_file": file.filename, "updated_by": user["user_id"], "updated_at": datetime.now(timezone.utc).isoformat()}}
        )
    else:
        await db.character_guides.insert_one({
            "project_id": project_id,
            "content": formatted,
            "raw_text": extracted,
            "source": "uploaded",
            "source_file": file.filename,
            "created_by": user["user_id"],
            "updated_by": user["user_id"],
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat()
        })
    result = await db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    return result

@router.post("/projects/{project_id}/character/guide/enhance")
async def enhance_character_guide(project_id: str, request: Request):
    """AI-enhance the existing character guide into a richer, more detailed breakdown."""
    user = await get_current_user(request)

    guide = await db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    if not guide or not guide.get("content", "").strip():
        raise HTTPException(status_code=400, detail="No character guide to enhance")

    brief = await db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    brief_context = brief.get("parsed_data", {}) if brief else {}

    await _charge_or_block(user, 'character_guide_enhance')
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"char_enhance_{uuid.uuid4().hex[:8]}",
            system_message="You enhance character breakdowns for ad/film production. Return ONLY the enhanced formatted text."
        ).with_model("openai", "gpt-4o-mini")

        prompt = f"""Enhance this character breakdown with richer detail for casting, wardrobe, and direction teams.

Brief context: {json.dumps(brief_context)}

Current character guide:
{guide['content'][:4000]}

Make it more detailed and production-ready. For each character include:
CHARACTER NAME (IN CAPS)
Role: [expanded role description]
Age/Demo: [specific age range, demographic details]
Appearance: [detailed physical — build, height, hair color/style, skin tone, distinguishing features]
Personality: [deeper personality traits, energy level, emotional range]
Delivery: [specific tone, pace, accent notes, mannerisms, expressions]
Wardrobe: [detailed clothing, colors, styling, accessories]
Key Actions: [specific actions, gestures, movements in the ad]
Casting Notes: [what to look for in auditions]

Return ONLY the enhanced text."""

        response = await chat.send_message(UserMessage(text=prompt))
        formatted = response.strip()
    except Exception as e:
        logger.error(f"AI character guide enhance failed: {e}")
        raise HTTPException(status_code=500, detail="Enhancement failed")

    await db.character_guides.update_one(
        {"project_id": project_id},
        {"$set": {"content": formatted, "source": "ai_enhanced", "updated_by": user["user_id"], "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    result = await db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    return result

@router.put("/projects/{project_id}/character/guide/edit")
async def edit_character_guide(project_id: str, request: Request):
    """Directly edit the character guide content."""
    user = await get_current_user(request)
    body = await request.json()
    content = body.get("content", "")
    guide = await db.character_guides.find_one({"project_id": project_id})
    if guide:
        await db.character_guides.update_one(
            {"project_id": project_id},
            {"$set": {"content": content, "updated_by": user["user_id"], "updated_at": datetime.now(timezone.utc).isoformat()}}
        )
    else:
        await db.character_guides.insert_one({
            "project_id": project_id,
            "content": content,
            "raw_text": content,
            "source": "manual",
            "created_by": user["user_id"],
            "updated_by": user["user_id"],
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat()
        })
    result = await db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    return result


# ============ APPROVAL GATES ============

@router.put("/projects/{project_id}/stages/{stage}/approve")
async def approve_stage(project_id: str, stage: str, req: StageApprovalRequest, request: Request):
    user = await get_current_user(request)
    
    if stage not in PIPELINE_STAGES:
        raise HTTPException(status_code=400, detail=f"Invalid stage: {stage}")
    
    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    stages = project.get("stages", {})
    
    if req.approved:
        # Check if a final selection is locked for stages that require it
        if stage == "character":
            locked = await db.characters.find_one({"project_id": project_id, "locked": True}, {"_id": 0})
            if not locked:
                raise HTTPException(status_code=400, detail="Lock a final character before approving this stage")
        elif stage == "storyboard":
            locked = await db.storyboards.find_one({"project_id": project_id, "locked": True}, {"_id": 0})
            if not locked:
                raise HTTPException(status_code=400, detail="Lock a final storyboard before approving this stage")
        elif stage == "script":
            locked = await db.scripts.find_one({"project_id": project_id, "locked": True}, {"_id": 0})
            if not locked:
                raise HTTPException(status_code=400, detail="Lock a final script before approving this stage")
        
        stages[stage]["status"] = "completed"
        stages[stage]["approved"] = True
        stages[stage]["approved_by"] = user["user_id"]
        stages[stage]["approved_at"] = datetime.now(timezone.utc).isoformat()
        
        stage_idx = PIPELINE_STAGES.index(stage)
        if stage_idx < len(PIPELINE_STAGES) - 1:
            next_stage = PIPELINE_STAGES[stage_idx + 1]
            stages[next_stage]["status"] = "active"
            current_stage = next_stage
        else:
            current_stage = stage
    else:
        if req.action == "reject":
            stages[stage]["status"] = "rejected"
            stages[stage]["approved"] = False
            stages[stage]["rejected_by"] = user["user_id"]
            stages[stage]["rejected_at"] = datetime.now(timezone.utc).isoformat()
        else:
            stages[stage]["status"] = "changes_requested"
            stages[stage]["approved"] = False
        current_stage = stage
    
    await db.projects.update_one(
        {"project_id": project_id},
        {"$set": {"stages": stages, "current_stage": current_stage}}
    )
    
    updated = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    
    # Add vendor invite suggestion after brief approval
    suggest_vendor_invite = False
    if stage == "brief" and req.approved:
        members = await db.agency_members.find({"agency_id": updated.get("agency_id"), "role": "vendor"}, {"_id": 0}).to_list(1)
        if not members:
            suggest_vendor_invite = True
    
    result = {**updated, "suggest_vendor_invite": suggest_vendor_invite}
    return result

@router.put("/projects/{project_id}/stages/{stage}/unlock")
async def unlock_stage(project_id: str, stage: str, request: Request):
    """Unlock/unapprove a stage, reverting it to active and re-locking subsequent stages."""
    user = await get_current_user(request)
    if stage not in PIPELINE_STAGES:
        raise HTTPException(status_code=400, detail=f"Invalid stage: {stage}")
    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    stages = project.get("stages", {})
    if not stages.get(stage, {}).get("approved"):
        raise HTTPException(status_code=400, detail="Stage is not approved")

    # Revert this stage to active
    stages[stage]["status"] = "active"
    stages[stage]["approved"] = False
    stages[stage].pop("approved_by", None)
    stages[stage].pop("approved_at", None)

    # Re-lock all subsequent stages (set to locked, unapproved)
    stage_idx = PIPELINE_STAGES.index(stage)
    for s in PIPELINE_STAGES[stage_idx + 1:]:
        stages[s]["status"] = "locked"
        stages[s]["approved"] = False
        stages[s].pop("approved_by", None)
        stages[s].pop("approved_at", None)

    await db.projects.update_one(
        {"project_id": project_id},
        {"$set": {"stages": stages, "current_stage": stage}}
    )
    updated = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    return updated


@router.delete("/projects/{project_id}/stages/{stage}/reset")
async def reset_stage(project_id: str, stage: str, request: Request):
    """Reset a stage: delete all data for that stage and revert its approval status."""
    user = await get_current_user(request)

    if stage not in PIPELINE_STAGES:
        raise HTTPException(status_code=400, detail=f"Invalid stage: {stage}")

    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Delete stage-specific data
    if stage == "brief":
        await db.briefs.delete_many({"project_id": project_id})
        await db.brief_attachments.delete_many({"project_id": project_id})
    elif stage == "character":
        await db.characters.delete_many({"project_id": project_id})
    elif stage == "storyboard":
        await db.storyboards.delete_many({"project_id": project_id})
        await db.storyboard_references.delete_many({"project_id": project_id})
    elif stage == "script":
        await db.scripts.delete_many({"project_id": project_id})
    elif stage == "production":
        await db.production_files.delete_many({"project_id": project_id})
    elif stage == "delivery":
        await db.delivery_reviews.delete_many({"project_id": project_id})
        await db.delivery_files.delete_many({"project_id": project_id})

    # Delete comments for this stage
    await db.comments.delete_many({"project_id": project_id, "stage": stage})

    # Revert stage approval
    stages = project.get("stages", {})
    stages[stage]["approved"] = False
    stages[stage]["approved_by"] = None
    stages[stage]["approved_at"] = None
    stages[stage]["status"] = "active"

    await db.projects.update_one(
        {"project_id": project_id},
        {"$set": {"stages": stages, "current_stage": stage}}
    )

    updated = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    return updated

# ============ COMMENTS ============

@router.post("/projects/{project_id}/comments")
async def add_comment(project_id: str, req: CommentRequest, request: Request):
    user = await get_current_user(request)
    
    comment = {
        "comment_id": f"cmt_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "stage": req.stage,
        "target_id": req.target_id,
        "text": req.text,
        "mentions": req.mentions,
        "author_id": user["user_id"],
        "author_name": user.get("name", "Unknown"),
        "author_picture": user.get("picture", ""),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.comments.insert_one(comment)
    return {k: v for k, v in comment.items() if k != "_id"}

@router.get("/projects/{project_id}/comments")
async def list_comments(project_id: str, request: Request, stage: Optional[str] = None):
    user = await get_current_user(request)
    
    query = {"project_id": project_id}
    if stage:
        query["stage"] = stage
    
    comments = await db.comments.find(query, {"_id": 0}).sort("created_at", -1).to_list(200)
    return comments

@router.delete("/projects/{project_id}/comments/{comment_id}")
async def delete_comment(project_id: str, comment_id: str, request: Request):
    """Delete a comment. Only the author can delete."""
    user = await get_current_user(request)
    comment = await db.comments.find_one({"comment_id": comment_id, "project_id": project_id}, {"_id": 0})
    if not comment:
        raise HTTPException(status_code=404, detail="Comment not found")
    if comment.get("author_id") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the author can delete this comment")
    await db.comments.delete_one({"comment_id": comment_id, "project_id": project_id})
    return {"deleted": True}

# ============ MEMBERS ============

@router.post("/members/invite")
async def invite_member(req: InviteMemberRequest, request: Request):
    user = await get_current_user(request)
    member = await db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member or member["role"] != "admin":
        raise HTTPException(status_code=403, detail="Only admins can invite members")
    
    existing = await db.agency_members.find_one(
        {"agency_id": member["agency_id"], "email": req.email}, {"_id": 0}
    )
    if existing:
        raise HTTPException(status_code=400, detail="Member already exists")
    
    invite = {
        "agency_id": member["agency_id"],
        "user_id": None,
        "email": req.email,
        "name": req.name,
        "role": req.role,
        "status": "invited",
        "joined_at": datetime.now(timezone.utc).isoformat()
    }
    await db.agency_members.insert_one(invite)
    return {k: v for k, v in invite.items() if k != "_id"}

@router.get("/members")
async def list_members(request: Request):
    user = await get_current_user(request)
    member = await db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    members = await db.agency_members.find({"agency_id": member["agency_id"]}, {"_id": 0}).to_list(100)
    return members

@router.get("/clients")
async def list_clients(request: Request):
    user = await get_current_user(request)
    member = await db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    clients = await db.agency_members.find(
        {"agency_id": member["agency_id"], "role": "client"}, {"_id": 0}
    ).to_list(100)
    return clients

@router.get("/vendors")
async def list_vendors(request: Request):
    user = await get_current_user(request)
    member = await db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    vendors = await db.agency_members.find(
        {"agency_id": member["agency_id"], "role": "vendor"}, {"_id": 0}
    ).to_list(100)
    return vendors

# ============ UPLOAD (for character images) ============

@router.post("/upload")
async def upload_file(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    
    ext = file.filename.split(".")[-1].lower()
    if ext not in ["jpg", "jpeg", "png", "webp", "svg"]:
        raise HTTPException(status_code=400, detail="Invalid file type")
    
    filename = f"agency_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = UPLOADS_DIR / filename
    
    with open(filepath, "wb") as f:
        content = await file.read()
        f.write(content)
    
    url = f"/api/uploads/{filename}"
    return {"url": url, "filename": filename}

# ============ DASHBOARD STATS ============

@router.get("/dashboard")
async def get_dashboard(request: Request):
    user = await get_current_user(request)
    member = await db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        return {"agency": None}
    
    agency = await db.agencies.find_one({"agency_id": member["agency_id"]}, {"_id": 0})
    projects = await db.projects.find({"agency_id": member["agency_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)
    members = await db.agency_members.find({"agency_id": member["agency_id"]}, {"_id": 0}).to_list(100)
    
    active_projects = len([p for p in projects if p.get("current_stage") != "delivery" or not p.get("stages", {}).get("delivery", {}).get("approved")])
    completed_projects = len(projects) - active_projects
    
    stage_counts = {}
    for stage in PIPELINE_STAGES:
        stage_counts[stage] = len([p for p in projects if p.get("current_stage") == stage])
    
    return {
        "agency": agency,
        "role": member["role"],
        "user": user,
        "stats": {
            "total_projects": len(projects),
            "active_projects": active_projects,
            "completed_projects": completed_projects,
            "total_members": len(members),
            "clients": len([m for m in members if m["role"] == "client"]),
            "vendors": len([m for m in members if m["role"] == "vendor"]),
            "stage_counts": stage_counts
        },
        "recent_projects": projects[:5]
    }


# ============================================================
# PHASE 2: STORYBOARD, SCRIPT, PRODUCTION, DELIVERY,
#           TEMPLATE MARKETPLACE, VENDOR ASSIGNMENT, AI SUMMARY
# ============================================================

# ============ STORYBOARD ============

@router.post("/projects/{project_id}/storyboard/upload-scene")
async def upload_scene_image(project_id: str, request: Request, file: UploadFile = File(...), scene_number: int = Form(1), description: str = Form("")):
    """Upload an individual scene image or document for reference storyboard"""
    user = await get_current_user(request)
    
    ext = file.filename.split(".")[-1].lower()
    is_image = ext in ["jpg", "jpeg", "png", "webp"]
    is_doc = ext in ["pdf", "doc", "docx", "txt", "md", "pptx", "ppt"]

    if not is_image and not is_doc:
        raise HTTPException(status_code=400, detail="Supported: jpg, png, webp, pdf, txt, doc, pptx")
    
    filename = f"scene_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = UPLOADS_DIR / filename
    content = await file.read()
    with open(filepath, "wb") as f:
        f.write(content)

    extracted_text = ""
    page_images = []

    if is_doc:
        if ext in ["txt", "md"]:
            extracted_text = content.decode("utf-8", errors="ignore")
        elif ext == "pdf":
            try:
                import fitz
                doc = fitz.open(str(filepath))
                pages_text = []
                for i, page in enumerate(doc):
                    mat = fitz.Matrix(2.0, 2.0)
                    pix = page.get_pixmap(matrix=mat)
                    img_filename = f"scene_{uuid.uuid4().hex[:8]}_p{i+1}.png"
                    img_path = UPLOADS_DIR / img_filename
                    pix.save(str(img_path))
                    page_images.append(f"/api/uploads/{img_filename}")
                    t = page.get_text() or ""
                    cleaned = t.replace(" \n", " ").replace("\n ", " ").replace("\n\n", "||PARA||").replace("\n", " ").replace("||PARA||", "\n\n")
                    pages_text.append(cleaned.strip())
                doc.close()
                extracted_text = "\n\n".join(pages_text)
            except Exception as e:
                logger.error(f"PDF page rendering failed: {e}")
                extracted_text = "[PDF content — rendering failed]"
        elif ext in ["pptx", "ppt"]:
            try:
                import subprocess as sp
                result = sp.run(
                    ["libreoffice", "--headless", "--convert-to", "pdf", "--outdir", str(UPLOADS_DIR), str(filepath)],
                    capture_output=True, text=True, timeout=30
                )
                pdf_path = UPLOADS_DIR / f"{filename.rsplit('.', 1)[0]}.pdf"
                if pdf_path.exists():
                    import fitz
                    doc = fitz.open(str(pdf_path))
                    slides_text = []
                    for i, page in enumerate(doc):
                        mat = fitz.Matrix(2.0, 2.0)
                        pix = page.get_pixmap(matrix=mat)
                        img_filename = f"scene_{uuid.uuid4().hex[:8]}_s{i+1}.png"
                        img_path = UPLOADS_DIR / img_filename
                        pix.save(str(img_path))
                        page_images.append(f"/api/uploads/{img_filename}")
                        t = page.get_text() or ""
                        slides_text.append(f"Slide {i+1}:\n{t.strip()}")
                    doc.close()
                    extracted_text = "\n\n".join(slides_text)
                else:
                    logger.error(f"LibreOffice conversion failed: {result.stderr}")
                    extracted_text = "[PowerPoint — conversion failed]"
            except Exception as e:
                logger.error(f"PPTX rendering failed: {e}")
                extracted_text = "[PowerPoint content — rendering failed]"
        else:
            extracted_text = content.decode("utf-8", errors="ignore")

    scene_ref = {
        "ref_id": f"sref_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "scene_number": scene_number,
        "image_url": f"/api/uploads/{filename}" if is_image else "",
        "file_url": f"/api/uploads/{filename}" if is_doc else "",
        "file_type": "image" if is_image else "document",
        "original_name": file.filename,
        "extracted_text": extracted_text[:10000] if is_doc else "",
        "page_images": page_images,
        "description": description,
        "uploaded_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.storyboard_references.insert_one(scene_ref)
    return {k: v for k, v in scene_ref.items() if k != "_id"}

@router.get("/projects/{project_id}/storyboard/references")
async def list_storyboard_references(project_id: str, request: Request):
    user = await get_current_user(request)
    refs = await db.storyboard_references.find({"project_id": project_id}, {"_id": 0}).sort("scene_number", 1).to_list(50)
    return refs

@router.delete("/projects/{project_id}/storyboard/references/{ref_id}")
async def delete_storyboard_reference(project_id: str, ref_id: str, request: Request):
    user = await get_current_user(request)
    ref = await db.storyboard_references.find_one({"ref_id": ref_id, "project_id": project_id}, {"_id": 0})
    if not ref:
        raise HTTPException(status_code=404, detail="Reference not found")
    if ref.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete this")
    await db.storyboard_references.delete_one({"ref_id": ref_id, "project_id": project_id})
    return {"deleted": True}

@router.post("/projects/{project_id}/storyboard/generate")
async def generate_storyboard(project_id: str, request: Request):
    """AI-generate storyboard from approved brief + character"""
    user = await get_current_user(request)
    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    brief = await db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    characters = await db.characters.find({"project_id": project_id, "locked": True}, {"_id": 0}).to_list(1)
    if not characters:
        characters = await db.characters.find({"project_id": project_id, "status": "approved"}, {"_id": 0}).to_list(10)
    
    # Check for reference storyboard
    references = await db.storyboard_references.find({"project_id": project_id}, {"_id": 0}).sort("scene_number", 1).to_list(50)
    
    brief_context = brief.get("parsed_data", {}) if brief else {}
    char_context = [{"version": c.get("version"), "notes": c.get("notes"), "tags": c.get("tags")} for c in characters]
    ref_context = [{"scene": r.get("scene_number"), "description": r.get("description", "")} for r in references] if references else []
    
    await _charge_or_block(user, 'storyboard_generate')
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"storyboard_gen_{uuid.uuid4().hex[:8]}",
            system_message="You are a creative director generating storyboards for video ads. Create scene-by-scene breakdowns with visual descriptions, dialogue, emotions, and timing."
        ).with_model("openai", "gpt-4o-mini")
        
        if ref_context:
            prompt = f"""Adapt the following reference storyboard for a new video ad. Keep the same structure and flow but apply the new character, environment, and brief requirements.

Reference storyboard scenes: {json.dumps(ref_context)}

New brief: {json.dumps(brief_context)}
New character: {json.dumps(char_context)}

Modify the reference storyboard to fit the new brief and character. Update visuals, dialogue, and emotions accordingly while preserving the reference structure.

Return ONLY valid JSON (no markdown):
{{
  "title": "storyboard title",
  "total_duration": "estimated total seconds",
  "scenes": [
    {{
      "scene_number": 1,
      "visual": "detailed visual description adapted from reference",
      "dialogue": "what is said or text overlay",
      "emotion": "emotional tone",
      "duration": "seconds",
      "camera": "camera angle/movement"
    }}
  ]
}}"""
        else:
            prompt = f"""Generate a storyboard for a 15-30 second vertical video ad (9:16).

Brief: {json.dumps(brief_context)}
Approved characters: {json.dumps(char_context)}

Return ONLY valid JSON (no markdown):
{{
  "title": "storyboard title",
  "total_duration": "estimated total seconds",
  "scenes": [
    {{
      "scene_number": 1,
      "visual": "detailed visual description of the scene",
      "dialogue": "what is said or text overlay",
      "emotion": "emotional tone of the scene",
      "duration": "seconds for this scene",
      "camera": "camera angle/movement notes"
    }}
  ]
}}
Generate 4-6 scenes."""
        
        response = await chat.send_message(UserMessage(text=prompt))
        text = response.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        scenes_data = json.loads(text)
    except Exception as e:
        logger.error(f"AI storyboard generation failed: {e}")
        scenes_data = {
            "title": "Generated Storyboard",
            "total_duration": "15",
            "scenes": [
                {"scene_number": 1, "visual": "Opening shot", "dialogue": "", "emotion": "Intriguing", "duration": "3", "camera": "Close-up"},
                {"scene_number": 2, "visual": "Main action", "dialogue": "", "emotion": "Engaging", "duration": "5", "camera": "Medium"},
                {"scene_number": 3, "visual": "Product reveal", "dialogue": "", "emotion": "Excited", "duration": "4", "camera": "Wide"},
                {"scene_number": 4, "visual": "Call to action", "dialogue": "", "emotion": "Urgent", "duration": "3", "camera": "Close-up"}
            ]
        }
    
    storyboard = {
        "storyboard_id": f"sb_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": 1,
        "source": "ai_generated",
        "title": scenes_data.get("title", ""),
        "total_duration": scenes_data.get("total_duration", ""),
        "scenes": scenes_data.get("scenes", []),
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    existing = await db.storyboards.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    if existing:
        storyboard["version"] = len(existing) + 1
    
    await db.storyboards.insert_one(storyboard)
    return {k: v for k, v in storyboard.items() if k != "_id"}

@router.post("/projects/{project_id}/storyboard/upload")
async def upload_storyboard(project_id: str, request: Request, file: UploadFile = File(...), notes: str = Form("")):
    """Upload a storyboard file (image/PDF/PPT)"""
    user = await get_current_user(request)
    
    ext = file.filename.split(".")[-1].lower()
    if ext not in ["jpg", "jpeg", "png", "webp", "pdf", "pptx", "ppt"]:
        raise HTTPException(status_code=400, detail="Supported: jpg, png, webp, pdf, pptx")
    
    filename = f"storyboard_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = UPLOADS_DIR / filename
    with open(filepath, "wb") as f:
        content = await file.read()
        f.write(content)
    
    file_url = f"/api/uploads/{filename}"
    
    existing = await db.storyboards.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    version = len(existing) + 1
    
    storyboard = {
        "storyboard_id": f"sb_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version,
        "source": "uploaded",
        "title": file.filename,
        "file_url": file_url,
        "notes": notes,
        "total_duration": "",
        "scenes": [],
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.storyboards.insert_one(storyboard)
    return {k: v for k, v in storyboard.items() if k != "_id"}

@router.get("/projects/{project_id}/storyboards")
async def list_storyboards(project_id: str, request: Request):
    user = await get_current_user(request)
    sbs = await db.storyboards.find({"project_id": project_id}, {"_id": 0}).sort("version", 1).to_list(50)
    return sbs

@router.put("/projects/{project_id}/storyboards/{storyboard_id}/lock")
async def lock_storyboard(project_id: str, storyboard_id: str, request: Request):
    """Lock one storyboard as the final version."""
    user = await get_current_user(request)
    await db.storyboards.update_many({"project_id": project_id}, {"$set": {"locked": False}})
    await db.storyboards.update_one(
        {"storyboard_id": storyboard_id, "project_id": project_id},
        {"$set": {"locked": True, "status": "approved"}}
    )
    sbs = await db.storyboards.find({"project_id": project_id}, {"_id": 0}).sort("version", 1).to_list(50)
    return sbs

@router.delete("/projects/{project_id}/storyboards/{storyboard_id}")
async def delete_storyboard(project_id: str, storyboard_id: str, request: Request):
    """Delete a storyboard version. Only the creator can delete, locked versions cannot be deleted."""
    user = await get_current_user(request)
    sb = await db.storyboards.find_one({"storyboard_id": storyboard_id, "project_id": project_id}, {"_id": 0})
    if not sb:
        raise HTTPException(status_code=404, detail="Storyboard not found")
    if sb.get("created_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the creator can delete this")
    if sb.get("locked"):
        raise HTTPException(status_code=400, detail="Cannot delete a locked storyboard")
    await db.storyboards.delete_one({"storyboard_id": storyboard_id, "project_id": project_id})
    return {"deleted": True}

@router.put("/projects/{project_id}/storyboards/{storyboard_id}/scenes/approve-all")
async def approve_all_scenes(project_id: str, storyboard_id: str, request: Request):
    """Bulk-approve all scenes in a storyboard."""
    user = await get_current_user(request)
    sb = await db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    if not sb:
        raise HTTPException(status_code=404, detail="Storyboard not found")
    scenes = sb.get("scenes", [])
    if not scenes:
        raise HTTPException(status_code=400, detail="No scenes to approve")
    for scene in scenes:
        scene["status"] = "approved"
        scene["feedback_by"] = user["user_id"]
    await db.storyboards.update_one(
        {"storyboard_id": storyboard_id},
        {"$set": {"scenes": scenes, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    updated = await db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    return updated

@router.put("/projects/{project_id}/storyboards/{storyboard_id}/scenes/{scene_idx}")
async def update_scene(project_id: str, storyboard_id: str, scene_idx: int, request: Request):
    """Update a specific scene in a storyboard"""
    user = await get_current_user(request)
    body = await request.json()
    
    sb = await db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    if not sb:
        raise HTTPException(status_code=404, detail="Storyboard not found")
    
    scenes = sb.get("scenes", [])
    if scene_idx < 0 or scene_idx > len(scenes):
        raise HTTPException(status_code=400, detail="Invalid scene index")
    # Auto-create scene entry if appending (e.g. uploaded storyboards start with empty scenes)
    if scene_idx == len(scenes):
        scenes.append({"scene_number": scene_idx + 1, "visual": "", "dialogue": "", "emotion": "", "camera": "", "duration": "", "status": "pending", "tags": [], "asset_ids": [], "feedback_text": ""})
    scenes[scene_idx].update(body)
    
    await db.storyboards.update_one(
        {"storyboard_id": storyboard_id},
        {"$set": {"scenes": scenes, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    
    updated = await db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    return updated

# ============ STORYBOARD ASSETS ============

@router.post("/projects/{project_id}/storyboard/assets")
async def upload_storyboard_asset(project_id: str, request: Request):
    """Upload an asset (logo, app screen, UI mockup, etc.) to the project asset library."""
    user = await get_current_user(request)
    form = await request.form()
    file = form.get("file")
    label = form.get("label", "")
    if not file:
        raise HTTPException(status_code=400, detail="No file provided")

    content = await file.read()
    ext = os.path.splitext(file.filename)[1].lower()
    filename = f"asset_{uuid.uuid4().hex[:8]}{ext}"
    filepath = os.path.join(UPLOADS_DIR, filename)
    with open(filepath, "wb") as f:
        f.write(content)

    asset = {
        "asset_id": f"ast_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "label": label or file.filename.rsplit(".", 1)[0],
        "original_name": file.filename,
        "file_url": f"/api/uploads/{filename}",
        "uploaded_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.storyboard_assets.insert_one(asset)
    return {k: v for k, v in asset.items() if k != "_id"}

@router.get("/projects/{project_id}/storyboard/assets")
async def list_storyboard_assets(project_id: str, request: Request):
    user = await get_current_user(request)
    assets = await db.storyboard_assets.find({"project_id": project_id}, {"_id": 0}).to_list(50)
    return assets

@router.delete("/projects/{project_id}/storyboard/assets/{asset_id}")
async def delete_storyboard_asset(project_id: str, asset_id: str, request: Request):
    user = await get_current_user(request)
    asset = await db.storyboard_assets.find_one({"asset_id": asset_id, "project_id": project_id}, {"_id": 0})
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    if asset.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete")
    await db.storyboard_assets.delete_one({"asset_id": asset_id})
    return {"deleted": True}

@router.put("/projects/{project_id}/storyboards/{storyboard_id}/scenes/{scene_idx}/assets")
async def update_scene_assets(project_id: str, storyboard_id: str, scene_idx: int, request: Request):
    """Set which assets are active for a specific scene."""
    user = await get_current_user(request)
    body = await request.json()
    # body.asset_ids = list of asset_ids active in this scene
    asset_ids = body.get("asset_ids", [])

    sb = await db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    if not sb:
        raise HTTPException(status_code=404, detail="Storyboard not found")
    scenes = sb.get("scenes", [])
    if scene_idx < 0 or scene_idx > len(scenes):
        raise HTTPException(status_code=400, detail="Invalid scene index")
    # Auto-create scene entry if needed (uploaded storyboards start with empty scenes)
    if scene_idx == len(scenes):
        scenes.append({"scene_number": scene_idx + 1, "visual": "", "dialogue": "", "emotion": "", "camera": "", "duration": "", "status": "pending", "tags": [], "asset_ids": [], "feedback_text": ""})

    scenes[scene_idx]["asset_ids"] = asset_ids
    scenes[scene_idx]["assets_updated_by"] = user["user_id"]
    await db.storyboards.update_one(
        {"storyboard_id": storyboard_id},
        {"$set": {"scenes": scenes, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    updated = await db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    return updated

@router.put("/projects/{project_id}/storyboards/{storyboard_id}/scenes/{scene_idx}/feedback")
async def update_scene_feedback(project_id: str, storyboard_id: str, scene_idx: int, request: Request):
    """Update feedback/status/tags for a specific scene."""
    user = await get_current_user(request)
    body = await request.json()

    sb = await db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    if not sb:
        raise HTTPException(status_code=404, detail="Storyboard not found")
    scenes = sb.get("scenes", [])
    if scene_idx < 0 or scene_idx >= len(scenes):
        raise HTTPException(status_code=400, detail="Invalid scene index")

    for field in ["status", "tags", "feedback_text"]:
        if field in body:
            scenes[scene_idx][field] = body[field]
    scenes[scene_idx]["feedback_by"] = user["user_id"]

    await db.storyboards.update_one(
        {"storyboard_id": storyboard_id},
        {"$set": {"scenes": scenes, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    updated = await db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    return updated



# ============ SCRIPT ============

@router.post("/projects/{project_id}/script/reference")
async def upload_script_reference(project_id: str, request: Request):
    """Upload a reference script file (doc/pdf/txt) for AI to use during generation."""
    user = await get_current_user(request)
    form = await request.form()
    file = form.get("file")
    if not file:
        raise HTTPException(status_code=400, detail="No file provided")

    content = await file.read()
    ext = os.path.splitext(file.filename)[1].lower()
    filename = f"script_ref_{uuid.uuid4().hex[:8]}{ext}"
    filepath = os.path.join(UPLOADS_DIR, filename)
    with open(filepath, "wb") as f:
        f.write(content)

    # Extract text from file
    extracted_text = ""
    if ext in [".txt", ".md"]:
        extracted_text = content.decode("utf-8", errors="ignore")
    elif ext == ".pdf":
        try:
            from PyPDF2 import PdfReader
            reader = PdfReader(filepath)
            pages = []
            for page in reader.pages:
                t = page.extract_text() or ""
                cleaned = t.replace(" \n", " ").replace("\n ", " ").replace("\n\n", "||PARA||").replace("\n", " ").replace("||PARA||", "\n\n")
                pages.append(cleaned.strip())
            extracted_text = "\n\n".join(pages)
        except Exception as e:
            logger.error(f"PDF extraction failed: {e}")
            extracted_text = "[PDF content - text extraction failed]"
    else:
        extracted_text = content.decode("utf-8", errors="ignore")

    ref = {
        "ref_id": f"sref_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "original_name": file.filename,
        "file_url": f"/api/uploads/{filename}",
        "extracted_text": extracted_text[:5000],
        "uploaded_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.script_references.insert_one(ref)
    return {k: v for k, v in ref.items() if k != "_id"}

@router.get("/projects/{project_id}/script/references")
async def list_script_references(project_id: str, request: Request):
    user = await get_current_user(request)
    refs = await db.script_references.find({"project_id": project_id}, {"_id": 0}).to_list(20)
    return refs

@router.delete("/projects/{project_id}/script/references/{ref_id}")
async def delete_script_reference(project_id: str, ref_id: str, request: Request):
    user = await get_current_user(request)
    ref = await db.script_references.find_one({"ref_id": ref_id, "project_id": project_id}, {"_id": 0})
    if not ref:
        raise HTTPException(status_code=404, detail="Reference not found")
    if ref.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete this")
    await db.script_references.delete_one({"ref_id": ref_id, "project_id": project_id})
    return {"deleted": True}

@router.post("/projects/{project_id}/script/upload")
async def upload_script_file(project_id: str, request: Request):
    """Upload a doc/pdf/txt file as a script version."""
    user = await get_current_user(request)
    form = await request.form()
    file = form.get("file")
    if not file:
        raise HTTPException(status_code=400, detail="No file provided")

    content = await file.read()
    ext = os.path.splitext(file.filename)[1].lower()
    filename = f"script_upload_{uuid.uuid4().hex[:8]}{ext}"
    filepath = os.path.join(UPLOADS_DIR, filename)
    with open(filepath, "wb") as f:
        f.write(content)

    # Extract text
    extracted = ""
    if ext in [".txt", ".md"]:
        extracted = content.decode("utf-8", errors="ignore")
    elif ext == ".pdf":
        try:
            from PyPDF2 import PdfReader
            reader = PdfReader(filepath)
            pages = []
            for page in reader.pages:
                t = page.extract_text() or ""
                cleaned = t.replace(" \n", " ").replace("\n ", " ").replace("\n\n", "||PARA||").replace("\n", " ").replace("||PARA||", "\n\n")
                pages.append(cleaned.strip())
            extracted = "\n\n".join(pages)
        except Exception as e:
            logger.error(f"PDF extraction failed: {e}")
            extracted = ""
    else:
        extracted = content.decode("utf-8", errors="ignore")

    # AI-format extracted text into proper script structure
    lines = []
    if extracted.strip():
        await _charge_or_block(user, 'script_upload_parse')
        try:
            chat = LlmChat(
                api_key=EMERGENT_LLM_KEY,
                session_id=f"script_parse_{uuid.uuid4().hex[:8]}",
                system_message="You parse raw text into structured video ad script format. Return ONLY a valid JSON array."
            ).with_model("openai", "gpt-4o-mini")

            prompt = f"""Parse this raw text into a structured video script. Extract scenes, speakers, dialogue, directions, and timing.

Raw text:
{extracted[:4000]}

Return ONLY a valid JSON array of objects, each with these fields:
- "scene": scene/line number (integer)
- "speaker": who is speaking (e.g. "NARRATOR", "GIRL", "CHARACTER", character name). Use "" if no speaker
- "dialogue": the spoken text or on-screen text
- "timing": duration in seconds if mentioned (e.g. "5" for 5 sec). Use "" if not specified
- "direction": stage/camera/visual directions (e.g. "Close-up shot", "smiling at camera"). Use "" if none

Example output:
[{{"scene":1,"speaker":"GIRL","dialogue":"Har dusre din...","timing":"6","direction":"Lounging on sofa, scrolling phone"}}]"""

            response = await chat.send_message(UserMessage(text=prompt))
            text = response.strip()
            if text.startswith("```"):
                text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
            parsed = json.loads(text)
            if isinstance(parsed, list):
                lines = parsed[:50]
        except Exception as e:
            logger.error(f"AI script parsing failed: {e}")

    # Fallback: simple line split if AI parsing failed
    if not lines:
        raw_lines = [l.strip() for l in extracted.split("\n") if l.strip()]
        for i, line in enumerate(raw_lines):
            lines.append({"scene": i + 1, "speaker": "", "dialogue": line, "direction": "", "timing": ""})

    existing = await db.scripts.find({"project_id": project_id}).to_list(100)
    version = len(existing) + 1

    script = {
        "script_id": f"scr_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version,
        "source": "uploaded",
        "source_file": file.filename,
        "title": file.filename.rsplit(".", 1)[0],
        "duration": "",
        "raw_text": extracted[:10000],
        "lines": lines[:50],
        "notes": "",
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.scripts.insert_one(script)
    return {k: v for k, v in script.items() if k != "_id"}

class WriteScriptRequest(BaseModel):
    text: str
    title: str = ""

@router.post("/projects/{project_id}/script/write")
async def write_script(project_id: str, body: WriteScriptRequest, request: Request):
    """Create a script version from directly typed text."""
    user = await get_current_user(request)

    # AI-format typed text into proper script structure
    lines = []
    if body.text.strip():
        await _charge_or_block(user, 'script_write')
        try:
            chat = LlmChat(
                api_key=EMERGENT_LLM_KEY,
                session_id=f"script_write_{uuid.uuid4().hex[:8]}",
                system_message="You parse raw text into structured video ad script format. Return ONLY a valid JSON array."
            ).with_model("openai", "gpt-4o-mini")

            prompt = f"""Parse this raw text into a structured video script. Extract scenes, speakers, dialogue, directions, and timing.

Raw text:
{body.text[:4000]}

Return ONLY a valid JSON array of objects, each with these fields:
- "scene": scene/line number (integer)
- "speaker": who is speaking (e.g. "NARRATOR", "GIRL", "CHARACTER", character name). Use "" if no speaker
- "dialogue": the spoken text or on-screen text
- "timing": duration in seconds if mentioned (e.g. "5" for 5 sec). Use "" if not specified
- "direction": stage/camera/visual directions (e.g. "Close-up shot", "smiling at camera"). Use "" if none"""

            response = await chat.send_message(UserMessage(text=prompt))
            text = response.strip()
            if text.startswith("```"):
                text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
            parsed = json.loads(text)
            if isinstance(parsed, list):
                lines = parsed[:50]
        except Exception as e:
            logger.error(f"AI script write parsing failed: {e}")

    # Fallback
    if not lines:
        raw_lines = [l.strip() for l in body.text.split("\n") if l.strip()]
        for i, line in enumerate(raw_lines):
            lines.append({"scene": i + 1, "speaker": "", "dialogue": line, "direction": "", "timing": ""})

    existing = await db.scripts.find({"project_id": project_id}).to_list(100)
    version = len(existing) + 1

    script = {
        "script_id": f"scr_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version,
        "source": "manual",
        "title": body.title or f"Draft v{version}",
        "duration": "",
        "raw_text": body.text[:10000],
        "lines": lines[:50],
        "notes": "",
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.scripts.insert_one(script)
    return {k: v for k, v in script.items() if k != "_id"}

class EnhanceScriptRequest(BaseModel):
    script_id: str

@router.post("/projects/{project_id}/script/enhance")
async def enhance_script(project_id: str, body: EnhanceScriptRequest, request: Request):
    """AI-enhance an existing script into proper format with speakers, timing, directions."""
    user = await get_current_user(request)

    script = await db.scripts.find_one({"script_id": body.script_id, "project_id": project_id}, {"_id": 0})
    if not script:
        raise HTTPException(status_code=404, detail="Script not found")

    brief = await db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    brief_context = brief.get("parsed_data", {}) if brief else {}

    raw_text = "\n".join(line.get("dialogue", "") for line in script.get("lines", []))

    await _charge_or_block(user, 'script_enhance')
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"script_enhance_{uuid.uuid4().hex[:8]}",
            system_message="You are a professional video ad scriptwriter. Enhance rough text into a polished, production-ready script with proper speakers, timing, and direction notes."
        ).with_model("openai", "gpt-4o-mini")

        prompt = f"""Enhance this rough script text into a polished, production-ready video ad script.

Brief context: {json.dumps(brief_context)}
Original text:
{raw_text}

Assign proper speakers (narrator, character names, text_overlay), add timing per line, add acting/delivery directions.
Return ONLY valid JSON:
{{
  "title": "enhanced title",
  "duration": "total seconds",
  "lines": [
    {{
      "scene": 1,
      "speaker": "narrator/character/text_overlay",
      "dialogue": "polished dialogue",
      "direction": "delivery/acting notes",
      "timing": "seconds"
    }}
  ],
  "notes": "production notes"
}}"""

        response = await chat.send_message(UserMessage(text=prompt))
        text = response.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        enhanced = json.loads(text)
    except Exception as e:
        logger.error(f"AI script enhance failed: {e}")
        return {"error": "Enhancement failed, please try again"}

    existing = await db.scripts.find({"project_id": project_id}).to_list(100)
    version = len(existing) + 1

    new_script = {
        "script_id": f"scr_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version,
        "source": "ai_enhanced",
        "title": enhanced.get("title", f"Enhanced v{version}"),
        "duration": enhanced.get("duration", ""),
        "lines": enhanced.get("lines", []),
        "notes": enhanced.get("notes", ""),
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.scripts.insert_one(new_script)
    return {k: v for k, v in new_script.items() if k != "_id"}

@router.post("/projects/{project_id}/script/generate")
async def generate_script(project_id: str, request: Request):
    """AI-generate script from brief context and optional reference scripts."""
    user = await get_current_user(request)

    storyboards = await db.storyboards.find({"project_id": project_id}, {"_id": 0}).sort("version", -1).to_list(1)
    brief = await db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    references = await db.script_references.find({"project_id": project_id}, {"_id": 0, "extracted_text": 1, "original_name": 1}).to_list(10)

    sb_context = storyboards[0] if storyboards else {}
    brief_context = brief.get("parsed_data", {}) if brief else {}

    ref_context = ""
    if references:
        ref_texts = []
        for ref in references:
            name = ref.get('original_name', 'unnamed')
            text = ref.get('extracted_text', '')[:1500]
            ref_texts.append(f"Reference script ({name}):\n{text}")
        ref_context = "\n\n".join(ref_texts)

    ref_section = f"\nREFERENCE SCRIPTS (use these as style/tone/structure guidance):\n{ref_context}" if ref_context else ""
    sb_section = f"Storyboard scenes: {json.dumps(sb_context.get('scenes', []))}" if sb_context.get('scenes') else "No storyboard yet."

    await _charge_or_block(user, 'script_generate')
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"script_gen_{uuid.uuid4().hex[:8]}",
            system_message="You are a script writer for video ads. Write natural, engaging scripts based on briefs and reference material."
        ).with_model("openai", "gpt-4o-mini")

        prompt = f"""Write a video ad script based on this brief and context.

Brief: {json.dumps(brief_context)}
{sb_section}
{ref_section}

Return ONLY valid JSON:
{{
  "title": "script title",
  "duration": "total seconds",
  "lines": [
    {{
      "scene": 1,
      "speaker": "narrator/character/text_overlay",
      "dialogue": "what is said",
      "direction": "acting/delivery notes",
      "timing": "seconds"
    }}
  ],
  "notes": "general production notes"
}}"""

        response = await chat.send_message(UserMessage(text=prompt))
        text = response.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        script_data = json.loads(text)
    except Exception as e:
        logger.error(f"AI script generation failed: {e}")
        script_data = {
            "title": "Generated Script",
            "duration": "15",
            "lines": [{"scene": 1, "speaker": "narrator", "dialogue": "Script generation failed — edit manually", "direction": "", "timing": "15"}],
            "notes": ""
        }

    existing = await db.scripts.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    version = len(existing) + 1

    script = {
        "script_id": f"scr_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version,
        "source": "ai_generated",
        "title": script_data.get("title", ""),
        "duration": script_data.get("duration", ""),
        "lines": script_data.get("lines", []),
        "notes": script_data.get("notes", ""),
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.scripts.insert_one(script)
    return {k: v for k, v in script.items() if k != "_id"}

@router.get("/projects/{project_id}/scripts")
async def list_scripts(project_id: str, request: Request):
    user = await get_current_user(request)
    scripts = await db.scripts.find({"project_id": project_id}, {"_id": 0}).sort("version", -1).to_list(50)
    return scripts

@router.put("/projects/{project_id}/scripts/{script_id}")
async def update_script(project_id: str, script_id: str, request: Request):
    user = await get_current_user(request)
    body = await request.json()
    
    update_data = {}
    if "lines" in body:
        update_data["lines"] = body["lines"]
    if "notes" in body:
        update_data["notes"] = body["notes"]
    if "title" in body:
        update_data["title"] = body["title"]
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()
    
    await db.scripts.update_one({"script_id": script_id}, {"$set": update_data})
    updated = await db.scripts.find_one({"script_id": script_id}, {"_id": 0})
    return updated

@router.put("/projects/{project_id}/scripts/{script_id}/lock")
async def lock_script(project_id: str, script_id: str, request: Request):
    """Lock one script as the final version."""
    user = await get_current_user(request)
    await db.scripts.update_many({"project_id": project_id}, {"$set": {"locked": False}})
    await db.scripts.update_one(
        {"script_id": script_id, "project_id": project_id},
        {"$set": {"locked": True, "status": "approved"}}
    )
    scripts = await db.scripts.find({"project_id": project_id}, {"_id": 0}).sort("version", -1).to_list(50)
    return scripts

@router.delete("/projects/{project_id}/scripts/{script_id}")
async def delete_script(project_id: str, script_id: str, request: Request):
    """Delete a script version. Only the creator can delete, locked versions cannot be deleted."""
    user = await get_current_user(request)
    script = await db.scripts.find_one({"script_id": script_id, "project_id": project_id}, {"_id": 0})
    if not script:
        raise HTTPException(status_code=404, detail="Script not found")
    if script.get("created_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the creator can delete this")
    if script.get("locked"):
        raise HTTPException(status_code=400, detail="Cannot delete a locked script")
    await db.scripts.delete_one({"script_id": script_id, "project_id": project_id})
    return {"deleted": True}

# ============ PRODUCTION ============

@router.post("/projects/{project_id}/production/upload")
async def upload_production_file(project_id: str, request: Request, file: UploadFile = File(...), file_type: str = Form("video"), notes: str = Form("")):
    """Upload production files (video, audio, images)"""
    user = await get_current_user(request)
    
    ext = file.filename.split(".")[-1].lower()
    allowed = ["mp4", "mov", "avi", "webm", "mp3", "wav", "aac", "ogg", "jpg", "jpeg", "png", "webp", "gif", "svg", "pdf"]
    if ext not in allowed:
        raise HTTPException(status_code=400, detail=f"Unsupported format. Allowed: {', '.join(allowed)}")
    
    filename = f"prod_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = UPLOADS_DIR / filename
    with open(filepath, "wb") as f:
        content = await file.read()
        f.write(content)
    
    prod_file = {
        "file_id": f"pf_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "file_url": f"/api/uploads/{filename}",
        "original_name": file.filename,
        "file_type": file_type,
        "notes": notes,
        "status": "uploaded",
        "feedback": "",
        "feedback_by": None,
        "uploaded_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.production_files.insert_one(prod_file)
    return {k: v for k, v in prod_file.items() if k != "_id"}

@router.get("/projects/{project_id}/production")
async def list_production_files(project_id: str, request: Request):
    user = await get_current_user(request)
    files = await db.production_files.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return files

@router.delete("/projects/{project_id}/production/{file_id}")
async def delete_production_file(project_id: str, file_id: str, request: Request):
    user = await get_current_user(request)
    pf = await db.production_files.find_one({"file_id": file_id, "project_id": project_id}, {"_id": 0})
    if not pf:
        raise HTTPException(status_code=404, detail="File not found")
    if pf.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete this")
    await db.production_files.delete_one({"file_id": file_id, "project_id": project_id})
    return {"deleted": True}

@router.put("/projects/{project_id}/production/{file_id}/feedback")
async def update_production_feedback(project_id: str, file_id: str, request: Request):
    """Update feedback text on a production file."""
    user = await get_current_user(request)
    body = await request.json()
    feedback = body.get("feedback", "")
    pf = await db.production_files.find_one({"file_id": file_id, "project_id": project_id}, {"_id": 0})
    if not pf:
        raise HTTPException(status_code=404, detail="File not found")
    await db.production_files.update_one(
        {"file_id": file_id, "project_id": project_id},
        {"$set": {"feedback": feedback, "feedback_by": user["user_id"]}}
    )
    updated = await db.production_files.find_one({"file_id": file_id, "project_id": project_id}, {"_id": 0})
    return updated

# ============ DELIVERY ============

@router.post("/projects/{project_id}/delivery/upload")
async def upload_delivery_file(project_id: str, request: Request, file: UploadFile = File(...), notes: str = Form("")):
    """Upload a final video to the delivery stage."""
    user = await get_current_user(request)
    ext = file.filename.split(".")[-1].lower()
    allowed = ["mp4", "mov", "avi", "webm", "mkv"]
    if ext not in allowed:
        raise HTTPException(status_code=400, detail=f"Supported: {', '.join(allowed)}")
    filename = f"delivery_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = UPLOADS_DIR / filename
    with open(filepath, "wb") as f:
        content = await file.read()
        f.write(content)
    delivery_file = {
        "delivery_file_id": f"df_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "file_url": f"/api/uploads/{filename}",
        "original_name": file.filename,
        "notes": notes,
        "feedback": "",
        "feedback_by": None,
        "uploaded_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.delivery_files.insert_one(delivery_file)
    return {k: v for k, v in delivery_file.items() if k != "_id"}

@router.get("/projects/{project_id}/delivery/files")
async def list_delivery_files(project_id: str, request: Request):
    user = await get_current_user(request)
    files = await db.delivery_files.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return files

@router.delete("/projects/{project_id}/delivery/files/{delivery_file_id}")
async def delete_delivery_file(project_id: str, delivery_file_id: str, request: Request):
    user = await get_current_user(request)
    df = await db.delivery_files.find_one({"delivery_file_id": delivery_file_id, "project_id": project_id}, {"_id": 0})
    if not df:
        raise HTTPException(status_code=404, detail="File not found")
    if df.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete")
    await db.delivery_files.delete_one({"delivery_file_id": delivery_file_id, "project_id": project_id})
    return {"deleted": True}

@router.put("/projects/{project_id}/delivery/files/{delivery_file_id}/feedback")
async def update_delivery_feedback(project_id: str, delivery_file_id: str, request: Request):
    """Update feedback text on a delivery file."""
    user = await get_current_user(request)
    body = await request.json()
    feedback = body.get("feedback", "")
    df = await db.delivery_files.find_one({"delivery_file_id": delivery_file_id, "project_id": project_id}, {"_id": 0})
    if not df:
        raise HTTPException(status_code=404, detail="File not found")
    await db.delivery_files.update_one(
        {"delivery_file_id": delivery_file_id, "project_id": project_id},
        {"$set": {"feedback": feedback, "feedback_by": user["user_id"]}}
    )
    updated = await db.delivery_files.find_one({"delivery_file_id": delivery_file_id, "project_id": project_id}, {"_id": 0})
    return updated

@router.get("/projects/{project_id}/delivery")
async def get_delivery(project_id: str, request: Request):
    user = await get_current_user(request)
    
    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    prod_files = await db.production_files.find({"project_id": project_id, "file_type": "video"}, {"_id": 0}).sort("created_at", -1).to_list(10)
    reviews = await db.delivery_reviews.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).to_list(100)
    
    return {
        "project": project,
        "video_files": prod_files,
        "reviews": reviews,
        "is_approved": project.get("stages", {}).get("delivery", {}).get("approved", False)
    }

@router.post("/projects/{project_id}/delivery/review")
async def add_delivery_review(project_id: str, request: Request):
    """Add a timestamp comment/review on the final video"""
    user = await get_current_user(request)
    body = await request.json()
    
    review = {
        "review_id": f"rev_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "timestamp": body.get("timestamp", 0),
        "text": body.get("text", ""),
        "type": body.get("type", "comment"),
        "author_id": user["user_id"],
        "author_name": user.get("name", "Unknown"),
        "author_picture": user.get("picture", ""),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.delivery_reviews.insert_one(review)
    return {k: v for k, v in review.items() if k != "_id"}

@router.delete("/projects/{project_id}/delivery/reviews/{review_id}")
async def delete_delivery_review(project_id: str, review_id: str, request: Request):
    """Delete a delivery review. Only the author can delete."""
    user = await get_current_user(request)
    review = await db.delivery_reviews.find_one({"review_id": review_id, "project_id": project_id}, {"_id": 0})
    if not review:
        raise HTTPException(status_code=404, detail="Review not found")
    if review.get("author_id") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the author can delete this review")
    await db.delivery_reviews.delete_one({"review_id": review_id, "project_id": project_id})
    return {"deleted": True}

# ============ PROJECT TIMELINE ============

@router.get("/projects/{project_id}/timeline")
async def get_project_timeline(project_id: str, request: Request):
    """Get chronological activity timeline for a project."""
    user = await get_current_user(request)

    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    events = []

    # Project created
    events.append({
        "type": "project_created", "stage": "brief",
        "title": "Project Created",
        "detail": project.get("name", ""),
        "actor": project.get("created_by", ""),
        "timestamp": project.get("created_at", "")
    })

    # Stage approvals
    for stage_name in PIPELINE_STAGES:
        sd = project.get("stages", {}).get(stage_name, {})
        if sd.get("approved") and sd.get("approved_at"):
            events.append({
                "type": "stage_approved", "stage": stage_name,
                "title": f"{stage_name.capitalize()} Approved",
                "detail": "",
                "actor": sd.get("approved_by", ""),
                "timestamp": sd["approved_at"]
            })

    # Briefs
    briefs = await db.briefs.find({"project_id": project_id}, {"_id": 0}).to_list(50)
    for b in briefs:
        events.append({
            "type": "brief_parsed", "stage": "brief",
            "title": "Brief Parsed by AI",
            "detail": (b.get("ai_summary") or "")[:100],
            "actor": b.get("created_by", ""),
            "timestamp": b.get("created_at", "")
        })

    # Brief attachments
    atts = await db.brief_attachments.find({"project_id": project_id}, {"_id": 0}).to_list(50)
    for a in atts:
        label = "Reference Video" if a.get("type") == "reference_video" else "Brand Guidelines"
        events.append({
            "type": "upload", "stage": "brief",
            "title": f"{label} Uploaded",
            "detail": a.get("original_name", ""),
            "actor": a.get("uploaded_by", ""),
            "timestamp": a.get("created_at", "")
        })

    # Characters
    chars = await db.characters.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    for c in chars:
        events.append({
            "type": "upload", "stage": "character",
            "title": f"Character v{c.get('version', '?')} Uploaded",
            "detail": f"Status: {c.get('status', 'pending')}",
            "actor": c.get("created_by", ""),
            "timestamp": c.get("created_at", ""),
            "locked": c.get("locked", False)
        })

    # Storyboards
    sbs = await db.storyboards.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    for sb in sbs:
        src = sb.get("source", "ai_generated")
        label = "uploaded" if src == "uploaded" else "AI-generated"
        events.append({
            "type": "generation" if src != "uploaded" else "upload",
            "stage": "storyboard",
            "title": f"Storyboard v{sb.get('version', '?')} ({label})",
            "detail": f"{len(sb.get('scenes', []))} scenes",
            "actor": sb.get("created_by", ""),
            "timestamp": sb.get("created_at", ""),
            "locked": sb.get("locked", False)
        })

    # Storyboard references
    refs = await db.storyboard_references.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    for r in refs:
        events.append({
            "type": "upload", "stage": "storyboard",
            "title": f"Reference Scene {r.get('scene_number', '?')} Uploaded",
            "detail": r.get("description", ""),
            "actor": r.get("uploaded_by", ""),
            "timestamp": r.get("created_at", "")
        })

    # Scripts
    scripts = await db.scripts.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    for s in scripts:
        src = s.get("source", "ai_generated")
        events.append({
            "type": "generation" if src == "ai_generated" else "upload",
            "stage": "script",
            "title": f"Script v{s.get('version', '?')} ({'AI' if src == 'ai_generated' else 'manual'})",
            "detail": f"{len(s.get('lines', []))} lines",
            "actor": s.get("created_by", ""),
            "timestamp": s.get("created_at", ""),
            "locked": s.get("locked", False)
        })

    # Production files
    pfiles = await db.production_files.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    for pf in pfiles:
        events.append({
            "type": "upload", "stage": "production",
            "title": f"{pf.get('file_type', 'file').capitalize()} Uploaded",
            "detail": pf.get("original_name", ""),
            "actor": pf.get("uploaded_by", ""),
            "timestamp": pf.get("created_at", "")
        })

    # Delivery reviews
    reviews = await db.delivery_reviews.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    for rv in reviews:
        events.append({
            "type": "review", "stage": "delivery",
            "title": "Review Comment",
            "detail": rv.get("text", "")[:100],
            "actor": rv.get("author_id", ""),
            "actor_name": rv.get("author_name", ""),
            "timestamp": rv.get("created_at", "")
        })

    # Comments across all stages
    comments = await db.comments.find({"project_id": project_id}, {"_id": 0}).to_list(200)
    for cm in comments:
        events.append({
            "type": "comment", "stage": cm.get("stage", ""),
            "title": "Comment",
            "detail": cm.get("text", "")[:100],
            "actor": cm.get("author_id", ""),
            "actor_name": cm.get("author_name", ""),
            "timestamp": cm.get("created_at", "")
        })

    # Sort by timestamp
    events.sort(key=lambda e: e.get("timestamp", ""))

    # Resolve actor names
    actor_ids = list(set(e.get("actor", "") for e in events if e.get("actor") and not e.get("actor_name")))
    actors = {}
    if actor_ids:
        users = await db.users.find({"user_id": {"$in": actor_ids}}, {"_id": 0, "user_id": 1, "name": 1, "picture": 1}).to_list(100)
        actors = {u["user_id"]: u for u in users}

    for e in events:
        if not e.get("actor_name") and e.get("actor") in actors:
            e["actor_name"] = actors[e["actor"]].get("name", "Unknown")
            e["actor_picture"] = actors[e["actor"]].get("picture", "")

    return {"events": events, "project": project}

# ============ TEMPLATE MARKETPLACE ============

@router.post("/templates")
async def create_template(request: Request):
    """Create a template from a completed project"""
    user = await get_current_user(request)
    body = await request.json()
    
    member = await db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    project_id = body.get("project_id")
    if project_id:
        project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
        brief = await db.briefs.find_one({"project_id": project_id}, {"_id": 0})
        storyboards = await db.storyboards.find({"project_id": project_id}, {"_id": 0}).sort("version", -1).to_list(1)
        scripts = await db.scripts.find({"project_id": project_id}, {"_id": 0}).sort("version", -1).to_list(1)
    else:
        project = None
        brief = None
        storyboards = []
        scripts = []
    
    template = {
        "template_id": f"tmpl_{uuid.uuid4().hex[:12]}",
        "name": body.get("name", "Untitled Template"),
        "description": body.get("description", ""),
        "category": body.get("category", "general"),
        "tags": body.get("tags", []),
        "price": body.get("price", 0),
        "currency": "INR",
        "preview_url": body.get("preview_url", ""),
        "source_project_id": project_id,
        "brief_template": brief.get("parsed_data") if brief else {},
        "storyboard_template": storyboards[0].get("scenes", []) if storyboards else [],
        "script_template": scripts[0].get("lines", []) if scripts else [],
        "creator_id": user["user_id"],
        "creator_name": user.get("name", ""),
        "agency_id": member["agency_id"],
        "agency_name": (await db.agencies.find_one({"agency_id": member["agency_id"]}, {"_id": 0, "name": 1})).get("name", ""),
        "uses_count": 0,
        "rating": 0,
        "status": "published",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.agency_templates.insert_one(template)
    return {k: v for k, v in template.items() if k != "_id"}

@router.get("/templates")
async def list_templates(request: Request, category: Optional[str] = None, search: Optional[str] = None):
    """Browse template marketplace"""
    query = {"status": "published"}
    if category and category != "all":
        query["category"] = category
    
    templates = await db.agency_templates.find(query, {"_id": 0}).sort("created_at", -1).to_list(100)
    
    if search:
        search_lower = search.lower()
        templates = [t for t in templates if search_lower in t.get("name", "").lower() or search_lower in t.get("description", "").lower()]
    
    return templates

@router.get("/templates/{template_id}")
async def get_template(template_id: str, request: Request):
    tmpl = await db.agency_templates.find_one({"template_id": template_id}, {"_id": 0})
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")
    return tmpl

@router.delete("/templates/{template_id}")
async def delete_template(template_id: str, request: Request):
    user = await get_current_user(request)
    tmpl = await db.agency_templates.find_one({"template_id": template_id}, {"_id": 0})
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")
    await db.agency_templates.delete_one({"template_id": template_id})
    return {"deleted": True}


@router.post("/templates/{template_id}/use")
async def use_template(template_id: str, request: Request):
    """Clone template into a new project"""
    user = await get_current_user(request)
    body = await request.json()
    
    member = await db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    tmpl = await db.agency_templates.find_one({"template_id": template_id}, {"_id": 0})
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")
    
    # Create project from template
    stages = {}
    for stage in PIPELINE_STAGES:
        stages[stage] = {"status": "locked" if stage != "brief" else "active", "approved": False, "approved_by": None, "approved_at": None}
    
    project = {
        "project_id": f"proj_{uuid.uuid4().hex[:12]}",
        "agency_id": member["agency_id"],
        "name": body.get("name", f"From: {tmpl['name']}"),
        "description": tmpl.get("description", ""),
        "client_name": body.get("client_name", ""),
        "current_stage": "brief",
        "stages": stages,
        "from_template": template_id,
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.projects.insert_one(project)
    
    # Clone brief
    if tmpl.get("brief_template"):
        brief = {
            "brief_id": f"brief_{uuid.uuid4().hex[:12]}",
            "project_id": project["project_id"],
            "raw_text": f"Created from template: {tmpl['name']}",
            "parsed_data": tmpl["brief_template"],
            "ai_summary": f"Brief pre-filled from template: {tmpl['name']}",
            "status": "draft",
            "created_by": user["user_id"],
            "created_at": datetime.now(timezone.utc).isoformat()
        }
        await db.briefs.insert_one(brief)
    
    # Clone storyboard
    if tmpl.get("storyboard_template"):
        sb = {
            "storyboard_id": f"sb_{uuid.uuid4().hex[:12]}",
            "project_id": project["project_id"],
            "version": 1,
            "source": "template",
            "title": f"From template: {tmpl['name']}",
            "total_duration": "",
            "scenes": tmpl["storyboard_template"],
            "status": "draft",
            "created_by": user["user_id"],
            "created_at": datetime.now(timezone.utc).isoformat()
        }
        await db.storyboards.insert_one(sb)
    
    # Clone script
    if tmpl.get("script_template"):
        scr = {
            "script_id": f"scr_{uuid.uuid4().hex[:12]}",
            "project_id": project["project_id"],
            "version": 1,
            "source": "template",
            "title": f"From template: {tmpl['name']}",
            "duration": "",
            "lines": tmpl["script_template"],
            "notes": "",
            "status": "draft",
            "created_by": user["user_id"],
            "created_at": datetime.now(timezone.utc).isoformat()
        }
        await db.scripts.insert_one(scr)
    
    # Increment uses count
    await db.agency_templates.update_one({"template_id": template_id}, {"$inc": {"uses_count": 1}})
    
    return {k: v for k, v in project.items() if k != "_id"}

# ============ VENDOR ASSIGNMENT ============

@router.put("/projects/{project_id}/stages/{stage}/assign")
async def assign_vendor_to_stage(project_id: str, stage: str, request: Request):
    """Assign a vendor to a specific pipeline stage"""
    user = await get_current_user(request)
    body = await request.json()
    
    if stage not in PIPELINE_STAGES:
        raise HTTPException(status_code=400, detail="Invalid stage")
    
    vendor_email = body.get("vendor_email")
    
    assignment = {
        "assignment_id": f"asgn_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "stage": stage,
        "vendor_email": vendor_email,
        "assigned_by": user["user_id"],
        "status": "assigned",
        "assigned_at": datetime.now(timezone.utc).isoformat(),
        "completed_at": None
    }
    
    # Upsert — one vendor per stage per project
    await db.stage_assignments.update_one(
        {"project_id": project_id, "stage": stage},
        {"$set": assignment},
        upsert=True
    )
    return assignment

@router.get("/projects/{project_id}/assignments")
async def list_assignments(project_id: str, request: Request):
    user = await get_current_user(request)
    assignments = await db.stage_assignments.find({"project_id": project_id}, {"_id": 0}).to_list(20)
    return assignments

@router.get("/vendors/{vendor_email}/performance")
async def vendor_performance(vendor_email: str, request: Request):
    user = await get_current_user(request)
    
    assignments = await db.stage_assignments.find({"vendor_email": vendor_email}, {"_id": 0}).to_list(100)
    completed = [a for a in assignments if a.get("completed_at")]
    
    return {
        "vendor_email": vendor_email,
        "total_assignments": len(assignments),
        "completed": len(completed),
        "in_progress": len(assignments) - len(completed),
        "assignments": assignments
    }

# ============ AI FEEDBACK SUMMARY ============

@router.post("/projects/{project_id}/feedback-summary")
async def generate_feedback_summary(project_id: str, request: Request):
    """AI-summarize all comments/feedback for a project"""
    user = await get_current_user(request)
    
    comments = await db.comments.find({"project_id": project_id}, {"_id": 0}).to_list(500)
    
    if not comments:
        return {"summary": "No feedback to summarize yet.", "key_themes": [], "action_items": []}
    
    comments_text = "\n".join([f"[{c.get('stage', '')}] {c.get('author_name', '')}: {c.get('text', '')}" for c in comments])
    
    await _charge_or_block(user, 'feedback_summary')
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"feedback_sum_{uuid.uuid4().hex[:8]}",
            system_message="You summarize project feedback into actionable insights."
        ).with_model("openai", "gpt-4o-mini")
        
        prompt = f"""Summarize the following project feedback comments into key themes and action items. Return ONLY valid JSON:

{comments_text}

{{
  "summary": "2-3 sentence overall summary",
  "key_themes": ["theme 1", "theme 2", "theme 3"],
  "action_items": ["action 1", "action 2"],
  "sentiment": "positive/neutral/negative/mixed"
}}"""
        
        response = await chat.send_message(UserMessage(text=prompt))
        text = response.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        return json.loads(text)
    except Exception as e:
        logger.error(f"AI feedback summary failed: {e}")
        return {"summary": "Unable to generate summary", "key_themes": [], "action_items": [], "sentiment": "unknown"}


# ============ AI PROJECT MANAGER ============

class PMChatRequest(BaseModel):
    message: str
    history: List[Dict[str, str]] = []

@router.post("/projects/{project_id}/pm/chat")
async def pm_chat(project_id: str, body: PMChatRequest, request: Request):
    """AI Project Manager chat - context-aware assistant for the project."""
    user = await get_current_user(request)

    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Gather project context
    brief = await db.briefs.find_one({"project_id": project_id}, {"_id": 0, "ai_summary": 1, "parsed_fields": 1})
    chars = await db.characters.find({"project_id": project_id}, {"_id": 0, "character_id": 1, "status": 1, "locked": 1, "version": 1}).to_list(50)
    sbs = await db.storyboards.find({"project_id": project_id}, {"_id": 0, "storyboard_id": 1, "version": 1, "locked": 1, "source": 1}).to_list(50)
    scripts = await db.scripts.find({"project_id": project_id}, {"_id": 0, "script_id": 1, "version": 1, "locked": 1}).to_list(50)
    pfiles = await db.production_files.find({"project_id": project_id}, {"_id": 0, "file_type": 1}).to_list(50)
    comments = await db.comments.find({"project_id": project_id}, {"_id": 0, "stage": 1, "text": 1, "author_name": 1}).sort("created_at", -1).to_list(20)
    members = await db.agency_members.find({"agency_id": project.get("agency_id")}, {"_id": 0, "name": 1, "email": 1, "role": 1}).to_list(50)

    stages = project.get("stages", {})
    stage_summary = {s: {"approved": stages.get(s, {}).get("approved", False)} for s in PIPELINE_STAGES}

    context = f"""You are the AI Project Manager for "{project.get('name', 'this project')}".
Client: {project.get('client_name', 'N/A')}
Current stage: {project.get('current_stage', 'brief')}

Stage approvals: {json.dumps(stage_summary)}
Brief summary: {brief.get('ai_summary', 'No brief yet') if brief else 'No brief yet'}
Characters: {len(chars)} versions ({sum(1 for c in chars if c.get('locked'))} locked)
Storyboards: {len(sbs)} versions ({sum(1 for s in sbs if s.get('locked'))} locked)
Scripts: {len(scripts)} versions ({sum(1 for s in scripts if s.get('locked'))} locked)
Production files: {len(pfiles)} ({', '.join(set(p.get('file_type','') for p in pfiles)) if pfiles else 'none'})
Team: {', '.join(f"{m.get('name','?')} ({m.get('role','')})" for m in members) if members else 'No team yet'}
Recent comments: {json.dumps([{"stage": c["stage"], "author": c.get("author_name",""), "text": c["text"][:80]} for c in comments[:5]])}

Your job:
- Answer questions about project status, progress, and next steps
- Suggest improvements and flag potential issues
- Help with creative direction based on the brief
- Be concise, actionable, and professional
- When suggesting next steps, be specific about which stage needs attention"""

    await _charge_or_block(user, 'pm_chat')
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"pm_chat_{project_id}_{uuid.uuid4().hex[:8]}",
            system_message=context
        ).with_model("openai", "gpt-4o-mini")

        # Add conversation history
        for msg in body.history[-6:]:
            if msg.get("role") == "user":
                chat.add_message(UserMessage(text=msg["text"]))
            else:
                chat.add_message(UserMessage(text=f"[Your previous response]: {msg['text'][:200]}"))

        response = await chat.send_message(UserMessage(text=body.message))
        return {"reply": response, "project_id": project_id}
    except Exception as e:
        logger.error(f"PM chat failed: {e}")
        return {"reply": "I'm having trouble connecting right now. Please try again in a moment.", "project_id": project_id}


# ============ APPROVAL REMINDERS ============

@router.get("/projects/{project_id}/reminders")
async def get_approval_reminders(project_id: str, request: Request):
    """Get stages that are overdue for approval."""
    user = await get_current_user(request)

    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    reminders = []
    stages = project.get("stages", {})
    now = datetime.now(timezone.utc)

    for stage_name in PIPELINE_STAGES:
        sd = stages.get(stage_name, {})
        if sd.get("approved"):
            continue

        # Check if this stage has content ready for approval
        has_content = False
        has_locked = False

        if stage_name == "brief":
            brief = await db.briefs.find_one({"project_id": project_id})
            has_content = brief is not None
            has_locked = has_content  # Brief doesn't need locking
        elif stage_name == "character":
            chars = await db.characters.find({"project_id": project_id}).to_list(100)
            has_content = len(chars) > 0
            has_locked = any(c.get("locked") for c in chars)
        elif stage_name == "storyboard":
            sbs = await db.storyboards.find({"project_id": project_id}).to_list(100)
            has_content = len(sbs) > 0
            has_locked = any(s.get("locked") for s in sbs)
        elif stage_name == "script":
            scripts = await db.scripts.find({"project_id": project_id}).to_list(100)
            has_content = len(scripts) > 0
            has_locked = any(s.get("locked") for s in scripts)
        elif stage_name == "production":
            pfiles = await db.production_files.find({"project_id": project_id}).to_list(100)
            has_content = len(pfiles) > 0
            has_locked = has_content
        elif stage_name == "delivery":
            has_content = True
            has_locked = True

        if not has_content:
            continue

        # Find oldest content creation time for this stage
        oldest_ts = None
        collections_map = {
            "brief": "briefs", "character": "characters",
            "storyboard": "storyboards", "script": "scripts",
            "production": "production_files"
        }
        col_name = collections_map.get(stage_name)
        if col_name:
            oldest = await db[col_name].find({"project_id": project_id}, {"_id": 0, "created_at": 1}).sort("created_at", 1).limit(1).to_list(1)
            if oldest and oldest[0].get("created_at"):
                oldest_ts = oldest[0]["created_at"]

        if oldest_ts:
            created = datetime.fromisoformat(oldest_ts) if isinstance(oldest_ts, str) else oldest_ts
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
            hours_waiting = (now - created).total_seconds() / 3600
        else:
            hours_waiting = 0

        # Determine urgency
        urgency = "normal"
        if hours_waiting > 48:
            urgency = "overdue"
        elif hours_waiting > 24:
            urgency = "attention"

        if has_content:
            reminders.append({
                "stage": stage_name,
                "has_content": True,
                "has_locked": has_locked,
                "hours_waiting": round(hours_waiting, 1),
                "urgency": urgency,
                "message": f"{stage_name.capitalize()} has content {'locked and ' if has_locked else ''}waiting for approval ({round(hours_waiting)}h)"
                    if hours_waiting > 1 else f"{stage_name.capitalize()} has content ready"
            })

    return {"reminders": reminders, "project_id": project_id}


# ============ REVENUE & ANALYTICS ============

@router.get("/analytics/revenue")
async def get_revenue_analytics(request: Request):
    """Get agency revenue analytics from template sales and project activity."""
    user = await get_current_user(request)

    # Get user's agency
    membership = await db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    agency_id = membership["agency_id"] if membership else None

    if not agency_id:
        agency = await db.agencies.find_one({"created_by": user["user_id"]}, {"_id": 0})
        agency_id = agency["agency_id"] if agency else None

    if not agency_id:
        return {"revenue": [], "total": 0, "templates": [], "projects_count": 0}

    # Get all templates by this agency
    templates = await db.agency_templates.find(
        {"agency_id": agency_id},
        {"_id": 0, "template_id": 1, "name": 1, "price": 1, "use_count": 1, "created_at": 1}
    ).to_list(100)

    # Calculate template revenue
    template_revenue = []
    total = 0
    for t in templates:
        uses = t.get("use_count", 0)
        price = t.get("price", 0)
        rev = uses * price
        total += rev
        template_revenue.append({
            "template_id": t["template_id"],
            "name": t.get("name", "Unnamed"),
            "price": price,
            "uses": uses,
            "revenue": rev,
            "created_at": t.get("created_at", "")
        })

    # Get project count and activity
    projects = await db.projects.find({"agency_id": agency_id}, {"_id": 0, "project_id": 1, "current_stage": 1, "created_at": 1}).to_list(500)

    # Stage distribution
    stage_dist = {}
    for p in projects:
        stage = p.get("current_stage", "brief")
        stage_dist[stage] = stage_dist.get(stage, 0) + 1

    # Monthly project creation (last 6 months)
    monthly = {}
    for p in projects:
        if p.get("created_at"):
            try:
                dt = datetime.fromisoformat(p["created_at"]) if isinstance(p["created_at"], str) else p["created_at"]
                key = dt.strftime("%Y-%m")
                monthly[key] = monthly.get(key, 0) + 1
            except Exception:
                pass

    return {
        "total_revenue": total,
        "templates": sorted(template_revenue, key=lambda x: x["revenue"], reverse=True),
        "projects_count": len(projects),
        "stage_distribution": stage_dist,
        "monthly_projects": monthly,
        "commission_rate": 0.15  # 15% platform commission
    }


# ============ ACTIVITY LOG ============

@router.get("/projects/{project_id}/activity")
async def get_activity(project_id: str, request: Request):
    """Get activity feed for a project — combines comments, approvals, assignments"""
    user = await get_current_user(request)
    activities = []

    # Comments as activity
    comments = await db.comments.find({"project_id": project_id}, {"_id": 0}).to_list(200)
    for c in comments:
        activities.append({
            "type": "comment",
            "user": c.get("author_name", "Unknown"),
            "stage": c.get("stage", ""),
            "text": c.get("text", ""),
            "timestamp": c.get("created_at", ""),
        })

    # Assignments as activity
    assignments = await db.stage_assignments.find({"project_id": project_id}, {"_id": 0}).to_list(50)
    for a in assignments:
        activities.append({
            "type": "assignment",
            "user": a.get("vendor_email", ""),
            "stage": a.get("stage", ""),
            "text": f"Assigned to {a.get('stage', '')}",
            "timestamp": a.get("assigned_at", ""),
        })

    # Stage approvals from project data
    project = await db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if project:
        for stage_name, stage_data in project.get("stages", {}).items():
            if stage_data.get("approved_at"):
                activities.append({
                    "type": "approval",
                    "user": stage_data.get("approved_by", ""),
                    "stage": stage_name,
                    "text": f"{stage_name.title()} stage approved",
                    "timestamp": stage_data["approved_at"],
                })
            if stage_data.get("rejected_at"):
                activities.append({
                    "type": "rejection",
                    "user": stage_data.get("rejected_by", ""),
                    "stage": stage_name,
                    "text": f"{stage_name.title()} stage rejected",
                    "timestamp": stage_data["rejected_at"],
                })

    activities.sort(key=lambda x: x.get("timestamp", ""), reverse=True)
    return activities[:100]


# ============ CHAT MESSAGES ============

@router.get("/projects/{project_id}/chat")
async def get_chat(project_id: str, request: Request):
    user = await get_current_user(request)
    messages = await db.chat_messages.find({"project_id": project_id}, {"_id": 0}).to_list(200)
    return messages


@router.post("/projects/{project_id}/chat")
async def send_chat(project_id: str, request: Request):
    user = await get_current_user(request)
    body = await request.json()
    msg = {
        "message_id": f"msg_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "sender_id": user["user_id"],
        "sender_name": user.get("name", user.get("email", "Unknown")),
        "sender_picture": user.get("picture", ""),
        "text": body.get("text", ""),
        "mentions": body.get("mentions", []),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.chat_messages.insert_one(msg)
    msg.pop("_id", None)
    return msg
