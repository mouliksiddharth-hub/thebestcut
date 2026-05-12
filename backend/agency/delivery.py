"""
Delivery-stage uploads, list, delete, feedback, reviews.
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

# ============ DELIVERY ============

@_s.router.post("/projects/{project_id}/delivery/upload")
async def upload_delivery_file(project_id: str, request: Request, file: UploadFile = File(...), notes: str = Form("")):
    """Upload a final video to the delivery stage."""
    user = await require_paid_user(request)
    ext = file.filename.split(".")[-1].lower()
    allowed = ["mp4", "mov", "avi", "webm", "mkv"]
    if ext not in allowed:
        raise HTTPException(status_code=400, detail=f"Supported: {', '.join(allowed)}")
    filename = f"delivery_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = _s.UPLOADS_DIR / filename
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
    await _s.db.delivery_files.insert_one(delivery_file)
    return {k: v for k, v in delivery_file.items() if k != "_id"}

@_s.router.get("/projects/{project_id}/delivery/files")
async def list_delivery_files(project_id: str, request: Request):
    user = await get_current_user(request)
    files = await _s.db.delivery_files.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return files

@_s.router.delete("/projects/{project_id}/delivery/files/{delivery_file_id}")
async def delete_delivery_file(project_id: str, delivery_file_id: str, request: Request):
    user = await require_paid_user(request)
    df = await _s.db.delivery_files.find_one({"delivery_file_id": delivery_file_id, "project_id": project_id}, {"_id": 0})
    if not df:
        raise HTTPException(status_code=404, detail="File not found")
    if df.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete")
    await _s.db.delivery_files.delete_one({"delivery_file_id": delivery_file_id, "project_id": project_id})
    return {"deleted": True}

@_s.router.put("/projects/{project_id}/delivery/files/{delivery_file_id}/feedback")
async def update_delivery_feedback(project_id: str, delivery_file_id: str, request: Request):
    """Update feedback text on a delivery file."""
    user = await require_paid_user(request)
    body = await request.json()
    feedback = body.get("feedback", "")
    df = await _s.db.delivery_files.find_one({"delivery_file_id": delivery_file_id, "project_id": project_id}, {"_id": 0})
    if not df:
        raise HTTPException(status_code=404, detail="File not found")
    await _s.db.delivery_files.update_one(
        {"delivery_file_id": delivery_file_id, "project_id": project_id},
        {"$set": {"feedback": feedback, "feedback_by": user["user_id"]}}
    )
    updated = await _s.db.delivery_files.find_one({"delivery_file_id": delivery_file_id, "project_id": project_id}, {"_id": 0})
    return updated

@_s.router.get("/projects/{project_id}/delivery")
async def get_delivery(project_id: str, request: Request):
    user = await get_current_user(request)
    
    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    prod_files = await _s.db.production_files.find({"project_id": project_id, "file_type": "video"}, {"_id": 0}).sort("created_at", -1).to_list(10)
    reviews = await _s.db.delivery_reviews.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).to_list(100)
    
    return {
        "project": project,
        "video_files": prod_files,
        "reviews": reviews,
        "is_approved": project.get("stages", {}).get("delivery", {}).get("approved", False)
    }

@_s.router.post("/projects/{project_id}/delivery/review")
async def add_delivery_review(project_id: str, request: Request):
    """Add a timestamp comment/review on the final video"""
    user = await require_paid_user(request)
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
    await _s.db.delivery_reviews.insert_one(review)
    return {k: v for k, v in review.items() if k != "_id"}

@_s.router.delete("/projects/{project_id}/delivery/reviews/{review_id}")
async def delete_delivery_review(project_id: str, review_id: str, request: Request):
    """Delete a delivery review. Only the author can delete."""
    user = await require_paid_user(request)
    review = await _s.db.delivery_reviews.find_one({"review_id": review_id, "project_id": project_id}, {"_id": 0})
    if not review:
        raise HTTPException(status_code=404, detail="Review not found")
    if review.get("author_id") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the author can delete this review")
    await _s.db.delivery_reviews.delete_one({"review_id": review_id, "project_id": project_id})
    return {"deleted": True}


# ─── Final vendor (whose cut is shipping) ───

@_s.router.put("/projects/{project_id}/delivery/final-vendor")
async def set_final_vendor(project_id: str, request: Request):
    """Mark which vendor's cut is the final/shipping one. Persisted on the project doc."""
    user = await require_paid_user(request)
    body = await request.json()
    vendor_email = (body.get("vendor_email") or "").strip()
    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    await _s.db.projects.update_one(
        {"project_id": project_id},
        {"$set": {
            "delivery_final_vendor": vendor_email or None,
            "delivery_final_vendor_set_by": user["user_id"],
            "delivery_final_vendor_set_at": datetime.now(timezone.utc).isoformat(),
        }}
    )
    return {"project_id": project_id, "delivery_final_vendor": vendor_email or None}


# ─── Export manifest (single JSON with every deliverable URL) ───

@_s.router.get("/projects/{project_id}/delivery/export")
async def export_delivery_manifest(project_id: str, request: Request):
    """Return a comprehensive manifest of every artefact for the project.

    Frontend downloads this as a JSON file — gives the client one document
    listing every asset URL + script + character refs + storyboard panels +
    production assets + final deliveries, ready for handoff.
    """
    user = await get_current_user(request)
    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    brief = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0}) or {}
    script = await _s.db.scripts.find_one({"project_id": project_id}, {"_id": 0}) or {}
    characters = await _s.db.characters.find({"project_id": project_id}, {"_id": 0}).to_list(50)
    storyboards = await _s.db.storyboards.find({"project_id": project_id}, {"_id": 0}).to_list(20)
    storyboard_scenes = await _s.db.storyboard_scenes.find({"project_id": project_id}, {"_id": 0}).to_list(200)
    prod_files = await _s.db.production_files.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).to_list(500)
    delivery_files = await _s.db.delivery_files.find({"project_id": project_id}, {"_id": 0}).sort("created_at", -1).to_list(50)
    reviews = await _s.db.delivery_reviews.find({"project_id": project_id}, {"_id": 0}).sort("timestamp", 1).to_list(500)

    manifest = {
        "schema": "thebestcut.delivery.manifest.v1",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "generated_by": {"user_id": user["user_id"], "email": user.get("email", "")},
        "project": {
            "project_id": project.get("project_id"),
            "name": project.get("name"),
            "client_email": project.get("client_email"),
            "status": project.get("status"),
            "created_at": project.get("created_at"),
            "final_vendor": project.get("delivery_final_vendor"),
        },
        "brief": brief,
        "script": {
            "content": script.get("content") or script.get("script") or "",
            "version": script.get("version"),
            "updated_at": script.get("updated_at"),
        },
        "characters": [{
            "character_id": c.get("character_id"),
            "name": c.get("name"),
            "image_url": c.get("image_url"),
            "framing": c.get("framing"),
            "seed": c.get("seed"),
        } for c in characters],
        "storyboards": [{
            "storyboard_id": s.get("storyboard_id"),
            "panels": s.get("panels", []),
            "seed": s.get("seed"),
            "style": s.get("style"),
        } for s in storyboards],
        "storyboard_scenes": storyboard_scenes,
        "production_files": [{
            "file_id": p.get("file_id"),
            "url": p.get("file_url"),
            "name": p.get("original_name"),
            "type": p.get("file_type"),
            "notes": p.get("notes"),
            "feedback": p.get("feedback"),
            "uploaded_at": p.get("created_at"),
        } for p in prod_files],
        "delivery_files": [{
            "file_id": d.get("delivery_file_id"),
            "url": d.get("file_url"),
            "name": d.get("original_name"),
            "notes": d.get("notes"),
            "feedback": d.get("feedback"),
            "uploaded_at": d.get("created_at"),
        } for d in delivery_files],
        "timestamp_reviews": [{
            "review_id": r.get("review_id"),
            "timestamp": r.get("timestamp"),
            "text": r.get("text"),
            "author": r.get("author_name"),
            "created_at": r.get("created_at"),
        } for r in reviews],
        "counts": {
            "characters": len(characters),
            "storyboards": len(storyboards),
            "production_files": len(prod_files),
            "delivery_files": len(delivery_files),
            "reviews": len(reviews),
        },
    }
    return manifest
