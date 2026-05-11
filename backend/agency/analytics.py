"""
Agency revenue analytics.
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

# ============ REVENUE & ANALYTICS ============

@_s.router.get("/analytics/revenue")
async def get_revenue_analytics(request: Request):
    """Get agency revenue analytics from template sales and project activity."""
    user = await get_current_user(request)

    # Get user's agency
    membership = await _s.db.agency_members.find_one({"user_id": user["user_id"]}, {"_id": 0})
    agency_id = membership["agency_id"] if membership else None

    if not agency_id:
        agency = await _s.db.agencies.find_one({"created_by": user["user_id"]}, {"_id": 0})
        agency_id = agency["agency_id"] if agency else None

    if not agency_id:
        return {"revenue": [], "total": 0, "templates": [], "projects_count": 0}

    # Get all templates by this agency
    templates = await _s.db.agency_templates.find(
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
    projects = await _s.db.projects.find({"agency_id": agency_id}, {"_id": 0, "project_id": 1, "current_stage": 1, "created_at": 1}).to_list(500)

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
