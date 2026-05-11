"""
Brief intake, attachments, AI parsing & summary.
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

# ============ BRIEF INTAKE + AI ============

@_s.router.post("/projects/{project_id}/brief")
async def submit_brief(project_id: str, req: BriefSubmitRequest, request: Request):
    user = await require_paid_user(request)
    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    parsed_data = {}
    ai_summary = ""
    
    if _s.EMERGENT_LLM_KEY:
        await _charge_or_block(user, 'brief_parse')
        try:
            chat = LlmChat(
                api_key=_s.EMERGENT_LLM_KEY,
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
    
    existing = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    if existing:
        await _s.db.briefs.update_one(
            {"project_id": project_id},
            {"$set": {
                "raw_text": req.raw_text,
                "parsed_data": parsed_data,
                "ai_summary": ai_summary,
                "updated_at": datetime.now(timezone.utc).isoformat()
            }}
        )
        updated = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0})
        return updated
    
    await _s.db.briefs.insert_one(brief)
    return {k: v for k, v in brief.items() if k != "_id"}

@_s.router.get("/projects/{project_id}/brief")
async def get_brief(project_id: str, request: Request):
    user = await get_current_user(request)
    brief = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    if not brief:
        return {"brief": None}
    return brief

@_s.router.put("/projects/{project_id}/brief/fields")
async def update_brief_fields(project_id: str, request: Request):
    user = await require_paid_user(request)
    body = await request.json()
    
    brief = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    if not brief:
        raise HTTPException(status_code=404, detail="Brief not found")
    
    parsed = brief.get("parsed_data", {})
    parsed.update(body)
    
    await _s.db.briefs.update_one(
        {"project_id": project_id},
        {"$set": {"parsed_data": parsed, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    
    updated = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    return updated

# ============ BRIEF ATTACHMENTS (Reference Videos + Brand Guidelines) ============

@_s.router.post("/projects/{project_id}/brief/reference-video")
async def upload_reference_video(project_id: str, request: Request, file: UploadFile = File(...), notes: str = Form("")):
    """Upload a reference video (max 3 per project)"""
    user = await require_paid_user(request)
    
    existing = await _s.db.brief_attachments.find(
        {"project_id": project_id, "type": "reference_video"}, {"_id": 0}
    ).to_list(10)
    if len(existing) >= 3:
        raise HTTPException(status_code=400, detail="Maximum 3 reference videos allowed")
    
    ext = file.filename.split(".")[-1].lower()
    if ext not in ["mp4", "mov", "webm", "avi"]:
        raise HTTPException(status_code=400, detail="Supported: mp4, mov, webm, avi")
    
    filename = f"refvid_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = _s.UPLOADS_DIR / filename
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
    await _s.db.brief_attachments.insert_one(attachment)
    return {k: v for k, v in attachment.items() if k != "_id"}

@_s.router.post("/projects/{project_id}/brief/brand-guidelines")
async def upload_brand_guidelines(project_id: str, request: Request, file: UploadFile = File(...)):
    """Upload brand guidelines file (max 1, replaces existing)"""
    user = await require_paid_user(request)
    
    ext = file.filename.split(".")[-1].lower()
    if ext not in ["pdf", "png", "jpg", "jpeg", "webp", "doc", "docx", "txt"]:
        raise HTTPException(status_code=400, detail="Supported: pdf, png, jpg, webp, doc, docx, txt")
    
    filename = f"brand_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = _s.UPLOADS_DIR / filename
    with open(filepath, "wb") as f:
        content = await file.read()
        f.write(content)
    
    # If text-readable, generate AI summary
    ai_summary = ""
    if ext in ["txt"] and _s.EMERGENT_LLM_KEY:
        await _charge_or_block(user, 'brief_brand_guidelines_parse')
        try:
            text_content = content.decode("utf-8", errors="ignore")[:3000]
            chat = LlmChat(
                api_key=_s.EMERGENT_LLM_KEY,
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
    await _s.db.brief_attachments.delete_many({"project_id": project_id, "type": "brand_guidelines"})
    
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
    await _s.db.brief_attachments.insert_one(attachment)
    return {k: v for k, v in attachment.items() if k != "_id"}

@_s.router.post("/projects/{project_id}/brief/brand-guidelines/summarize")
async def summarize_brand_guidelines(project_id: str, request: Request):
    """AI-summarize the uploaded brand guidelines"""
    user = await require_paid_user(request)
    
    bg = await _s.db.brief_attachments.find_one(
        {"project_id": project_id, "type": "brand_guidelines"}, {"_id": 0}
    )
    if not bg:
        raise HTTPException(status_code=404, detail="No brand guidelines uploaded")
    
    body = await request.json()
    manual_text = body.get("text", "")
    
    if not manual_text and not _s.EMERGENT_LLM_KEY:
        raise HTTPException(status_code=400, detail="Provide text or enable AI")
    
    await _charge_or_block(user, 'brief_brand_guidelines_summary')
    try:
        chat = LlmChat(
            api_key=_s.EMERGENT_LLM_KEY,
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
    
    await _s.db.brief_attachments.update_one(
        {"attachment_id": bg["attachment_id"]},
        {"$set": {"ai_summary": ai_summary}}
    )
    
    updated = await _s.db.brief_attachments.find_one({"attachment_id": bg["attachment_id"]}, {"_id": 0})
    return updated

@_s.router.get("/projects/{project_id}/brief/attachments")
async def list_brief_attachments(project_id: str, request: Request):
    user = await get_current_user(request)
    attachments = await _s.db.brief_attachments.find({"project_id": project_id}, {"_id": 0}).sort("created_at", 1).to_list(10)
    return attachments

@_s.router.delete("/projects/{project_id}/brief/attachments/{attachment_id}")
async def delete_brief_attachment(project_id: str, attachment_id: str, request: Request):
    user = await require_paid_user(request)
    att = await _s.db.brief_attachments.find_one({"attachment_id": attachment_id, "project_id": project_id}, {"_id": 0})
    if not att:
        raise HTTPException(status_code=404, detail="Attachment not found")
    if att.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete this")
    await _s.db.brief_attachments.delete_one({"attachment_id": attachment_id, "project_id": project_id})
    return {"deleted": True}
