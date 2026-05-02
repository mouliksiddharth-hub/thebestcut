"""
Script references, write, upload, enhance, generate, lock, delete.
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



# ============ SCRIPT ============

@_s.router.post("/projects/{project_id}/script/reference")
async def upload_script_reference(project_id: str, request: Request):
    """Upload a reference script file (doc/pdf/txt) for AI to use during generation."""
    user = await require_paid_user(request)
    form = await request.form()
    file = form.get("file")
    if not file:
        raise HTTPException(status_code=400, detail="No file provided")

    content = await file.read()
    ext = os.path.splitext(file.filename)[1].lower()
    filename = f"script_ref_{uuid.uuid4().hex[:8]}{ext}"
    filepath = os.path.join(_s.UPLOADS_DIR, filename)
    with open(filepath, "wb") as f:
        f.write(content)

    # Extract text from file
    extracted_text = ""
    if ext in [".txt", ".md"]:
        extracted_text = content.decode("utf-8", errors="ignore")
    elif ext == ".pdf":
        try:
            from PyPDF2 import PdfReader
            reader = PdfReader(filepath)
            pages = []
            for page in reader.pages:
                t = page.extract_text() or ""
                cleaned = t.replace(" \n", " ").replace("\n ", " ").replace("\n\n", "||PARA||").replace("\n", " ").replace("||PARA||", "\n\n")
                pages.append(cleaned.strip())
            extracted_text = "\n\n".join(pages)
        except Exception as e:
            logger.error(f"PDF extraction failed: {e}")
            extracted_text = "[PDF content - text extraction failed]"
    else:
        extracted_text = content.decode("utf-8", errors="ignore")

    ref = {
        "ref_id": f"sref_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "original_name": file.filename,
        "file_url": f"/api/uploads/{filename}",
        "extracted_text": extracted_text[:5000],
        "uploaded_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await _s.db.script_references.insert_one(ref)
    return {k: v for k, v in ref.items() if k != "_id"}

@_s.router.get("/projects/{project_id}/script/references")
async def list_script_references(project_id: str, request: Request):
    user = await get_current_user(request)
    refs = await _s.db.script_references.find({"project_id": project_id}, {"_id": 0}).to_list(20)
    return refs

@_s.router.delete("/projects/{project_id}/script/references/{ref_id}")
async def delete_script_reference(project_id: str, ref_id: str, request: Request):
    user = await require_paid_user(request)
    ref = await _s.db.script_references.find_one({"ref_id": ref_id, "project_id": project_id}, {"_id": 0})
    if not ref:
        raise HTTPException(status_code=404, detail="Reference not found")
    if ref.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete this")
    await _s.db.script_references.delete_one({"ref_id": ref_id, "project_id": project_id})
    return {"deleted": True}

@_s.router.post("/projects/{project_id}/script/upload")
async def upload_script_file(project_id: str, request: Request):
    """Upload a doc/pdf/txt file as a script version."""
    user = await require_paid_user(request)
    form = await request.form()
    file = form.get("file")
    if not file:
        raise HTTPException(status_code=400, detail="No file provided")

    content = await file.read()
    ext = os.path.splitext(file.filename)[1].lower()
    filename = f"script_upload_{uuid.uuid4().hex[:8]}{ext}"
    filepath = os.path.join(_s.UPLOADS_DIR, filename)
    with open(filepath, "wb") as f:
        f.write(content)

    # Extract text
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

    # AI-format extracted text into proper script structure
    lines = []
    if extracted.strip():
        await _charge_or_block(user, 'script_upload_parse')
        try:
            chat = LlmChat(
                api_key=_s.EMERGENT_LLM_KEY,
                session_id=f"script_parse_{uuid.uuid4().hex[:8]}",
                system_message="You parse raw text into structured video ad script format. Return ONLY a valid JSON array."
            ).with_model("openai", "gpt-4o-mini")

            prompt = f"""Parse this raw text into a structured video script. Extract scenes, speakers, dialogue, directions, and timing.

Raw text:
{extracted[:4000]}

Return ONLY a valid JSON array of objects, each with these fields:
- "scene": scene/line number (integer)
- "speaker": who is speaking (e.g. "NARRATOR", "GIRL", "CHARACTER", character name). Use "" if no speaker
- "dialogue": the spoken text or on-screen text
- "timing": duration in seconds if mentioned (e.g. "5" for 5 sec). Use "" if not specified
- "direction": stage/camera/visual directions (e.g. "Close-up shot", "smiling at camera"). Use "" if none

Example output:
[{{"scene":1,"speaker":"GIRL","dialogue":"Har dusre din...","timing":"6","direction":"Lounging on sofa, scrolling phone"}}]"""

            response = await chat.send_message(UserMessage(text=prompt))
            text = response.strip()
            if text.startswith("```"):
                text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
            parsed = json.loads(text)
            if isinstance(parsed, list):
                lines = parsed[:50]
        except Exception as e:
            logger.error(f"AI script parsing failed: {e}")

    # Fallback: simple line split if AI parsing failed
    if not lines:
        raw_lines = [l.strip() for l in extracted.split("\n") if l.strip()]
        for i, line in enumerate(raw_lines):
            lines.append({"scene": i + 1, "speaker": "", "dialogue": line, "direction": "", "timing": ""})

    existing = await _s.db.scripts.find({"project_id": project_id}).to_list(100)
    version = len(existing) + 1

    script = {
        "script_id": f"scr_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version,
        "source": "uploaded",
        "source_file": file.filename,
        "title": file.filename.rsplit(".", 1)[0],
        "duration": "",
        "raw_text": extracted[:10000],
        "lines": lines[:50],
        "notes": "",
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await _s.db.scripts.insert_one(script)
    return {k: v for k, v in script.items() if k != "_id"}

class WriteScriptRequest(BaseModel):
    text: str
    title: str = ""

@_s.router.post("/projects/{project_id}/script/write")
async def write_script(project_id: str, body: WriteScriptRequest, request: Request):
    """Create a script version from directly typed text."""
    user = await require_paid_user(request)

    # AI-format typed text into proper script structure
    lines = []
    if body.text.strip():
        await _charge_or_block(user, 'script_write')
        try:
            chat = LlmChat(
                api_key=_s.EMERGENT_LLM_KEY,
                session_id=f"script_write_{uuid.uuid4().hex[:8]}",
                system_message="You parse raw text into structured video ad script format. Return ONLY a valid JSON array."
            ).with_model("openai", "gpt-4o-mini")

            prompt = f"""Parse this raw text into a structured video script. Extract scenes, speakers, dialogue, directions, and timing.

Raw text:
{body.text[:4000]}

Return ONLY a valid JSON array of objects, each with these fields:
- "scene": scene/line number (integer)
- "speaker": who is speaking (e.g. "NARRATOR", "GIRL", "CHARACTER", character name). Use "" if no speaker
- "dialogue": the spoken text or on-screen text
- "timing": duration in seconds if mentioned (e.g. "5" for 5 sec). Use "" if not specified
- "direction": stage/camera/visual directions (e.g. "Close-up shot", "smiling at camera"). Use "" if none"""

            response = await chat.send_message(UserMessage(text=prompt))
            text = response.strip()
            if text.startswith("```"):
                text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
            parsed = json.loads(text)
            if isinstance(parsed, list):
                lines = parsed[:50]
        except Exception as e:
            logger.error(f"AI script write parsing failed: {e}")

    # Fallback
    if not lines:
        raw_lines = [l.strip() for l in body.text.split("\n") if l.strip()]
        for i, line in enumerate(raw_lines):
            lines.append({"scene": i + 1, "speaker": "", "dialogue": line, "direction": "", "timing": ""})

    existing = await _s.db.scripts.find({"project_id": project_id}).to_list(100)
    version = len(existing) + 1

    script = {
        "script_id": f"scr_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version,
        "source": "manual",
        "title": body.title or f"Draft v{version}",
        "duration": "",
        "raw_text": body.text[:10000],
        "lines": lines[:50],
        "notes": "",
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await _s.db.scripts.insert_one(script)
    return {k: v for k, v in script.items() if k != "_id"}

class EnhanceScriptRequest(BaseModel):
    script_id: str

@_s.router.post("/projects/{project_id}/script/enhance")
async def enhance_script(project_id: str, body: EnhanceScriptRequest, request: Request):
    """AI-enhance an existing script into proper format with speakers, timing, directions."""
    user = await require_paid_user(request)

    script = await _s.db.scripts.find_one({"script_id": body.script_id, "project_id": project_id}, {"_id": 0})
    if not script:
        raise HTTPException(status_code=404, detail="Script not found")

    brief = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    brief_context = brief.get("parsed_data", {}) if brief else {}

    raw_text = "\n".join(line.get("dialogue", "") for line in script.get("lines", []))

    await _charge_or_block(user, 'script_enhance')
    try:
        chat = LlmChat(
            api_key=_s.EMERGENT_LLM_KEY,
            session_id=f"script_enhance_{uuid.uuid4().hex[:8]}",
            system_message="You are a professional video ad scriptwriter. Enhance rough text into a polished, production-ready script with proper speakers, timing, and direction notes."
        ).with_model("openai", "gpt-4o-mini")

        prompt = f"""Enhance this rough script text into a polished, production-ready video ad script.

Brief context: {json.dumps(brief_context)}
Original text:
{raw_text}

Assign proper speakers (narrator, character names, text_overlay), add timing per line, add acting/delivery directions.
Return ONLY valid JSON:
{{
  "title": "enhanced title",
  "duration": "total seconds",
  "lines": [
    {{
      "scene": 1,
      "speaker": "narrator/character/text_overlay",
      "dialogue": "polished dialogue",
      "direction": "delivery/acting notes",
      "timing": "seconds"
    }}
  ],
  "notes": "production notes"
}}"""

        response = await chat.send_message(UserMessage(text=prompt))
        text = response.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        enhanced = json.loads(text)
    except Exception as e:
        logger.error(f"AI script enhance failed: {e}")
        return {"error": "Enhancement failed, please try again"}

    existing = await _s.db.scripts.find({"project_id": project_id}).to_list(100)
    version = len(existing) + 1

    new_script = {
        "script_id": f"scr_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version,
        "source": "ai_enhanced",
        "title": enhanced.get("title", f"Enhanced v{version}"),
        "duration": enhanced.get("duration", ""),
        "lines": enhanced.get("lines", []),
        "notes": enhanced.get("notes", ""),
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await _s.db.scripts.insert_one(new_script)
    return {k: v for k, v in new_script.items() if k != "_id"}

@_s.router.post("/projects/{project_id}/script/generate")
async def generate_script(project_id: str, request: Request):
    """AI-generate script from brief context and optional reference scripts."""
    user = await require_paid_user(request)

    storyboards = await _s.db.storyboards.find({"project_id": project_id}, {"_id": 0}).sort("version", -1).to_list(1)
    brief = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    references = await _s.db.script_references.find({"project_id": project_id}, {"_id": 0, "extracted_text": 1, "original_name": 1}).to_list(10)

    sb_context = storyboards[0] if storyboards else {}
    brief_context = brief.get("parsed_data", {}) if brief else {}

    ref_context = ""
    if references:
        ref_texts = []
        for ref in references:
            name = ref.get('original_name', 'unnamed')
            text = ref.get('extracted_text', '')[:1500]
            ref_texts.append(f"Reference script ({name}):\n{text}")
        ref_context = "\n\n".join(ref_texts)

    ref_section = f"\nREFERENCE SCRIPTS (use these as style/tone/structure guidance):\n{ref_context}" if ref_context else ""
    sb_section = f"Storyboard scenes: {json.dumps(sb_context.get('scenes', []))}" if sb_context.get('scenes') else "No storyboard yet."

    await _charge_or_block(user, 'script_generate')
    try:
        chat = LlmChat(
            api_key=_s.EMERGENT_LLM_KEY,
            session_id=f"script_gen_{uuid.uuid4().hex[:8]}",
            system_message="You are a script writer for video ads. Write natural, engaging scripts based on briefs and reference material."
        ).with_model("openai", "gpt-4o-mini")

        prompt = f"""Write a video ad script based on this brief and context.

Brief: {json.dumps(brief_context)}
{sb_section}
{ref_section}

Return ONLY valid JSON:
{{
  "title": "script title",
  "duration": "total seconds",
  "lines": [
    {{
      "scene": 1,
      "speaker": "narrator/character/text_overlay",
      "dialogue": "what is said",
      "direction": "acting/delivery notes",
      "timing": "seconds"
    }}
  ],
  "notes": "general production notes"
}}"""

        response = await chat.send_message(UserMessage(text=prompt))
        text = response.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        script_data = json.loads(text)
    except Exception as e:
        logger.error(f"AI script generation failed: {e}")
        script_data = {
            "title": "Generated Script",
            "duration": "15",
            "lines": [{"scene": 1, "speaker": "narrator", "dialogue": "Script generation failed — edit manually", "direction": "", "timing": "15"}],
            "notes": ""
        }

    existing = await _s.db.scripts.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    version = len(existing) + 1

    script = {
        "script_id": f"scr_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version,
        "source": "ai_generated",
        "title": script_data.get("title", ""),
        "duration": script_data.get("duration", ""),
        "lines": script_data.get("lines", []),
        "notes": script_data.get("notes", ""),
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await _s.db.scripts.insert_one(script)
    return {k: v for k, v in script.items() if k != "_id"}

@_s.router.get("/projects/{project_id}/scripts")
async def list_scripts(project_id: str, request: Request):
    user = await get_current_user(request)
    scripts = await _s.db.scripts.find({"project_id": project_id}, {"_id": 0}).sort("version", -1).to_list(50)
    return scripts

@_s.router.put("/projects/{project_id}/scripts/{script_id}")
async def update_script(project_id: str, script_id: str, request: Request):
    user = await require_paid_user(request)
    body = await request.json()
    
    update_data = {}
    if "lines" in body:
        update_data["lines"] = body["lines"]
    if "notes" in body:
        update_data["notes"] = body["notes"]
    if "title" in body:
        update_data["title"] = body["title"]
    update_data["updated_at"] = datetime.now(timezone.utc).isoformat()
    
    await _s.db.scripts.update_one({"script_id": script_id}, {"$set": update_data})
    updated = await _s.db.scripts.find_one({"script_id": script_id}, {"_id": 0})
    return updated

@_s.router.put("/projects/{project_id}/scripts/{script_id}/lock")
async def lock_script(project_id: str, script_id: str, request: Request):
    """Lock one script as the final version."""
    user = await require_paid_user(request)
    await _s.db.scripts.update_many({"project_id": project_id}, {"$set": {"locked": False}})
    await _s.db.scripts.update_one(
        {"script_id": script_id, "project_id": project_id},
        {"$set": {"locked": True, "status": "approved"}}
    )
    scripts = await _s.db.scripts.find({"project_id": project_id}, {"_id": 0}).sort("version", -1).to_list(50)
    return scripts

@_s.router.delete("/projects/{project_id}/scripts/{script_id}")
async def delete_script(project_id: str, script_id: str, request: Request):
    """Delete a script version. Only the creator can delete, locked versions cannot be deleted."""
    user = await require_paid_user(request)
    script = await _s.db.scripts.find_one({"script_id": script_id, "project_id": project_id}, {"_id": 0})
    if not script:
        raise HTTPException(status_code=404, detail="Script not found")
    if script.get("created_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the creator can delete this")
    if script.get("locked"):
        raise HTTPException(status_code=400, detail="Cannot delete a locked script")
    await _s.db.scripts.delete_one({"script_id": script_id, "project_id": project_id})
    return {"deleted": True}
