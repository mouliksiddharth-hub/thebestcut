"""
Projects CRUD, stage approvals, comments, timeline, activity, chat.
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

# ============ PROJECTS ============

@_s.router.post("/projects")
async def create_project(req: CreateProjectRequest, request: Request):
    user = await require_paid_user(request)
    member = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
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
    await _s.db.projects.insert_one(project)
    return {k: v for k, v in project.items() if k != "_id"}

@_s.router.get("/projects")
async def list_projects(request: Request):
    user = await get_current_user(request)
    member = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    projects = await _s.db.projects.find({"agency_id": member["agency_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return projects

@_s.router.get("/projects/{project_id}")
async def get_project(project_id: str, request: Request):
    user = await get_current_user(request)
    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project

class RenameProjectRequest(BaseModel):
    name: str

@_s.router.put("/projects/{project_id}/rename")
async def rename_project(project_id: str, body: RenameProjectRequest, request: Request):
    """Rename a project."""
    user = await require_paid_user(request)
    if not body.name.strip():
        raise HTTPException(status_code=400, detail="Name cannot be empty")
    await _s.db.projects.update_one(
        {"project_id": project_id},
        {"$set": {"name": body.name.strip()}}
    )
    updated = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    return updated


@_s.router.delete("/projects/{project_id}")
async def delete_project(project_id: str, request: Request):
    """Delete a project and every artefact attached to it.

    Cascades across all stage collections (briefs, characters, storyboards,
    scripts, production files, delivery files/reviews, comments, activity,
    timeline, chat, assignments) so no orphan records remain.
    """
    user = await require_paid_user(request)

    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Authorization: project owner, agency admin, or platform super-admin may delete.
    member = await _s.db.agency_members.find_one(
        {"user_id": user["user_id"], "agency_id": project.get("agency_id")},
        {"_id": 0},
    )
    is_owner = project.get("created_by") == user["user_id"]
    is_agency_admin = bool(member and member.get("role") == "admin")
    if not (is_owner or is_agency_admin or _is_admin(user)):
        raise HTTPException(status_code=403, detail="Only the project owner or an agency admin can delete this project")

    # Cascade delete across every per-project collection in the app.
    collections_to_purge = [
        "projects",                # the project itself
        "briefs", "brief_attachments",
        "characters", "character_guides",
        "storyboards", "storyboard_references", "storyboard_assets", "storyboard_scenes",
        "scripts", "script_references",
        "production_files",
        "delivery_files", "delivery_reviews",
        "comments", "activity", "timeline", "chat_messages",
        "assignments",
        "reminders",
    ]
    counts = {}
    for coll in collections_to_purge:
        if coll == "projects":
            res = await _s.db.projects.delete_one({"project_id": project_id})
        else:
            res = await _s.db[coll].delete_many({"project_id": project_id})
        counts[coll] = res.deleted_count

    return {"project_id": project_id, "deleted": True, "cascade": counts}

# ============ APPROVAL GATES ============

@_s.router.put("/projects/{project_id}/stages/{stage}/approve")
async def approve_stage(project_id: str, stage: str, req: StageApprovalRequest, request: Request):
    user = await require_paid_user(request)
    
    if stage not in PIPELINE_STAGES:
        raise HTTPException(status_code=400, detail=f"Invalid stage: {stage}")
    
    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    stages = project.get("stages", {})
    
    if req.approved:
        # Check if a final selection is locked for stages that require it
        if stage == "character":
            locked = await _s.db.characters.find_one({"project_id": project_id, "locked": True}, {"_id": 0})
            if not locked:
                raise HTTPException(status_code=400, detail="Lock a final character before approving this stage")
        elif stage == "storyboard":
            locked = await _s.db.storyboards.find_one({"project_id": project_id, "locked": True}, {"_id": 0})
            if not locked:
                raise HTTPException(status_code=400, detail="Lock a final storyboard before approving this stage")
        elif stage == "script":
            locked = await _s.db.scripts.find_one({"project_id": project_id, "locked": True}, {"_id": 0})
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
    
    await _s.db.projects.update_one(
        {"project_id": project_id},
        {"$set": {"stages": stages, "current_stage": current_stage}}
    )
    
    updated = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    
    # Add vendor invite suggestion after brief approval
    suggest_vendor_invite = False
    if stage == "brief" and req.approved:
        members = await _s.db.agency_members.find({"agency_id": updated.get("agency_id"), "role": "vendor"}, {"_id": 0}).to_list(1)
        if not members:
            suggest_vendor_invite = True
    
    result = {**updated, "suggest_vendor_invite": suggest_vendor_invite}
    return result

@_s.router.put("/projects/{project_id}/stages/{stage}/unlock")
async def unlock_stage(project_id: str, stage: str, request: Request):
    """Unlock/unapprove a stage, reverting it to active and re-locking subsequent stages."""
    user = await require_paid_user(request)
    if stage not in PIPELINE_STAGES:
        raise HTTPException(status_code=400, detail=f"Invalid stage: {stage}")
    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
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

    await _s.db.projects.update_one(
        {"project_id": project_id},
        {"$set": {"stages": stages, "current_stage": stage}}
    )
    updated = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    return updated


@_s.router.delete("/projects/{project_id}/stages/{stage}/reset")
async def reset_stage(project_id: str, stage: str, request: Request):
    """Reset a stage: delete all data for that stage and revert its approval status."""
    user = await require_paid_user(request)

    if stage not in PIPELINE_STAGES:
        raise HTTPException(status_code=400, detail=f"Invalid stage: {stage}")

    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Delete stage-specific data
    if stage == "brief":
        await _s.db.briefs.delete_many({"project_id": project_id})
        await _s.db.brief_attachments.delete_many({"project_id": project_id})
    elif stage == "character":
        await _s.db.characters.delete_many({"project_id": project_id})
    elif stage == "storyboard":
        await _s.db.storyboards.delete_many({"project_id": project_id})
        await _s.db.storyboard_references.delete_many({"project_id": project_id})
    elif stage == "script":
        await _s.db.scripts.delete_many({"project_id": project_id})
    elif stage == "production":
        await _s.db.production_files.delete_many({"project_id": project_id})
    elif stage == "delivery":
        await _s.db.delivery_reviews.delete_many({"project_id": project_id})
        await _s.db.delivery_files.delete_many({"project_id": project_id})

    # Delete comments for this stage
    await _s.db.comments.delete_many({"project_id": project_id, "stage": stage})

    # Revert stage approval
    stages = project.get("stages", {})
    stages[stage]["approved"] = False
    stages[stage]["approved_by"] = None
    stages[stage]["approved_at"] = None
    stages[stage]["status"] = "active"

    await _s.db.projects.update_one(
        {"project_id": project_id},
        {"$set": {"stages": stages, "current_stage": stage}}
    )

    updated = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    return updated

# ============ COMMENTS ============

@_s.router.post("/projects/{project_id}/comments")
async def add_comment(project_id: str, req: CommentRequest, request: Request):
    user = await require_paid_user(request)
    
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
    await _s.db.comments.insert_one(comment)
    return {k: v for k, v in comment.items() if k != "_id"}

@_s.router.get("/projects/{project_id}/comments")
async def list_comments(project_id: str, request: Request, stage: Optional[str] = None):
    user = await get_current_user(request)
    
    query = {"project_id": project_id}
    if stage:
        query["stage"] = stage
    
    comments = await _s.db.comments.find(query, {"_id": 0}).sort("created_at", -1).to_list(200)
    return comments

@_s.router.delete("/projects/{project_id}/comments/{comment_id}")
async def delete_comment(project_id: str, comment_id: str, request: Request):
    """Delete a comment. Only the author can delete."""
    user = await require_paid_user(request)
    comment = await _s.db.comments.find_one({"comment_id": comment_id, "project_id": project_id}, {"_id": 0})
    if not comment:
        raise HTTPException(status_code=404, detail="Comment not found")
    if comment.get("author_id") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the author can delete this comment")
    await _s.db.comments.delete_one({"comment_id": comment_id, "project_id": project_id})
    return {"deleted": True}

# ============ PROJECT TIMELINE ============

@_s.router.get("/projects/{project_id}/timeline")
async def get_project_timeline(project_id: str, request: Request):
    """Get chronological activity timeline for a project."""
    user = await get_current_user(request)

    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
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
    briefs = await _s.db.briefs.find({"project_id": project_id}, {"_id": 0}).to_list(50)
    for b in briefs:
        events.append({
            "type": "brief_parsed", "stage": "brief",
            "title": "Brief Parsed by AI",
            "detail": (b.get("ai_summary") or "")[:100],
            "actor": b.get("created_by", ""),
            "timestamp": b.get("created_at", "")
        })

    # Brief attachments
    atts = await _s.db.brief_attachments.find({"project_id": project_id}, {"_id": 0}).to_list(50)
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
    chars = await _s.db.characters.find({"project_id": project_id}, {"_id": 0}).to_list(100)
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
    sbs = await _s.db.storyboards.find({"project_id": project_id}, {"_id": 0}).to_list(100)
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
    refs = await _s.db.storyboard_references.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    for r in refs:
        events.append({
            "type": "upload", "stage": "storyboard",
            "title": f"Reference Scene {r.get('scene_number', '?')} Uploaded",
            "detail": r.get("description", ""),
            "actor": r.get("uploaded_by", ""),
            "timestamp": r.get("created_at", "")
        })

    # Scripts
    scripts = await _s.db.scripts.find({"project_id": project_id}, {"_id": 0}).to_list(100)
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
    pfiles = await _s.db.production_files.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    for pf in pfiles:
        events.append({
            "type": "upload", "stage": "production",
            "title": f"{pf.get('file_type', 'file').capitalize()} Uploaded",
            "detail": pf.get("original_name", ""),
            "actor": pf.get("uploaded_by", ""),
            "timestamp": pf.get("created_at", "")
        })

    # Delivery reviews
    reviews = await _s.db.delivery_reviews.find({"project_id": project_id}, {"_id": 0}).to_list(100)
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
    comments = await _s.db.comments.find({"project_id": project_id}, {"_id": 0}).to_list(200)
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
        users = await _s.db.users.find({"user_id": {"$in": actor_ids}}, {"_id": 0, "user_id": 1, "name": 1, "picture": 1}).to_list(100)
        actors = {u["user_id"]: u for u in users}

    for e in events:
        if not e.get("actor_name") and e.get("actor") in actors:
            e["actor_name"] = actors[e["actor"]].get("name", "Unknown")
            e["actor_picture"] = actors[e["actor"]].get("picture", "")

    return {"events": events, "project": project}


# ============ ACTIVITY LOG ============

@_s.router.get("/projects/{project_id}/activity")
async def get_activity(project_id: str, request: Request):
    """Get activity feed for a project — combines comments, approvals, assignments"""
    user = await get_current_user(request)
    activities = []

    # Comments as activity
    comments = await _s.db.comments.find({"project_id": project_id}, {"_id": 0}).to_list(200)
    for c in comments:
        activities.append({
            "type": "comment",
            "user": c.get("author_name", "Unknown"),
            "stage": c.get("stage", ""),
            "text": c.get("text", ""),
            "timestamp": c.get("created_at", ""),
        })

    # Assignments as activity
    assignments = await _s.db.stage_assignments.find({"project_id": project_id}, {"_id": 0}).to_list(50)
    for a in assignments:
        activities.append({
            "type": "assignment",
            "user": a.get("vendor_email", ""),
            "stage": a.get("stage", ""),
            "text": f"Assigned to {a.get('stage', '')}",
            "timestamp": a.get("assigned_at", ""),
        })

    # Stage approvals from project data
    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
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

@_s.router.get("/projects/{project_id}/chat")
async def get_chat(project_id: str, request: Request):
    user = await get_current_user(request)
    messages = await _s.db.chat_messages.find({"project_id": project_id}, {"_id": 0}).to_list(200)
    return messages


@_s.router.post("/projects/{project_id}/chat")
async def send_chat(project_id: str, request: Request):
    user = await require_paid_user(request)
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
    await _s.db.chat_messages.insert_one(msg)
    msg.pop("_id", None)
    return msg
