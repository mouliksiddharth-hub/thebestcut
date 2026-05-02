"""
Production-stage uploads, list, delete, feedback.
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

# ============ PRODUCTION ============

@_s.router.post("/projects/{project_id}/production/upload")
async def upload_production_file(project_id: str, request: Request, file: UploadFile = File(...), file_type: str = Form("video"), notes: str = Form("")):
    """Upload production files (video, audio, images)"""
    user = await require_paid_user(request)
    
    ext = file.filename.split(".")[-1].lower()
    allowed = ["mp4", "mov", "avi", "webm", "mp3", "wav", "aac", "ogg", "jpg", "jpeg", "png", "webp", "gif", "svg", "pdf"]
    if ext not in allowed:
        raise HTTPException(status_code=400, detail=f"Unsupported format. Allowed: {', '.join(allowed)}")
    
    filename = f"prod_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = _s.UPLOADS_DIR / filename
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
    await _s.db.production_files.insert_one(prod_file)
    return {k: v for k, v in prod_file.items() if k != "_id"}

@_s.router.get("/projects/{project_id}/production")
async def list_production_files(project_id: str, request: Request):
    user = await get_current_user(request)
    files = await _s.db.production_files.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return files

@_s.router.delete("/projects/{project_id}/production/{file_id}")
async def delete_production_file(project_id: str, file_id: str, request: Request):
    user = await require_paid_user(request)
    pf = await _s.db.production_files.find_one({"file_id": file_id, "project_id": project_id}, {"_id": 0})
    if not pf:
        raise HTTPException(status_code=404, detail="File not found")
    if pf.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete this")
    await _s.db.production_files.delete_one({"file_id": file_id, "project_id": project_id})
    return {"deleted": True}

@_s.router.put("/projects/{project_id}/production/{file_id}/feedback")
async def update_production_feedback(project_id: str, file_id: str, request: Request):
    """Update feedback text on a production file."""
    user = await require_paid_user(request)
    body = await request.json()
    feedback = body.get("feedback", "")
    pf = await _s.db.production_files.find_one({"file_id": file_id, "project_id": project_id}, {"_id": 0})
    if not pf:
        raise HTTPException(status_code=404, detail="File not found")
    await _s.db.production_files.update_one(
        {"file_id": file_id, "project_id": project_id},
        {"$set": {"feedback": feedback, "feedback_by": user["user_id"]}}
    )
    updated = await _s.db.production_files.find_one({"file_id": file_id, "project_id": project_id}, {"_id": 0})
    return updated
