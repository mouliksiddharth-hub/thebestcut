"""
Agency CRUD + members + clients/vendors + upload + dashboard.
"""
from datetime import datetime, timezone
from fastapi import HTTPException, Request, UploadFile, File, Form
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
import uuid
import json
import os
import logging

from llm_shim import LlmChat, UserMessage

from . import _shared as _s
from ._shared import (
    get_current_user,
    require_paid_user,
    _charge_or_block,
    _refund,
    _is_admin,
    AGENCY_COSTS,
    PIPELINE_STAGES,
    CreateAgencyRequest,
    CreateProjectRequest,
    BriefSubmitRequest,
    CharacterVersionRequest,
    CharacterStatusRequest,
    CommentRequest,
    StageApprovalRequest,
    InviteMemberRequest,
)

logger = logging.getLogger("agency")

# ============ AGENCY CRUD ============

@_s.router.post("/create")
async def create_agency(req: CreateAgencyRequest, request: Request):
    user = await require_paid_user(request)
    
    existing = await _s.db.agencies.find_one({"created_by": user["user_id"]}, {"_id": 0})
    if existing:
        return existing
    
    agency = {
        "agency_id": f"agency_{uuid.uuid4().hex[:12]}",
        "name": req.name,
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await _s.db.agencies.insert_one(agency)
    
    await _s.db.agency_members.insert_one({
        "agency_id": agency["agency_id"],
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user.get("name", ""),
        "role": "admin",
        "joined_at": datetime.now(timezone.utc).isoformat()
    })
    
    return {k: v for k, v in agency.items() if k != "_id"}

@_s.router.get("/me")
async def get_my_agency(request: Request):
    user = await get_current_user(request)
    
    member = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        return {"agency": None, "role": None}
    
    agency = await _s.db.agencies.find_one({"agency_id": member["agency_id"]}, {"_id": 0})
    return {"agency": agency, "role": member["role"], "user": user}


class RenameAgencyRequest(BaseModel):
    name: str


@_s.router.put("/rename")
async def rename_agency(body: RenameAgencyRequest, request: Request):
    """Rename the user's agency. Only the creator or a member with `admin`
    role (or a platform Emergent-admin) is authorized."""
    user = await require_paid_user(request)
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Agency name cannot be empty")

    member = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=404, detail="No agency found")
    agency = await _s.db.agencies.find_one({"agency_id": member["agency_id"]}, {"_id": 0})
    if not agency:
        raise HTTPException(status_code=404, detail="Agency record missing")
    is_creator = agency.get("created_by") == user["user_id"]
    is_agency_admin = member.get("role") == "admin"
    if not (is_creator or is_agency_admin or _is_admin(user)):
        raise HTTPException(status_code=403, detail="Only the agency owner or an admin can rename")

    await _s.db.agencies.update_one(
        {"agency_id": agency["agency_id"]},
        {"$set": {"name": name, "updated_at": datetime.now(timezone.utc).isoformat()}},
    )
    updated = await _s.db.agencies.find_one({"agency_id": agency["agency_id"]}, {"_id": 0})
    return updated

# ============ MEMBERS ============

@_s.router.post("/members/invite")
async def invite_member(req: InviteMemberRequest, request: Request):
    user = await require_paid_user(request)
    member = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member or member["role"] != "admin":
        raise HTTPException(status_code=403, detail="Only admins can invite members")
    
    existing = await _s.db.agency_members.find_one(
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
    await _s.db.agency_members.insert_one(invite)
    return {k: v for k, v in invite.items() if k != "_id"}

@_s.router.get("/members")
async def list_members(request: Request):
    user = await get_current_user(request)
    member = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    members = await _s.db.agency_members.find({"agency_id": member["agency_id"]}, {"_id": 0}).to_list(100)
    return members

@_s.router.get("/clients")
async def list_clients(request: Request):
    user = await get_current_user(request)
    member = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    clients = await _s.db.agency_members.find(
        {"agency_id": member["agency_id"], "role": "client"}, {"_id": 0}
    ).to_list(100)
    return clients

@_s.router.get("/vendors")
async def list_vendors(request: Request):
    user = await get_current_user(request)
    member = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    vendors = await _s.db.agency_members.find(
        {"agency_id": member["agency_id"], "role": "vendor"}, {"_id": 0}
    ).to_list(100)
    return vendors

# ============ UPLOAD (for character images) ============

@_s.router.post("/upload")
async def upload_file(request: Request, file: UploadFile = File(...)):
    user = await require_paid_user(request)
    
    ext = file.filename.split(".")[-1].lower()
    if ext not in ["jpg", "jpeg", "png", "webp", "svg"]:
        raise HTTPException(status_code=400, detail="Invalid file type")
    
    filename = f"agency_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = _s.UPLOADS_DIR / filename
    
    with open(filepath, "wb") as f:
        content = await file.read()
        f.write(content)
    
    url = f"/api/uploads/{filename}"
    return {"url": url, "filename": filename}

# ============ DASHBOARD STATS ============

@_s.router.get("/dashboard")
async def get_dashboard(request: Request):
    user = await get_current_user(request)
    member = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        return {"agency": None}
    
    agency = await _s.db.agencies.find_one({"agency_id": member["agency_id"]}, {"_id": 0})
    projects = await _s.db.projects.find({"agency_id": member["agency_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)
    members = await _s.db.agency_members.find({"agency_id": member["agency_id"]}, {"_id": 0}).to_list(100)
    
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
