"""
Vendor assignments to stages + vendor performance.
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

# ============ VENDOR ASSIGNMENT ============

@_s.router.put("/projects/{project_id}/stages/{stage}/assign")
async def assign_vendor_to_stage(project_id: str, stage: str, request: Request):
    """Assign a vendor to a specific pipeline stage"""
    user = await require_paid_user(request)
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
    await _s.db.stage_assignments.update_one(
        {"project_id": project_id, "stage": stage},
        {"$set": assignment},
        upsert=True
    )
    return assignment

@_s.router.get("/projects/{project_id}/assignments")
async def list_assignments(project_id: str, request: Request):
    user = await get_current_user(request)
    assignments = await _s.db.stage_assignments.find({"project_id": project_id}, {"_id": 0}).to_list(20)
    return assignments

@_s.router.get("/vendors/{vendor_email}/performance")
async def vendor_performance(vendor_email: str, request: Request):
    user = await get_current_user(request)
    
    assignments = await _s.db.stage_assignments.find({"vendor_email": vendor_email}, {"_id": 0}).to_list(100)
    completed = [a for a in assignments if a.get("completed_at")]
    
    return {
        "vendor_email": vendor_email,
        "total_assignments": len(assignments),
        "completed": len(completed),
        "in_progress": len(assignments) - len(completed),
        "assignments": assignments
    }
