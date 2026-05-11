"""
Agency project-template marketplace (CRUD + use).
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

# ============ TEMPLATE MARKETPLACE ============

@_s.router.post("/templates")
async def create_template(request: Request):
    """Create a template from a completed project"""
    user = await require_paid_user(request)
    body = await request.json()
    
    member = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    project_id = body.get("project_id")
    if project_id:
        project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
        brief = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0})
        storyboards = await _s.db.storyboards.find({"project_id": project_id}, {"_id": 0}).sort("version", -1).to_list(1)
        scripts = await _s.db.scripts.find({"project_id": project_id}, {"_id": 0}).sort("version", -1).to_list(1)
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
        "agency_name": (await _s.db.agencies.find_one({"agency_id": member["agency_id"]}, {"_id": 0, "name": 1})).get("name", ""),
        "uses_count": 0,
        "rating": 0,
        "status": "published",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await _s.db.agency_templates.insert_one(template)
    return {k: v for k, v in template.items() if k != "_id"}

@_s.router.get("/templates")
async def list_templates(request: Request, category: Optional[str] = None, search: Optional[str] = None):
    """Browse template marketplace"""
    query = {"status": "published"}
    if category and category != "all":
        query["category"] = category
    
    templates = await _s.db.agency_templates.find(query, {"_id": 0}).sort("created_at", -1).to_list(100)
    
    if search:
        search_lower = search.lower()
        templates = [t for t in templates if search_lower in t.get("name", "").lower() or search_lower in t.get("description", "").lower()]
    
    return templates

@_s.router.get("/templates/{template_id}")
async def get_template(template_id: str, request: Request):
    tmpl = await _s.db.agency_templates.find_one({"template_id": template_id}, {"_id": 0})
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")
    return tmpl

@_s.router.delete("/templates/{template_id}")
async def delete_template(template_id: str, request: Request):
    user = await require_paid_user(request)
    tmpl = await _s.db.agency_templates.find_one({"template_id": template_id}, {"_id": 0})
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")
    await _s.db.agency_templates.delete_one({"template_id": template_id})
    return {"deleted": True}


@_s.router.post("/templates/{template_id}/use")
async def use_template(template_id: str, request: Request):
    """Clone template into a new project"""
    user = await require_paid_user(request)
    body = await request.json()
    
    member = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not member:
        raise HTTPException(status_code=403, detail="Not an agency member")
    
    tmpl = await _s.db.agency_templates.find_one({"template_id": template_id}, {"_id": 0})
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
    await _s.db.projects.insert_one(project)
    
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
        await _s.db.briefs.insert_one(brief)
    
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
        await _s.db.storyboards.insert_one(sb)
    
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
        await _s.db.scripts.insert_one(scr)
    
    # Increment uses count
    await _s.db.agency_templates.update_one({"template_id": template_id}, {"$inc": {"uses_count": 1}})
    
    return {k: v for k, v in project.items() if k != "_id"}
