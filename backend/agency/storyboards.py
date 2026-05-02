"""
Storyboard references, generation, uploads, scenes, assets.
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

# ============ STORYBOARD ============

@_s.router.post("/projects/{project_id}/storyboard/upload-scene")
async def upload_scene_image(project_id: str, request: Request, file: UploadFile = File(...), scene_number: int = Form(1), description: str = Form("")):
    """Upload an individual scene image or document for reference storyboard"""
    user = await require_paid_user(request)
    
    ext = file.filename.split(".")[-1].lower()
    is_image = ext in ["jpg", "jpeg", "png", "webp"]
    is_doc = ext in ["pdf", "doc", "docx", "txt", "md", "pptx", "ppt"]

    if not is_image and not is_doc:
        raise HTTPException(status_code=400, detail="Supported: jpg, png, webp, pdf, txt, doc, pptx")
    
    filename = f"scene_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = _s.UPLOADS_DIR / filename
    content = await file.read()
    with open(filepath, "wb") as f:
        f.write(content)

    extracted_text = ""
    page_images = []

    if is_doc:
        if ext in ["txt", "md"]:
            extracted_text = content.decode("utf-8", errors="ignore")
        elif ext == "pdf":
            try:
                import fitz
                doc = fitz.open(str(filepath))
                pages_text = []
                for i, page in enumerate(doc):
                    mat = fitz.Matrix(2.0, 2.0)
                    pix = page.get_pixmap(matrix=mat)
                    img_filename = f"scene_{uuid.uuid4().hex[:8]}_p{i+1}.png"
                    img_path = _s.UPLOADS_DIR / img_filename
                    pix.save(str(img_path))
                    page_images.append(f"/api/uploads/{img_filename}")
                    t = page.get_text() or ""
                    cleaned = t.replace(" \n", " ").replace("\n ", " ").replace("\n\n", "||PARA||").replace("\n", " ").replace("||PARA||", "\n\n")
                    pages_text.append(cleaned.strip())
                doc.close()
                extracted_text = "\n\n".join(pages_text)
            except Exception as e:
                logger.error(f"PDF page rendering failed: {e}")
                extracted_text = "[PDF content — rendering failed]"
        elif ext in ["pptx", "ppt"]:
            try:
                import subprocess as sp
                result = sp.run(
                    ["libreoffice", "--headless", "--convert-to", "pdf", "--outdir", str(_s.UPLOADS_DIR), str(filepath)],
                    capture_output=True, text=True, timeout=30
                )
                pdf_path = _s.UPLOADS_DIR / f"{filename.rsplit('.', 1)[0]}.pdf"
                if pdf_path.exists():
                    import fitz
                    doc = fitz.open(str(pdf_path))
                    slides_text = []
                    for i, page in enumerate(doc):
                        mat = fitz.Matrix(2.0, 2.0)
                        pix = page.get_pixmap(matrix=mat)
                        img_filename = f"scene_{uuid.uuid4().hex[:8]}_s{i+1}.png"
                        img_path = _s.UPLOADS_DIR / img_filename
                        pix.save(str(img_path))
                        page_images.append(f"/api/uploads/{img_filename}")
                        t = page.get_text() or ""
                        slides_text.append(f"Slide {i+1}:\n{t.strip()}")
                    doc.close()
                    extracted_text = "\n\n".join(slides_text)
                else:
                    logger.error(f"LibreOffice conversion failed: {result.stderr}")
                    extracted_text = "[PowerPoint — conversion failed]"
            except Exception as e:
                logger.error(f"PPTX rendering failed: {e}")
                extracted_text = "[PowerPoint content — rendering failed]"
        else:
            extracted_text = content.decode("utf-8", errors="ignore")

    scene_ref = {
        "ref_id": f"sref_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "scene_number": scene_number,
        "image_url": f"/api/uploads/{filename}" if is_image else "",
        "file_url": f"/api/uploads/{filename}" if is_doc else "",
        "file_type": "image" if is_image else "document",
        "original_name": file.filename,
        "extracted_text": extracted_text[:10000] if is_doc else "",
        "page_images": page_images,
        "description": description,
        "uploaded_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await _s.db.storyboard_references.insert_one(scene_ref)
    return {k: v for k, v in scene_ref.items() if k != "_id"}

@_s.router.get("/projects/{project_id}/storyboard/references")
async def list_storyboard_references(project_id: str, request: Request):
    user = await get_current_user(request)
    refs = await _s.db.storyboard_references.find({"project_id": project_id}, {"_id": 0}).sort("scene_number", 1).to_list(50)
    return refs

@_s.router.delete("/projects/{project_id}/storyboard/references/{ref_id}")
async def delete_storyboard_reference(project_id: str, ref_id: str, request: Request):
    user = await require_paid_user(request)
    ref = await _s.db.storyboard_references.find_one({"ref_id": ref_id, "project_id": project_id}, {"_id": 0})
    if not ref:
        raise HTTPException(status_code=404, detail="Reference not found")
    if ref.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete this")
    await _s.db.storyboard_references.delete_one({"ref_id": ref_id, "project_id": project_id})
    return {"deleted": True}

@_s.router.post("/projects/{project_id}/storyboard/generate")
async def generate_storyboard(project_id: str, request: Request):
    """AI-generate storyboard from approved brief + character"""
    user = await require_paid_user(request)
    project = await _s.db.projects.find_one({"project_id": project_id}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    brief = await _s.db.briefs.find_one({"project_id": project_id}, {"_id": 0})
    characters = await _s.db.characters.find({"project_id": project_id, "locked": True}, {"_id": 0}).to_list(1)
    if not characters:
        characters = await _s.db.characters.find({"project_id": project_id, "status": "approved"}, {"_id": 0}).to_list(10)
    
    # Check for reference storyboard
    references = await _s.db.storyboard_references.find({"project_id": project_id}, {"_id": 0}).sort("scene_number", 1).to_list(50)
    
    brief_context = brief.get("parsed_data", {}) if brief else {}
    char_context = [{"version": c.get("version"), "notes": c.get("notes"), "tags": c.get("tags")} for c in characters]
    ref_context = [{"scene": r.get("scene_number"), "description": r.get("description", "")} for r in references] if references else []
    
    await _charge_or_block(user, 'storyboard_generate')
    try:
        chat = LlmChat(
            api_key=_s.EMERGENT_LLM_KEY,
            session_id=f"storyboard_gen_{uuid.uuid4().hex[:8]}",
            system_message="You are a creative director generating storyboards for video ads. Create scene-by-scene breakdowns with visual descriptions, dialogue, emotions, and timing."
        ).with_model("openai", "gpt-4o-mini")
        
        if ref_context:
            prompt = f"""Adapt the following reference storyboard for a new video ad. Keep the same structure and flow but apply the new character, environment, and brief requirements.

Reference storyboard scenes: {json.dumps(ref_context)}

New brief: {json.dumps(brief_context)}
New character: {json.dumps(char_context)}

Modify the reference storyboard to fit the new brief and character. Update visuals, dialogue, and emotions accordingly while preserving the reference structure.

Return ONLY valid JSON (no markdown):
{{
  "title": "storyboard title",
  "total_duration": "estimated total seconds",
  "scenes": [
    {{
      "scene_number": 1,
      "visual": "detailed visual description adapted from reference",
      "dialogue": "what is said or text overlay",
      "emotion": "emotional tone",
      "duration": "seconds",
      "camera": "camera angle/movement"
    }}
  ]
}}"""
        else:
            prompt = f"""Generate a storyboard for a 15-30 second vertical video ad (9:16).

Brief: {json.dumps(brief_context)}
Approved characters: {json.dumps(char_context)}

Return ONLY valid JSON (no markdown):
{{
  "title": "storyboard title",
  "total_duration": "estimated total seconds",
  "scenes": [
    {{
      "scene_number": 1,
      "visual": "detailed visual description of the scene",
      "dialogue": "what is said or text overlay",
      "emotion": "emotional tone of the scene",
      "duration": "seconds for this scene",
      "camera": "camera angle/movement notes"
    }}
  ]
}}
Generate 4-6 scenes."""
        
        response = await chat.send_message(UserMessage(text=prompt))
        text = response.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        scenes_data = json.loads(text)
    except Exception as e:
        logger.error(f"AI storyboard generation failed: {e}")
        scenes_data = {
            "title": "Generated Storyboard",
            "total_duration": "15",
            "scenes": [
                {"scene_number": 1, "visual": "Opening shot", "dialogue": "", "emotion": "Intriguing", "duration": "3", "camera": "Close-up"},
                {"scene_number": 2, "visual": "Main action", "dialogue": "", "emotion": "Engaging", "duration": "5", "camera": "Medium"},
                {"scene_number": 3, "visual": "Product reveal", "dialogue": "", "emotion": "Excited", "duration": "4", "camera": "Wide"},
                {"scene_number": 4, "visual": "Call to action", "dialogue": "", "emotion": "Urgent", "duration": "3", "camera": "Close-up"}
            ]
        }
    
    storyboard = {
        "storyboard_id": f"sb_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": 1,
        "source": "ai_generated",
        "title": scenes_data.get("title", ""),
        "total_duration": scenes_data.get("total_duration", ""),
        "scenes": scenes_data.get("scenes", []),
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    existing = await _s.db.storyboards.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    if existing:
        storyboard["version"] = len(existing) + 1
    
    await _s.db.storyboards.insert_one(storyboard)
    return {k: v for k, v in storyboard.items() if k != "_id"}

@_s.router.post("/projects/{project_id}/storyboard/upload")
async def upload_storyboard(project_id: str, request: Request, file: UploadFile = File(...), notes: str = Form("")):
    """Upload a storyboard file (image/PDF/PPT)"""
    user = await require_paid_user(request)
    
    ext = file.filename.split(".")[-1].lower()
    if ext not in ["jpg", "jpeg", "png", "webp", "pdf", "pptx", "ppt"]:
        raise HTTPException(status_code=400, detail="Supported: jpg, png, webp, pdf, pptx")
    
    filename = f"storyboard_{uuid.uuid4().hex[:8]}.{ext}"
    filepath = _s.UPLOADS_DIR / filename
    with open(filepath, "wb") as f:
        content = await file.read()
        f.write(content)
    
    file_url = f"/api/uploads/{filename}"
    
    existing = await _s.db.storyboards.find({"project_id": project_id}, {"_id": 0}).to_list(100)
    version = len(existing) + 1
    
    storyboard = {
        "storyboard_id": f"sb_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "version": version,
        "source": "uploaded",
        "title": file.filename,
        "file_url": file_url,
        "notes": notes,
        "total_duration": "",
        "scenes": [],
        "status": "draft",
        "created_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await _s.db.storyboards.insert_one(storyboard)
    return {k: v for k, v in storyboard.items() if k != "_id"}

@_s.router.get("/projects/{project_id}/storyboards")
async def list_storyboards(project_id: str, request: Request):
    user = await get_current_user(request)
    sbs = await _s.db.storyboards.find({"project_id": project_id}, {"_id": 0}).sort("version", 1).to_list(50)
    return sbs

@_s.router.put("/projects/{project_id}/storyboards/{storyboard_id}/lock")
async def lock_storyboard(project_id: str, storyboard_id: str, request: Request):
    """Lock one storyboard as the final version."""
    user = await require_paid_user(request)
    await _s.db.storyboards.update_many({"project_id": project_id}, {"$set": {"locked": False}})
    await _s.db.storyboards.update_one(
        {"storyboard_id": storyboard_id, "project_id": project_id},
        {"$set": {"locked": True, "status": "approved"}}
    )
    sbs = await _s.db.storyboards.find({"project_id": project_id}, {"_id": 0}).sort("version", 1).to_list(50)
    return sbs

@_s.router.delete("/projects/{project_id}/storyboards/{storyboard_id}")
async def delete_storyboard(project_id: str, storyboard_id: str, request: Request):
    """Delete a storyboard version. Only the creator can delete, locked versions cannot be deleted."""
    user = await require_paid_user(request)
    sb = await _s.db.storyboards.find_one({"storyboard_id": storyboard_id, "project_id": project_id}, {"_id": 0})
    if not sb:
        raise HTTPException(status_code=404, detail="Storyboard not found")
    if sb.get("created_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the creator can delete this")
    if sb.get("locked"):
        raise HTTPException(status_code=400, detail="Cannot delete a locked storyboard")
    await _s.db.storyboards.delete_one({"storyboard_id": storyboard_id, "project_id": project_id})
    return {"deleted": True}

@_s.router.put("/projects/{project_id}/storyboards/{storyboard_id}/scenes/approve-all")
async def approve_all_scenes(project_id: str, storyboard_id: str, request: Request):
    """Bulk-approve all scenes in a storyboard."""
    user = await require_paid_user(request)
    sb = await _s.db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    if not sb:
        raise HTTPException(status_code=404, detail="Storyboard not found")
    scenes = sb.get("scenes", [])
    if not scenes:
        raise HTTPException(status_code=400, detail="No scenes to approve")
    for scene in scenes:
        scene["status"] = "approved"
        scene["feedback_by"] = user["user_id"]
    await _s.db.storyboards.update_one(
        {"storyboard_id": storyboard_id},
        {"$set": {"scenes": scenes, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    updated = await _s.db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    return updated

@_s.router.put("/projects/{project_id}/storyboards/{storyboard_id}/scenes/{scene_idx}")
async def update_scene(project_id: str, storyboard_id: str, scene_idx: int, request: Request):
    """Update a specific scene in a storyboard"""
    user = await require_paid_user(request)
    body = await request.json()
    
    sb = await _s.db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    if not sb:
        raise HTTPException(status_code=404, detail="Storyboard not found")
    
    scenes = sb.get("scenes", [])
    if scene_idx < 0 or scene_idx > len(scenes):
        raise HTTPException(status_code=400, detail="Invalid scene index")
    # Auto-create scene entry if appending (e.g. uploaded storyboards start with empty scenes)
    if scene_idx == len(scenes):
        scenes.append({"scene_number": scene_idx + 1, "visual": "", "dialogue": "", "emotion": "", "camera": "", "duration": "", "status": "pending", "tags": [], "asset_ids": [], "feedback_text": ""})
    scenes[scene_idx].update(body)
    
    await _s.db.storyboards.update_one(
        {"storyboard_id": storyboard_id},
        {"$set": {"scenes": scenes, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    
    updated = await _s.db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    return updated

# ============ STORYBOARD ASSETS ============

@_s.router.post("/projects/{project_id}/storyboard/assets")
async def upload_storyboard_asset(project_id: str, request: Request):
    """Upload an asset (logo, app screen, UI mockup, etc.) to the project asset library."""
    user = await require_paid_user(request)
    form = await request.form()
    file = form.get("file")
    label = form.get("label", "")
    if not file:
        raise HTTPException(status_code=400, detail="No file provided")

    content = await file.read()
    ext = os.path.splitext(file.filename)[1].lower()
    filename = f"asset_{uuid.uuid4().hex[:8]}{ext}"
    filepath = os.path.join(_s.UPLOADS_DIR, filename)
    with open(filepath, "wb") as f:
        f.write(content)

    asset = {
        "asset_id": f"ast_{uuid.uuid4().hex[:12]}",
        "project_id": project_id,
        "label": label or file.filename.rsplit(".", 1)[0],
        "original_name": file.filename,
        "file_url": f"/api/uploads/{filename}",
        "uploaded_by": user["user_id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await _s.db.storyboard_assets.insert_one(asset)
    return {k: v for k, v in asset.items() if k != "_id"}

@_s.router.get("/projects/{project_id}/storyboard/assets")
async def list_storyboard_assets(project_id: str, request: Request):
    user = await get_current_user(request)
    assets = await _s.db.storyboard_assets.find({"project_id": project_id}, {"_id": 0}).to_list(50)
    return assets

@_s.router.delete("/projects/{project_id}/storyboard/assets/{asset_id}")
async def delete_storyboard_asset(project_id: str, asset_id: str, request: Request):
    user = await require_paid_user(request)
    asset = await _s.db.storyboard_assets.find_one({"asset_id": asset_id, "project_id": project_id}, {"_id": 0})
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    if asset.get("uploaded_by") != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the uploader can delete")
    await _s.db.storyboard_assets.delete_one({"asset_id": asset_id})
    return {"deleted": True}

@_s.router.put("/projects/{project_id}/storyboards/{storyboard_id}/scenes/{scene_idx}/assets")
async def update_scene_assets(project_id: str, storyboard_id: str, scene_idx: int, request: Request):
    """Set which assets are active for a specific scene."""
    user = await require_paid_user(request)
    body = await request.json()
    # body.asset_ids = list of asset_ids active in this scene
    asset_ids = body.get("asset_ids", [])

    sb = await _s.db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    if not sb:
        raise HTTPException(status_code=404, detail="Storyboard not found")
    scenes = sb.get("scenes", [])
    if scene_idx < 0 or scene_idx > len(scenes):
        raise HTTPException(status_code=400, detail="Invalid scene index")
    # Auto-create scene entry if needed (uploaded storyboards start with empty scenes)
    if scene_idx == len(scenes):
        scenes.append({"scene_number": scene_idx + 1, "visual": "", "dialogue": "", "emotion": "", "camera": "", "duration": "", "status": "pending", "tags": [], "asset_ids": [], "feedback_text": ""})

    scenes[scene_idx]["asset_ids"] = asset_ids
    scenes[scene_idx]["assets_updated_by"] = user["user_id"]
    await _s.db.storyboards.update_one(
        {"storyboard_id": storyboard_id},
        {"$set": {"scenes": scenes, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    updated = await _s.db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    return updated

@_s.router.put("/projects/{project_id}/storyboards/{storyboard_id}/scenes/{scene_idx}/feedback")
async def update_scene_feedback(project_id: str, storyboard_id: str, scene_idx: int, request: Request):
    """Update feedback/status/tags for a specific scene."""
    user = await require_paid_user(request)
    body = await request.json()

    sb = await _s.db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    if not sb:
        raise HTTPException(status_code=404, detail="Storyboard not found")
    scenes = sb.get("scenes", [])
    if scene_idx < 0 or scene_idx >= len(scenes):
        raise HTTPException(status_code=400, detail="Invalid scene index")

    for field in ["status", "tags", "feedback_text"]:
        if field in body:
            scenes[scene_idx][field] = body[field]
    scenes[scene_idx]["feedback_by"] = user["user_id"]

    await _s.db.storyboards.update_one(
        {"storyboard_id": storyboard_id},
        {"$set": {"scenes": scenes, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    updated = await _s.db.storyboards.find_one({"storyboard_id": storyboard_id}, {"_id": 0})
    return updated
