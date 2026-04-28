"""
Generator Routes - Script, Character, Storyboard
All generators require credits. No free usage.
"""
import os
import uuid
import asyncio
import base64
from datetime import datetime, timezone
from fastapi import APIRouter, Request, HTTPException, UploadFile, File
from pydantic import BaseModel
from dotenv import load_dotenv
from pathlib import Path

load_dotenv()

router = APIRouter(prefix="/generators", tags=["generators"])

_db = None
_uploads_dir = None
GEMINI_API_KEY = os.environ.get("EMERGENT_LLM_KEY")
FAL_KEY = os.environ.get("FAL_KEY")

if FAL_KEY:
    os.environ["FAL_KEY"] = FAL_KEY

ASPECT_RATIOS = {
    "1:1": "square_hd",
    "16:9": "landscape_16_9",
    "9:16": "portrait_hd",
    "4:3": "landscape_4_3",
    "3:4": "portrait_4_3",
}

CREDITS = {
    "ai_script": 50,
    "ai_enhanced_script": 100,
    "character_realism": 200,
    "character_hyperreal": 300,
    "storyboard_3": 300,
    "storyboard_5": 500,
    "storyboard_8": 800,
}


def init(db, uploads_dir=None):
    global _db, _uploads_dir
    _db = db
    _uploads_dir = uploads_dir or Path(__file__).parent / "uploads"
    _uploads_dir.mkdir(exist_ok=True)


async def get_user(request: Request):
    session_token = request.cookies.get("session_token")
    if not session_token:
        auth_header = request.headers.get("authorization", "")
        if auth_header.startswith("Bearer "):
            session_token = auth_header.split(" ")[1]
    if not session_token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    session = await _db.user_sessions.find_one({"session_token": session_token})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")
    user = await _db.users.find_one({"user_id": session["user_id"]})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


async def check_and_deduct(user_id, cost, description):
    user = await _db.users.find_one({"user_id": user_id})
    current = user.get("credits", user.get("credits_remaining", 0))
    if current < cost:
        raise HTTPException(status_code=402, detail=f"Insufficient credits. Need {cost}, have {current}.")
    await _db.users.update_one(
        {"user_id": user_id},
        {
            "$inc": {"credits": -cost, "credits_remaining": -cost},
            "$push": {"credit_history": {"amount": -cost, "description": description, "timestamp": datetime.now(timezone.utc).isoformat()}},
        },
    )
    return current - cost


# ─── SCRIPT GENERATOR ───

class ScriptRequest(BaseModel):
    platform: str = "Instagram Reels"
    tone: str = "Confident"
    language: str = "English"
    hook_style: str = "Question"
    duration: str = "30s"
    viral_formula: bool = False
    product_description: str = ""
    tab: str = "ai_script"


@router.post("/script")
async def generate_script(req: ScriptRequest, request: Request):
    user = await get_user(request)
    cost = CREDITS.get(req.tab, 50)
    remaining = await check_and_deduct(user["user_id"], cost, f"Script Generation ({req.tab})")

    system = f"""You are an expert ad copywriter. Generate a video ad script.
Format:
- HOOK (first 3 seconds)
- BODY (main message, 3-5 lines)  
- CTA (call to action)

Platform: {req.platform} | Tone: {req.tone} | Language: {req.language} | Hook: {req.hook_style} | Duration: {req.duration}
{"Viral Formula: Use pattern interrupts, emotional triggers, curiosity gaps." if req.viral_formula else ""}
{"Product: " + req.product_description if req.product_description else ""}
{"ENHANCED MODE: Add camera directions, timing cues, music suggestions, B-roll notes." if req.tab == "ai_enhanced_script" else ""}
Output a professional, conversion-optimized script."""

    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
        chat = LlmChat(api_key=GEMINI_API_KEY, session_id=f"script-{uuid.uuid4().hex[:8]}", system_message=system)
        chat.with_model("gemini", "gemini-2.0-flash")
        response = await chat.send_message(UserMessage(text=f"Generate a {req.duration} {req.platform} ad script for: {req.product_description or 'a trending consumer product'}"))

        await _db.generated_scripts.insert_one({
            "script_id": uuid.uuid4().hex[:12], "user_email": user.get("email", ""),
            "params": req.dict(), "script": response, "credits_used": cost,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        return {"script": response, "credits_used": cost, "credits_remaining": remaining}
    except HTTPException:
        raise
    except Exception as e:
        await _db.users.update_one({"user_id": user["user_id"]}, {"$inc": {"credits": cost}})
        raise HTTPException(status_code=500, detail=f"Generation failed: {str(e)}")


# ─── CHARACTER GENERATOR ───

class CharacterRequest(BaseModel):
    ethnicity: str = "South Asian"
    age: str = "25"
    gender: str = "Female"
    style: str = "Studio Portrait"
    expression: str = "Confident"
    aspect_ratio: str = "1:1"
    brief: str = ""
    tab: str = "realism"


@router.post("/character")
async def generate_character(req: CharacterRequest, request: Request):
    user = await get_user(request)
    cost = CREDITS["character_realism"] if req.tab == "realism" else CREDITS["character_hyperreal"]
    remaining = await check_and_deduct(user["user_id"], cost, f"Character Generation ({req.tab})")

    image_size = ASPECT_RATIOS.get(req.aspect_ratio, "square_hd")

    base = f"Professional {req.style.lower()} photograph of a {req.age}-year-old {req.ethnicity} {req.gender.lower()}, {req.expression.lower()} expression, high-end studio lighting, 8k, photorealistic"
    if req.brief:
        base += f", {req.brief}"
    if req.tab == "hyperreal":
        base = f"Hyperrealistic cinematic portrait of a {req.age}-year-old {req.ethnicity} {req.gender.lower()}, {req.expression.lower()} expression, dramatic volumetric lighting, film grain, shallow depth of field, 8k"
        if req.brief:
            base += f", {req.brief}"

    variations = [
        f"{base}, talking head framing, direct eye contact",
        f"{base}, studio portrait, soft rim lighting",
        f"{base}, cinematic close-up, moody atmosphere",
        f"{base}, casual lifestyle shot, natural light",
    ]

    try:
        import fal_client

        async def gen_one(prompt):
            model = "fal-ai/flux/dev" if req.tab == "realism" else "fal-ai/flux-pro"
            handler = await fal_client.submit_async(model, arguments={"prompt": prompt, "image_size": image_size, "num_images": 1})
            result = await handler.get()
            return result["images"][0]["url"] if result and result.get("images") else None

        results = await asyncio.gather(*[gen_one(v) for v in variations], return_exceptions=True)
        images = [r for r in results if isinstance(r, str)]

        if not images:
            await _db.users.update_one({"user_id": user["user_id"]}, {"$inc": {"credits": cost}})
            raise HTTPException(status_code=500, detail="All image generations failed")

        await _db.generated_characters.insert_one({
            "char_id": uuid.uuid4().hex[:12], "user_email": user.get("email", ""),
            "params": req.dict(), "images": images, "credits_used": cost,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        return {"images": images, "credits_used": cost, "credits_remaining": remaining}
    except HTTPException:
        raise
    except Exception as e:
        await _db.users.update_one({"user_id": user["user_id"]}, {"$inc": {"credits": cost}})
        raise HTTPException(status_code=500, detail=f"Generation failed: {str(e)}")


# ─── STORYBOARD GENERATOR ───

class StoryboardRequest(BaseModel):
    script: str
    character_image_url: str = ""
    num_panels: int = 5
    aspect_ratio: str = "16:9"
    style: str = "Cinematic"


@router.post("/storyboard/upload-reference")
async def upload_reference_image(request: Request, file: UploadFile = File(...)):
    """Upload a character reference image for storyboard generation"""
    await get_user(request)
    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else "png"
    if ext not in ("jpg", "jpeg", "png", "webp"):
        raise HTTPException(status_code=400, detail="Only jpg/png/webp images allowed")
    fname = f"ref_{uuid.uuid4().hex[:12]}.{ext}"
    fpath = _uploads_dir / fname
    content = await file.read()
    with open(fpath, "wb") as f:
        f.write(content)
    backend_url = os.environ.get("CALLBACK_BASE_URL", "")
    file_url = f"{backend_url}/api/uploads/{fname}"
    return {"file_url": file_url, "filename": fname}


@router.post("/storyboard")
async def generate_storyboard(req: StoryboardRequest, request: Request):
    user = await get_user(request)
    cost = CREDITS["storyboard_3"] if req.num_panels <= 3 else CREDITS["storyboard_5"] if req.num_panels <= 5 else CREDITS["storyboard_8"]
    remaining = await check_and_deduct(user["user_id"], cost, f"Storyboard ({req.num_panels} panels)")

    has_ref_image = bool(req.character_image_url)

    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage

        # Gemini generates prompts that describe clothes, environment, framing — keeping character consistent
        system_msg = f"""You are a storyboard director. Break this script into exactly {req.num_panels} visual panels.
For each panel, write a detailed image generation prompt (2-3 sentences) describing:
- The environment/setting
- Camera angle and framing (close-up, wide shot, medium shot, etc.)
- What the character is wearing and doing
- Lighting and mood
{"IMPORTANT: The same character from the reference image must appear in every panel. Describe their outfit consistently. Vary only the setting, pose, and camera angle." if has_ref_image else ""}
Style: {req.style}
Format: numbered list, one prompt per line. Nothing else."""

        chat = LlmChat(
            api_key=GEMINI_API_KEY, session_id=f"sb-{uuid.uuid4().hex[:8]}",
            system_message=system_msg,
        )
        chat.with_model("gemini", "gemini-2.0-flash")
        resp = await chat.send_message(UserMessage(text=req.script))

        lines = [ln.strip() for ln in resp.strip().split("\n") if ln.strip() and ln.strip()[0].isdigit()]
        prompts = [ln.split(".", 1)[1].strip() if "." in ln else ln for ln in lines][:req.num_panels]
        while len(prompts) < req.num_panels:
            prompts.append(f"{req.style} shot for video ad")

        import fal_client

        async def gen_panel(prompt, idx):
            try:
                if has_ref_image:
                    # Use Kontext for character-consistent generation from reference image
                    args = {
                        "prompt": f"{req.style} storyboard panel: {prompt}",
                        "image_url": req.character_image_url,
                        "aspect_ratio": req.aspect_ratio,
                        "num_images": 1,
                        "output_format": "jpeg",
                    }
                    handler = await fal_client.submit_async("fal-ai/flux-pro/kontext/max", arguments=args)
                else:
                    # No reference image — use flux/dev for text-to-image
                    image_size = ASPECT_RATIOS.get(req.aspect_ratio, "landscape_16_9")
                    handler = await fal_client.submit_async("fal-ai/flux/dev", arguments={
                        "prompt": f"{req.style} storyboard: {prompt}",
                        "image_size": image_size,
                        "num_images": 1,
                    })
                result = await handler.get()
                url = result["images"][0]["url"] if result and result.get("images") else None
                return {"panel": idx + 1, "prompt": prompt, "image_url": url}
            except Exception as e:
                return {"panel": idx + 1, "prompt": prompt, "image_url": None, "error": str(e)}

        results = await asyncio.gather(*[gen_panel(p, i) for i, p in enumerate(prompts)], return_exceptions=True)
        panels = sorted([r for r in results if isinstance(r, dict)], key=lambda x: x["panel"])

        await _db.generated_storyboards.insert_one({
            "storyboard_id": uuid.uuid4().hex[:12], "user_email": user.get("email", ""),
            "params": {**req.dict(), "has_reference_image": has_ref_image},
            "panels": panels, "credits_used": cost,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        return {"panels": panels, "credits_used": cost, "credits_remaining": remaining}
    except HTTPException:
        raise
    except Exception as e:
        await _db.users.update_one({"user_id": user["user_id"]}, {"$inc": {"credits": cost}})
        raise HTTPException(status_code=500, detail=f"Generation failed: {str(e)}")


# ─── CREDITS ───

@router.get("/credits")
async def get_credits(request: Request):
    user = await get_user(request)
    return {"credits": user.get("credits", 0)}
