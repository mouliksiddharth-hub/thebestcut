"""
Shared pytest fixtures for TheBestCut backend smoke + integration tests.

Replaces the per-script copy-paste of `seed_user / make_session / load_dotenv /
read frontend .env` that lived across 11 smoke scripts in /app/tests.

Uses SYNC pymongo for fixture setup/teardown — Motor + asyncio across pytest
fixtures + sync test bodies caused "Future attached to a different loop"
errors. The production app still uses Motor (async); tests only need short DB
ops which sync pymongo handles trivially with zero loop juggling.

Key fixtures
------------
api_base            — Resolved REACT_APP_BACKEND_URL (no trailing slash). Falls
                      back to http://localhost:8001 so tests work pre-deploy.
api                 — `api_base + "/api"`. Most callers want this.
mongo_db            — pymongo handle on the live MongoDB.
seed_session        — Factory: `seed_session(email=..., credits=..., admin=False)`
                      → (user_id, session_token, headers).
admin_token         — Pre-seeded admin user (moulik.siddharth@gmail.com).
                      Returns dict {user_id, token, headers, email}.
http                — `requests.Session()` ready to use.

Markers (see pytest.ini)
------------------------
@pytest.mark.live_n8n      — fires a real n8n webhook
@pytest.mark.live_fal      — spends fal.ai credits
@pytest.mark.live_gemini   — spends Gemini credits
@pytest.mark.live_razorpay — creates a real Razorpay order (no capture)
@pytest.mark.slow          — multi-minute moodboard polls etc

Run subsets:
    pytest /app/backend/tests/smoke -m "not slow and not live_fal"
"""
from __future__ import annotations

import os
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterator

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

ROOT = Path(__file__).resolve().parent.parent.parent  # /app

# Load backend/.env up-front so env-var-driven fixtures see fresh values.
load_dotenv(ROOT / "backend" / ".env", override=False)

# Make backend importable for tests that need internal helpers
# (e.g. simulate_video_generation).
sys.path.insert(0, str(ROOT / "backend"))


# ──────────────────────────────────────────────────────────────────────────────
# Constants
# ──────────────────────────────────────────────────────────────────────────────
ADMIN_EMAIL = (os.environ.get("ADMIN_EMAILS", "moulik.siddharth@gmail.com")
               .split(",")[0].strip())


def _resolve_api_base() -> str:
    """Find the backend URL. Prefer REACT_APP_BACKEND_URL but fall back to the
    local supervisor port so the suite works offline.
    """
    direct = os.environ.get("REACT_APP_BACKEND_URL", "").strip()
    if direct:
        return direct.rstrip("/")
    fe_env = ROOT / "frontend" / ".env"
    if fe_env.exists():
        for line in fe_env.read_text().splitlines():
            if line.startswith("REACT_APP_BACKEND_URL="):
                return line.split("=", 1)[1].strip().rstrip("/")
    return "http://localhost:8001"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ──────────────────────────────────────────────────────────────────────────────
# Session-scoped fixtures
# ──────────────────────────────────────────────────────────────────────────────
@pytest.fixture(scope="session")
def api_base() -> str:
    base = _resolve_api_base()
    print(f"\n[conftest] API base: {base}")
    return base


@pytest.fixture(scope="session")
def api(api_base: str) -> str:
    return f"{api_base}/api"


@pytest.fixture(scope="session")
def mongo_client() -> Iterator[MongoClient]:
    """Single pymongo client per session — share across fixtures + tests."""
    client = MongoClient(os.environ["MONGO_URL"])
    yield client
    client.close()


@pytest.fixture
def mongo_db(mongo_client: MongoClient):
    """Sync pymongo handle. Tests call `mongo_db.users.find_one(...)` directly."""
    return mongo_client[os.environ["DB_NAME"]]


# ──────────────────────────────────────────────────────────────────────────────
# Seeding fixtures
# ──────────────────────────────────────────────────────────────────────────────
@pytest.fixture
def seed_session(mongo_db):
    """Factory fixture — call to mint a fresh user + session token.

    Usage:
        def test_x(seed_session):
            uid, token, headers = seed_session(credits=5000)
            ...

    Every token minted is cleaned up at end-of-test. Users are deleted unless
    `cleanup_user=False` or the email was passed in explicitly (preserves
    real accounts like admins).
    """
    minted: list[tuple[str, str, bool]] = []

    def _mk(
        email: str | None = None,
        credits: int = 5000,
        admin: bool = False,
        name: str = "Pytest Smoke",
        cleanup_user: bool = True,
    ) -> tuple[str, str, dict]:
        email_ = email or f"pytest_{uuid.uuid4().hex[:8]}@test.local"
        existing = mongo_db.users.find_one({"email": email_})
        if existing:
            user_id = existing["user_id"]
            mongo_db.users.update_one(
                {"user_id": user_id},
                {"$set": {
                    "credits": credits,
                    "credits_remaining": credits,
                    **({"admin": True} if admin else {}),
                }},
            )
        else:
            user_id = f"pytest_{uuid.uuid4().hex[:12]}"
            doc = {
                "user_id": user_id,
                "email": email_,
                "name": name,
                "tier": "starter",
                "credits": credits,
                "credits_remaining": credits,
                "created_at": _now_iso(),
            }
            if admin:
                doc["admin"] = True
            mongo_db.users.insert_one(doc)
        token = f"pytest_{uuid.uuid4().hex}"
        mongo_db.user_sessions.insert_one({
            "session_id": str(uuid.uuid4()),
            "user_id": user_id,
            "session_token": token,
            "expires_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            "created_at": _now_iso(),
        })
        # Only auto-cleanup users we created (caller-supplied emails left alone).
        minted.append((user_id, token, cleanup_user and email is None))
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }
        return user_id, token, headers

    yield _mk

    # ── teardown ──
    for user_id, token, cleanup_user in minted:
        mongo_db.user_sessions.delete_many({"session_token": token})
        if cleanup_user:
            mongo_db.users.delete_many({"user_id": user_id})
            mongo_db.agencies.delete_many({"created_by": user_id})
            mongo_db.agency_members.delete_many({"user_id": user_id})


@pytest.fixture(scope="module")
def admin_token(mongo_client):
    """Module-scoped admin session — heavy ops (rename agency, delete project)
    re-use the same token instead of re-seeding per test.

    Idempotent: leaves the admin user document intact, only mints a new
    session row that gets cleaned up at end-of-module.
    """
    db = mongo_client[os.environ["DB_NAME"]]
    user = db.users.find_one({"email": ADMIN_EMAIL})
    if not user:
        user_id = f"admin_{uuid.uuid4().hex[:10]}"
        db.users.insert_one({
            "user_id": user_id,
            "email": ADMIN_EMAIL,
            "name": "Admin Smoke",
            "tier": "admin",
            "credits": 1_000_000_000,
            "credits_remaining": 1_000_000_000,
            "admin": True,
            "created_at": _now_iso(),
        })
        user = {"user_id": user_id, "email": ADMIN_EMAIL}
    token = f"pytest_admin_{uuid.uuid4().hex}"
    db.user_sessions.insert_one({
        "session_id": str(uuid.uuid4()),
        "user_id": user["user_id"],
        "session_token": token,
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
        "created_at": _now_iso(),
    })
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    yield {
        "user_id": user["user_id"], "token": token,
        "headers": headers, "email": ADMIN_EMAIL,
    }
    db.user_sessions.delete_many({"session_token": token})


@pytest.fixture
def http() -> requests.Session:
    """Plain requests session — no auth pre-set so tests mix anon + authed."""
    return requests.Session()
