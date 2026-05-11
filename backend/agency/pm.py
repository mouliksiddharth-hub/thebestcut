"""
AI feedback summary, PM chat, approval reminders.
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

# ============ AI FEEDBACK SUMMARY ============

@_s.router.post("/projects/{project_id}/feedback-summary")
async def generate_feedback_summary(project_id: str, request: Request):
    """AI-summarize all comments/feedback for a project"""
    user = await require_paid_user(request)
    
    comments = await _s.db.comments.find({"project_id": project_id}, {"_id": 0}).to_list(500)
    
    if not comments:
        return {"summary": "No feedback to summarize yet.", "key_themes": [], "action_items": []}
    
    comments_text = "\n".join([f"[{c.get('stage', '')}] {c.get('author_name', '')}: {c.get('text', '')}" for c in comments])
    
    await _charge_or_block(user, 'feedback_summary')
    try:
        chat = LlmChat(
            api_key=_s.EMERGENT_LLM_KEY,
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

@_s.router.post("/projects/{project_id}/pm/chat")
async def pm_chat(project_id: str, body: PMChatRequest, request: Request):
    """AI Project Manager chat - context-aware assistant for the project."""
    user = await require_paid_user(request)

    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Gather project context
    brief = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0, "ai_summary": 1, "parsed_fields": 1})
    chars = await _s.db.characters.find({"project_id": project_id}, {"_id": 0, "character_id": 1, "status": 1, "locked": 1, "version": 1}).to_list(50)
    sbs = await _s.db.storyboards.find({"project_id": project_id}, {"_id": 0, "storyboard_id": 1, "version": 1, "locked": 1, "source": 1}).to_list(50)
    scripts = await _s.db.scripts.find({"project_id": project_id}, {"_id": 0, "script_id": 1, "version": 1, "locked": 1}).to_list(50)
    pfiles = await _s.db.production_files.find({"project_id": project_id}, {"_id": 0, "file_type": 1}).to_list(50)
    comments = await _s.db.comments.find({"project_id": project_id}, {"_id": 0, "stage": 1, "text": 1, "author_name": 1}).sort("created_at", -1).to_list(20)
    members = await _s.db.agency_members.find({"agency_id": project.get("agency_id")}, {"_id": 0, "name": 1, "email": 1, "role": 1}).to_list(50)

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
            api_key=_s.EMERGENT_LLM_KEY,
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

@_s.router.get("/projects/{project_id}/reminders")
async def get_approval_reminders(project_id: str, request: Request):
    """Get stages that are overdue for approval."""
    user = await get_current_user(request)

    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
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
            brief = await _s.db.briefs.find_one({"project_id": project_id})
            has_content = brief is not None
            has_locked = has_content  # Brief doesn't need locking
        elif stage_name == "character":
            chars = await _s.db.characters.find({"project_id": project_id}).to_list(100)
            has_content = len(chars) > 0
            has_locked = any(c.get("locked") for c in chars)
        elif stage_name == "storyboard":
            sbs = await _s.db.storyboards.find({"project_id": project_id}).to_list(100)
            has_content = len(sbs) > 0
            has_locked = any(s.get("locked") for s in sbs)
        elif stage_name == "script":
            scripts = await _s.db.scripts.find({"project_id": project_id}).to_list(100)
            has_content = len(scripts) > 0
            has_locked = any(s.get("locked") for s in scripts)
        elif stage_name == "production":
            pfiles = await _s.db.production_files.find({"project_id": project_id}).to_list(100)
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
            oldest = await _s.db[col_name].find({"project_id": project_id}, {"_id": 0, "created_at": 1}).sort("created_at", 1).limit(1).to_list(1)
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
