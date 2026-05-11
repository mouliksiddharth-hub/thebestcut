"""
Characters + character guide endpoints.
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

# ============ CHARACTERS ============

@_s.router.post("/projects/{project_id}/characters")
async def add_character(project_id: str, request: Request):
    user = await require_paid_user(request)
    body = await request.json()
    
    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    existing = await _s.db.characters.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    version_num = len(existing) + 1
    
    character = {
        "character_id": f"char_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version_num,
        "image_url": body.get("image_url", ""),
        "notes": body.get("notes", ""),
        "status": "pending",
        "tags": [],
        "locked": False,
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await _s.db.characters.insert_one(character)
    return {k: v for k, v in character.items() if k != "_id"}

@_s.router.get("/projects/{project_id}/characters")
async def list_characters(project_id: str, request: Request):
    user = await get_current_user(request)
    chars = await _s.db.characters.find({"project_id": project_id}, {"_id": 0}).sort("version", 1).to_list(100)
    return chars

@_s.router.put("/projects/{project_id}/characters/{character_id}/lock")
async def lock_character(project_id: str, character_id: str, request: Request):
    """Lock one character as the final approved version. Unlocks all others."""
    user = await require_paid_user(request)
    
    # Unlock all characters for this project
    await _s.db.characters.update_many(
        {"project_id": project_id},
        {"$set": {"locked": False}}
    )
    # Lock the selected one and set it to approved
    await _s.db.characters.update_one(
        {"character_id": character_id, "project_id": project_id},
        {"$set": {"locked": True, "status": "approved"}}
    )
    
    chars = await _s.db.characters.find({"project_id": project_id}, {"_id": 0}).sort("version", 1).to_list(100)
    return chars

@_s.router.put("/projects/{project_id}/characters/{character_id}/status")
async def update_character_status(project_id: str, character_id: str, req: CharacterStatusRequest, request: Request):
    user = await require_paid_user(request)
    
    update_data = {"status": req.status}
    if req.tags:
        update_data["tags"] = req.tags
    
    await _s.db.characters.update_one(
        {"character_id": character_id, "project_id": project_id},
        {"$set": update_data}
    )
    
    char = await _s.db.characters.find_one({"character_id": character_id}, {"_id": 0})
    return char

@_s.router.post("/projects/{project_id}/characters/{character_id}/ai-suggest")
async def ai_suggest_character(project_id: str, character_id: str, request: Request):
    user = await require_paid_user(request)
    
    char = await _s.db.characters.find_one({"character_id": character_id}, {"_id": 0})
    if not char:
        raise HTTPException(status_code=404, detail="Character not found")
    
    brief = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    brief_context = brief.get("parsed_data", {}) if brief else {}
    
    body = await request.json()
    feedback = body.get("feedback", "")
    
    await _charge_or_block(user, 'character_ai_suggest')
    try:
        chat = LlmChat(
            api_key=_s.EMERGENT_LLM_KEY,
            session_id=f"char_suggest_{uuid.uuid4().hex[:8]}",
            system_message="You are a creative director reviewing character designs for video ads. Provide specific, actionable feedback."
        ).with_model("openai", "gpt-4o-mini")
        prompt = f"""You are a creative director reviewing a character design for a video ad.

Brief context: {json.dumps(brief_context)}
Character version: v{char.get('version', 1)}
Current tags: {char.get('tags', [])}
Feedback: {feedback}

Suggest 3-5 specific, actionable improvements. Return ONLY valid JSON:
{{
  "suggestions": [
    "specific improvement 1",
    "specific improvement 2",
    "specific improvement 3"
  ],
  "overall_note": "brief overall assessment"
}}"""
        
        response = await chat.send_message(UserMessage(text=prompt))
        
        text = response.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        
        return json.loads(text)
    except Exception as e:
        logger.error(f"AI character suggestion failed: {e}")
        return {"suggestions": ["AI suggestions temporarily unavailable"], "overall_note": ""}

@_s.router.delete("/projects/{project_id}/characters/{character_id}")
async def delete_character(project_id: str, character_id: str, request: Request):
    """Delete a character version. Only the uploader can delete."""
    user = await require_paid_user(request)
    char = await _s.db.characters.find_one({"character_id": character_id, "project_id": project_id}, {"_id": 0})
    if not char:
        raise HTTPException(status_code=404, detail="Character not found")
    if char.get("created_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete this")
    if char.get("locked"):
        raise HTTPException(status_code=400, detail="Cannot delete a locked character")
    await _s.db.characters.delete_one({"character_id": character_id, "project_id": project_id})
    return {"deleted": True}

@_s.router.put("/projects/{project_id}/characters/{character_id}/undo-changes")
async def undo_character_changes(project_id: str, character_id: str, request: Request):
    """Undo a change request: revert status to pending, clear tags, delete associated feedback comment."""
    user = await require_paid_user(request)
    char = await _s.db.characters.find_one({"character_id": character_id, "project_id": project_id}, {"_id": 0})
    if not char:
        raise HTTPException(status_code=404, detail="Character not found")
    if char.get("status") != "changes_requested":
        raise HTTPException(status_code=400, detail="No change request to undo")

    await _s.db.characters.update_one(
        {"character_id": character_id, "project_id": project_id},
        {"$set": {"status": "pending", "tags": []}}
    )

    # Delete the most recent feedback comment targeting this character by this user
    latest_comment = await _s.db.comments.find_one(
        {"project_id": project_id, "stage": "character", "target_id": character_id, "author_id": user["user_id"]},
        {"_id": 0},
        sort=[("created_at", -1)]
    )
    deleted_comment = None
    if latest_comment:
        await _s.db.comments.delete_one({"comment_id": latest_comment["comment_id"]})
        deleted_comment = latest_comment.get("comment_id")

    updated = await _s.db.characters.find_one({"character_id": character_id}, {"_id": 0})
    return {"character": updated, "deleted_comment": deleted_comment}

# ============ CHARACTER GUIDE (Text Description) ============

@_s.router.get("/projects/{project_id}/character/guide")
async def get_character_guide(project_id: str, request: Request):
    """Get the character guide text for a project."""
    user = await get_current_user(request)
    guide = await _s.db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    return guide or {"project_id": project_id, "content": "", "source": None}

class WriteGuideRequest(BaseModel):
    content: str

@_s.router.post("/projects/{project_id}/character/guide/write")
async def write_character_guide(project_id: str, body: WriteGuideRequest, request: Request):
    """Write or update the character guide. AI-formats to industry standard."""
    user = await require_paid_user(request)

    # AI-format into proper character breakdown
    formatted = body.content
    if body.content.strip():
        await _charge_or_block(user, 'character_guide_write')
        try:
            chat = LlmChat(
                api_key=_s.EMERGENT_LLM_KEY,
                session_id=f"char_guide_{uuid.uuid4().hex[:8]}",
                system_message="You format character descriptions into professional ad/film industry character breakdowns. Return ONLY the formatted text, no JSON."
            ).with_model("openai", "gpt-4o-mini")

            prompt = f"""Format this character description into a professional ad/film industry character breakdown.

Use this structure for EACH character:
CHARACTER NAME
Role: [their role in the ad]
Age/Demo: [age range, demographic]
Appearance: [physical description — build, hair, skin, clothing, styling]
Personality: [traits, energy, vibe]
Delivery: [how they speak — tone, pace, accent, mannerisms]
Wardrobe: [specific clothing/styling notes]
Key Actions: [what they do in the ad]

If there are multiple characters, separate each with a line break.
Keep it concise but detailed enough for casting and wardrobe departments.

Raw text:
{body.content[:4000]}"""

            response = await chat.send_message(UserMessage(text=prompt))
            formatted = response.strip()
        except Exception as e:
            logger.error(f"AI character guide formatting failed: {e}")

    guide = await _s.db.character_guides.find_one({"project_id": project_id})
    if guide:
        await _s.db.character_guides.update_one(
            {"project_id": project_id},
            {"$set": {"content": formatted, "raw_text": body.content, "source": "manual", "updated_by": user["user_id"], "updated_at": datetime.now(timezone.utc).isoformat()}}
        )
    else:
        await _s.db.character_guides.insert_one({
            "project_id": project_id,
            "content": formatted,
            "raw_text": body.content,
            "source": "manual",
            "created_by": user["user_id"],
            "updated_by": user["user_id"],
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat()
        })
    result = await _s.db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    return result

@_s.router.post("/projects/{project_id}/character/guide/upload")
async def upload_character_guide(project_id: str, request: Request):
    """Upload a doc/pdf/txt as the character guide. AI-formats to industry standard."""
    user = await require_paid_user(request)
    form = await request.form()
    file = form.get("file")
    if not file:
        raise HTTPException(status_code=400, detail="No file provided")

    content = await file.read()
    ext = os.path.splitext(file.filename)[1].lower()
    filename = f"char_guide_{uuid.uuid4().hex[:8]}{ext}"
    filepath = os.path.join(_s.UPLOADS_DIR, filename)
    with open(filepath, "wb") as f:
        f.write(content)

    extracted = ""
    if ext in [".txt", ".md"]:
        extracted = content.decode("utf-8", errors="ignore")
    elif ext == ".pdf":
        try:
            from PyPDF2 import PdfReader
            reader = PdfReader(filepath)
            pages = []
            for page in reader.pages:
                t = page.extract_text() or ""
                cleaned = t.replace(" \n", " ").replace("\n ", " ").replace("\n\n", "||PARA||").replace("\n", " ").replace("||PARA||", "\n\n")
                pages.append(cleaned.strip())
            extracted = "\n\n".join(pages)
        except Exception as e:
            logger.error(f"PDF extraction failed: {e}")
            extracted = ""
    else:
        extracted = content.decode("utf-8", errors="ignore")

    # AI-format
    formatted = extracted
    if extracted.strip():
        await _charge_or_block(user, 'character_guide_upload_parse')
        try:
            chat = LlmChat(
                api_key=_s.EMERGENT_LLM_KEY,
                session_id=f"char_guide_upload_{uuid.uuid4().hex[:8]}",
                system_message="You format character descriptions into professional ad/film industry character breakdowns. Return ONLY the formatted text, no JSON."
            ).with_model("openai", "gpt-4o-mini")

            prompt = f"""Format this character description into a professional ad/film industry character breakdown.

Use this structure for EACH character:
CHARACTER NAME
Role: [their role in the ad]
Age/Demo: [age range, demographic]
Appearance: [physical description — build, hair, skin, clothing, styling]
Personality: [traits, energy, vibe]
Delivery: [how they speak — tone, pace, accent, mannerisms]
Wardrobe: [specific clothing/styling notes]
Key Actions: [what they do in the ad]

If there are multiple characters, separate each with a line break.
Keep it concise but detailed enough for casting and wardrobe departments.

Raw text:
{extracted[:4000]}"""

            response = await chat.send_message(UserMessage(text=prompt))
            formatted = response.strip()
        except Exception as e:
            logger.error(f"AI character guide upload formatting failed: {e}")

    guide = await _s.db.character_guides.find_one({"project_id": project_id})
    if guide:
        await _s.db.character_guides.update_one(
            {"project_id": project_id},
            {"$set": {"content": formatted, "raw_text": extracted, "source": "uploaded", "source_file": file.filename, "updated_by": user["user_id"], "updated_at": datetime.now(timezone.utc).isoformat()}}
        )
    else:
        await _s.db.character_guides.insert_one({
            "project_id": project_id,
            "content": formatted,
            "raw_text": extracted,
            "source": "uploaded",
            "source_file": file.filename,
            "created_by": user["user_id"],
            "updated_by": user["user_id"],
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat()
        })
    result = await _s.db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    return result

@_s.router.post("/projects/{project_id}/character/guide/enhance")
async def enhance_character_guide(project_id: str, request: Request):
    """AI-enhance the existing character guide into a richer, more detailed breakdown."""
    user = await require_paid_user(request)

    guide = await _s.db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    if not guide or not guide.get("content", "").strip():
        raise HTTPException(status_code=400, detail="No character guide to enhance")

    brief = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    brief_context = brief.get("parsed_data", {}) if brief else {}

    await _charge_or_block(user, 'character_guide_enhance')
    try:
        chat = LlmChat(
            api_key=_s.EMERGENT_LLM_KEY,
            session_id=f"char_enhance_{uuid.uuid4().hex[:8]}",
            system_message="You enhance character breakdowns for ad/film production. Return ONLY the enhanced formatted text."
        ).with_model("openai", "gpt-4o-mini")

        prompt = f"""Enhance this character breakdown with richer detail for casting, wardrobe, and direction teams.

Brief context: {json.dumps(brief_context)}

Current character guide:
{guide['content'][:4000]}

Make it more detailed and production-ready. For each character include:
CHARACTER NAME (IN CAPS)
Role: [expanded role description]
Age/Demo: [specific age range, demographic details]
Appearance: [detailed physical — build, height, hair color/style, skin tone, distinguishing features]
Personality: [deeper personality traits, energy level, emotional range]
Delivery: [specific tone, pace, accent notes, mannerisms, expressions]
Wardrobe: [detailed clothing, colors, styling, accessories]
Key Actions: [specific actions, gestures, movements in the ad]
Casting Notes: [what to look for in auditions]

Return ONLY the enhanced text."""

        response = await chat.send_message(UserMessage(text=prompt))
        formatted = response.strip()
    except Exception as e:
        logger.error(f"AI character guide enhance failed: {e}")
        raise HTTPException(status_code=500, detail="Enhancement failed")

    await _s.db.character_guides.update_one(
        {"project_id": project_id},
        {"$set": {"content": formatted, "source": "ai_enhanced", "updated_by": user["user_id"], "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    result = await _s.db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    return result

@_s.router.put("/projects/{project_id}/character/guide/edit")
async def edit_character_guide(project_id: str, request: Request):
    """Directly edit the character guide content."""
    user = await require_paid_user(request)
    body = await request.json()
    content = body.get("content", "")
    guide = await _s.db.character_guides.find_one({"project_id": project_id})
    if guide:
        await _s.db.character_guides.update_one(
            {"project_id": project_id},
            {"$set": {"content": content, "updated_by": user["user_id"], "updated_at": datetime.now(timezone.utc).isoformat()}}
        )
    else:
        await _s.db.character_guides.insert_one({
            "project_id": project_id,
            "content": content,
            "raw_text": content,
            "source": "manual",
            "created_by": user["user_id"],
            "updated_by": user["user_id"],
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat()
        })
    result = await _s.db.character_guides.find_one({"project_id": project_id}, {"_id": 0})
    return result
