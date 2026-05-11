"""
Generator Routes - Script, Character, Storyboard
All generators require credits. No free usage (except parse step which is free).

Storyboard pipeline:
  1) Optional moodboard       : POST /storyboard/moodboard          (uses fal openai/gpt-image-2/edit, preserves label text)
  2) Parse script -> prompts  : POST /storyboard/parse              (free; user reviews/edits)
  3) Generate full storyboard : POST /storyboard/generate-from-prompts
  4) Reroll single panel      : POST /storyboard/reroll-panel
  Plus legacy combined        : POST /storyboard                    (one-shot, kept for backward compat)

Consistency layers:
  P0 — Character Bible JSON locked into every panel prompt
  P1 — Shared seed across panels (deterministic look)
  P2 — Optional second pass using panel #1 as anchor reference
  P3 — Optional scene_image_url for environment lock (multi-ref Kontext)
  P4 — Per-panel reroll endpoint
"""
import os
import json
import uuid
import random
import asyncio
import base64
from datetime import datetime, timezone
from fastapi import APIRouter, Request, HTTPException, UploadFile, File
from pydantic import BaseModel
from typing import List, Optional
from dotenv import load_dotenv
from pathlib import Path

load_dotenv()

router = APIRouter(prefix="/generators", tags=["generators"])

_db = None
_uploads_dir = None
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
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

# ─── Character framing presets (simple user-facing names → fal prompt fragment)
FRAMING_MAP = {
    "Headshot":   "talking-head framing, direct eye contact, head and shoulders, neutral background",
    "Studio":     "studio portrait, soft rim lighting, three-quarter framing, clean backdrop",
    "Cinematic":  "cinematic close-up, dramatic moody lighting, shallow depth of field, film grain",
    "Lifestyle":  "casual lifestyle shot, natural daylight, candid pose, environmental background",
}

CREDITS = {
    "ai_script": 50,
    "ai_enhanced_script": 100,
    "character_realism": 200,
    "character_hyperreal": 300,
    "moodboard": 100,
    "storyboard_per_panel": 100,   # 3 panels = 300, 4 = 400, ... 10 = 1000
    "reroll_panel": 100,
    # parse is FREE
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
    if cost <= 0:
        return None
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


async def refund(user_id, amount):
    if amount > 0:
        await _db.users.update_one({"user_id": user_id}, {"$inc": {"credits": amount, "credits_remaining": amount}})


# ─────────────────────────────  SCRIPT  ─────────────────────────────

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
        from llm_shim import LlmChat, UserMessage
        chat = LlmChat(api_key=GEMINI_API_KEY, session_id=f"script-{uuid.uuid4().hex[:8]}", system_message=system)
        chat.with_model("gemini", "gemini-2.5-flash")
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
        await refund(user["user_id"], cost)
        raise HTTPException(status_code=500, detail=f"Generation failed: {str(e)}")


# ────────────────────────────  CHARACTER  ───────────────────────────
# Same prompt × 4 — different seeds. User picks ONE framing.

class CharacterRequest(BaseModel):
    ethnicity: str = "South Asian"
    age: str = "25"
    gender: str = "Female"
    style: str = "Studio Portrait"
    expression: str = "Confident"
    framing: str = "Headshot"          # NEW — Headshot | Studio | Cinematic | Lifestyle
    aspect_ratio: str = "1:1"
    brief: str = ""
    tab: str = "realism"


@router.post("/character")
async def generate_character(req: CharacterRequest, request: Request):
    user = await get_user(request)
    cost = CREDITS["character_realism"] if req.tab == "realism" else CREDITS["character_hyperreal"]
    remaining = await check_and_deduct(user["user_id"], cost, f"Character Generation ({req.tab}, {req.framing})")

    image_size = ASPECT_RATIOS.get(req.aspect_ratio, "square_hd")
    framing_fragment = FRAMING_MAP.get(req.framing, FRAMING_MAP["Headshot"])

    if req.tab == "hyperreal":
        prompt = (f"Hyperrealistic cinematic portrait of a {req.age}-year-old {req.ethnicity} {req.gender.lower()}, "
                  f"{req.expression.lower()} expression, {framing_fragment}, "
                  f"dramatic volumetric lighting, film grain, shallow depth of field, 8k")
    else:
        prompt = (f"Professional {req.style.lower()} photograph of a {req.age}-year-old {req.ethnicity} {req.gender.lower()}, "
                  f"{req.expression.lower()} expression, {framing_fragment}, "
                  f"high-end studio lighting, 8k, photorealistic")
    if req.brief:
        prompt += f", {req.brief}"

    seeds = [random.randint(1, 2_000_000_000) for _ in range(4)]

    try:
        import fal_client

        async def gen_one(seed):
            model = "fal-ai/flux/dev" if req.tab == "realism" else "fal-ai/flux-pro"
            args = {"prompt": prompt, "image_size": image_size, "num_images": 1, "seed": seed}
            handler = await fal_client.submit_async(model, arguments=args)
            result = await handler.get()
            return {"url": result["images"][0]["url"], "seed": seed} if result and result.get("images") else None

        results = await asyncio.gather(*[gen_one(s) for s in seeds], return_exceptions=True)
        variations = [r for r in results if isinstance(r, dict)]

        if not variations:
            await refund(user["user_id"], cost)
            raise HTTPException(status_code=500, detail="All image generations failed")

        await _db.generated_characters.insert_one({
            "char_id": uuid.uuid4().hex[:12], "user_email": user.get("email", ""),
            "params": req.dict(), "variations": variations, "prompt": prompt,
            "credits_used": cost, "created_at": datetime.now(timezone.utc).isoformat(),
        })
        return {
            "images": [v["url"] for v in variations],          # back-compat
            "variations": variations,                          # incl. seed for re-use
            "prompt": prompt,
            "credits_used": cost, "credits_remaining": remaining,
        }
    except HTTPException:
        raise
    except Exception as e:
        await refund(user["user_id"], cost)
        raise HTTPException(status_code=500, detail=f"Generation failed: {str(e)}")


# ────────────────────────────  STORYBOARD  ──────────────────────────

class StoryboardLegacyRequest(BaseModel):
    script: str
    character_image_url: str = ""
    num_panels: int = 5
    aspect_ratio: str = "16:9"
    style: str = "Cinematic"


@router.post("/storyboard/upload-reference")
async def upload_reference_image(request: Request, file: UploadFile = File(...)):
    """Upload an image (character or scene reference, or moodboard base)."""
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


# ─── Moodboard (uses fal openai/gpt-image-2/edit) — async/poll pattern ───
# gpt-image-2 typically takes 60-120s, exceeding the public proxy idle timeout.
# We deduct credits up front, kick off the job in the background, and let the
# frontend poll for status. On failure we refund automatically.

class MoodboardRequest(BaseModel):
    base_image_url: str
    style_prompt: str = ""           # e.g. "luxury skincare brand, warm beige tones"
    preserve_label_text: bool = True


def _moodboard_prompt(style_prompt: str, preserve_label_text: bool) -> str:
    preserve = (
        "Critical: every word, character, and graphic on the product packaging or labels must be preserved EXACTLY as in the source image — "
        "do not paraphrase, translate, or stylize text. Maintain logo placement and typography pixel-faithfully. "
    ) if preserve_label_text else ""
    return (
        f"Generate a moodboard style reference image. {preserve}"
        f"Apply the following aesthetic direction while keeping the product itself unchanged: "
        f"{style_prompt or 'cinematic editorial mood, soft natural lighting, premium magazine aesthetic'}. "
        f"The output should look like a brand campaign mood reference."
    )


async def _moodboard_worker(job_id: str, user_id: str, base_image_url: str,
                             prompt: str, cost: int):
    """Run the long fal call in the background and write status to Mongo."""
    try:
        import fal_client
        handler = await fal_client.submit_async(
            "openai/gpt-image-2/edit",
            arguments={
                "prompt": prompt,
                "image_urls": [base_image_url],
                "image_size": "auto",
                "quality": "high",
            },
        )
        result = await handler.get()
        url = None
        if result:
            if result.get("images"):
                url = result["images"][0].get("url")
            elif result.get("image"):
                url = result["image"].get("url") if isinstance(result["image"], dict) else result["image"]

        if not url:
            await _db.moodboard_jobs.update_one(
                {"job_id": job_id},
                {"$set": {"status": "failed", "error": "no image returned",
                          "finished_at": datetime.now(timezone.utc).isoformat()}},
            )
            await refund(user_id, cost)
            return

        await _db.moodboard_jobs.update_one(
            {"job_id": job_id},
            {"$set": {"status": "done", "moodboard_url": url,
                      "finished_at": datetime.now(timezone.utc).isoformat()}},
        )
        await _db.generated_moodboards.insert_one({
            "mb_id": uuid.uuid4().hex[:12],
            "user_id": user_id,
            "job_id": job_id,
            "base_image_url": base_image_url,
            "moodboard_url": url,
            "credits_used": cost,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    except Exception as e:
        await _db.moodboard_jobs.update_one(
            {"job_id": job_id},
            {"$set": {"status": "failed", "error": str(e)[:300],
                      "finished_at": datetime.now(timezone.utc).isoformat()}},
        )
        await refund(user_id, cost)


@router.post("/storyboard/moodboard")
async def start_moodboard(req: MoodboardRequest, request: Request):
    """Kick off a moodboard generation. Returns immediately with a job_id."""
    user = await get_user(request)
    cost = CREDITS["moodboard"]
    remaining = await check_and_deduct(user["user_id"], cost, "Storyboard Moodboard")

    job_id = uuid.uuid4().hex[:16]
    prompt = _moodboard_prompt(req.style_prompt, req.preserve_label_text)
    await _db.moodboard_jobs.insert_one({
        "job_id": job_id,
        "user_id": user["user_id"],
        "user_email": user.get("email", ""),
        "status": "processing",
        "base_image_url": req.base_image_url,
        "style_prompt": req.style_prompt,
        "preserve_label_text": req.preserve_label_text,
        "credits_held": cost,
        "started_at": datetime.now(timezone.utc).isoformat(),
    })

    asyncio.create_task(
        _moodboard_worker(job_id, user["user_id"], req.base_image_url, prompt, cost)
    )

    return {
        "job_id": job_id,
        "status": "processing",
        "credits_used": cost,
        "credits_remaining": remaining,
        "poll_url": f"/api/generators/storyboard/moodboard/{job_id}",
    }


@router.get("/storyboard/moodboard/{job_id}")
async def get_moodboard_status(job_id: str, request: Request):
    """Poll moodboard job status."""
    user = await get_user(request)
    job = await _db.moodboard_jobs.find_one({"job_id": job_id, "user_id": user["user_id"]}, {"_id": 0})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {
        "job_id": job["job_id"],
        "status": job["status"],
        "moodboard_url": job.get("moodboard_url"),
        "error": job.get("error"),
        "started_at": job.get("started_at"),
        "finished_at": job.get("finished_at"),
    }



# ─── Parse script into Character Bible + per-panel prompts (FREE) ───

class ParseRequest(BaseModel):
    script: str
    num_panels: int = 0              # 0 = let Gemini decide; otherwise 3..10
    has_character_image: bool = False
    has_scene_image: bool = False
    style: str = "Cinematic"


@router.post("/storyboard/parse")
async def parse_script(req: ParseRequest, request: Request):
    """Free step. Returns Character Bible JSON + per-panel prompts for user approval."""
    await get_user(request)

    if req.num_panels and not (3 <= req.num_panels <= 10):
        raise HTTPException(status_code=400, detail="num_panels must be between 3 and 10 (or 0 to auto-decide)")

    panel_instr = (f"Use exactly {req.num_panels} panels."
                   if req.num_panels else
                   "Decide the optimal number of panels between 3 and 10 based on script length and beats.")

    char_lock = (
        "The same character from the user's reference image must appear in every panel. Do NOT redescribe their face/hair/skin in each panel — that comes from the reference."
        if req.has_character_image else
        "Describe one consistent main character in the Character Bible; every panel uses that exact bible verbatim."
    )
    scene_lock = (
        "A scene/environment reference image is provided — base every panel's environment on it. Vary only camera angle and pose, NOT the location."
        if req.has_scene_image else
        "Each panel may have a different setting that fits the script beat."
    )

    system_msg = f"""You are a storyboard director. Output STRICT JSON only — no markdown, no fences, no commentary.

Schema:
{{
  "num_panels": <int 3-10>,
  "character_bible": {{
    "outfit": "<exact wardrobe — describe top, bottom, shoes, color, fabric, fit>",
    "hair": "<style, color, length>",
    "accessories": "<glasses, jewelry, watch, etc., or 'none'>",
    "makeup_or_grooming": "<short description, or 'natural'>",
    "props_held": "<recurring prop the character holds throughout, or 'none'>"
  }},
  "panels": [
    {{
      "panel": 1,
      "beat": "<which line of the script this panel covers>",
      "prompt": "<2-3 sentence visual prompt: environment, camera angle, action, lighting, mood. Do NOT redescribe the character — only what they're DOING and WHERE.>"
    }},
    ...
  ]
}}

Rules:
- {panel_instr}
- {char_lock}
- {scene_lock}
- Style direction: {req.style}.
- Camera angles must vary across panels (close-up, medium, wide, over-shoulder, low-angle, etc.)
- Output ONLY the JSON object."""

    try:
        from llm_shim import LlmChat, UserMessage
        chat = LlmChat(api_key=GEMINI_API_KEY, session_id=f"parse-{uuid.uuid4().hex[:8]}", system_message=system_msg)
        chat.with_model("gemini", "gemini-2.5-flash")
        raw = await chat.send_message(UserMessage(text=req.script))

        text = raw.strip()
        if text.startswith("```"):
            text = text.split("\n", 1)[1].rsplit("```", 1)[0].strip()
            if text.lower().startswith("json"):
                text = text.split("\n", 1)[1]
        # Trim anything before the first {
        if "{" in text:
            text = text[text.index("{"):]
        data = json.loads(text)

        # Sanity-clamp num_panels
        n = int(data.get("num_panels") or req.num_panels or len(data.get("panels", [])))
        n = max(3, min(10, n))
        panels = (data.get("panels") or [])[:n]
        while len(panels) < n:
            panels.append({"panel": len(panels) + 1, "beat": "", "prompt": f"{req.style} scene continuing the ad"})
        for i, p in enumerate(panels, 1):
            p["panel"] = i

        return {
            "num_panels": n,
            "character_bible": data.get("character_bible") or {},
            "panels": panels,
            "estimated_cost": n * CREDITS["storyboard_per_panel"],
        }
    except json.JSONDecodeError as e:
        raise HTTPException(status_code=500, detail=f"Gemini did not return valid JSON: {e}")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Parse failed: {str(e)}")


# ─── Generate from approved prompts (with Character Bible + shared seed + multi-ref) ───

class PanelInput(BaseModel):
    panel: int
    prompt: str
    beat: str = ""


class CharacterBible(BaseModel):
    outfit: str = ""
    hair: str = ""
    accessories: str = ""
    makeup_or_grooming: str = ""
    props_held: str = ""


class GenerateFromPromptsRequest(BaseModel):
    panels: List[PanelInput]
    character_bible: Optional[CharacterBible] = None
    character_image_url: str = ""
    scene_image_url: str = ""
    aspect_ratio: str = "16:9"
    style: str = "Cinematic"
    seed: Optional[int] = None
    two_pass: bool = False           # P2 — second-pass style transfer using panel #1 as anchor


def _bible_prefix(bible: Optional[CharacterBible]) -> str:
    if not bible:
        return ""
    parts = []
    if bible.outfit:
        parts.append(f"wearing {bible.outfit}")
    if bible.hair:
        parts.append(f"hair: {bible.hair}")
    if bible.accessories and bible.accessories.lower() not in ("none", ""):
        parts.append(bible.accessories)
    if bible.makeup_or_grooming and bible.makeup_or_grooming.lower() not in ("natural", "none", ""):
        parts.append(bible.makeup_or_grooming)
    if bible.props_held and bible.props_held.lower() not in ("none", ""):
        parts.append(f"holding {bible.props_held}")
    return ("Same character, " + ", ".join(parts) + ". ") if parts else ""


async def _gen_panel(prompt: str, bible_prefix: str, character_image_url: str,
                     scene_image_url: str, aspect_ratio: str, style: str, seed: int):
    """Generate a single panel image. Returns image url or raises."""
    import fal_client
    full_prompt = f"{style} storyboard panel: {bible_prefix}{prompt}"

    refs = [u for u in (character_image_url, scene_image_url) if u]
    if refs:
        # Kontext supports multi-reference (up to 2). Use multi if scene+character, else single.
        if len(refs) == 2:
            args = {
                "prompt": full_prompt,
                "image_urls": refs,
                "aspect_ratio": aspect_ratio,
                "num_images": 1,
                "output_format": "jpeg",
                "seed": seed,
            }
            model = "fal-ai/flux-pro/kontext/max/multi"
        else:
            args = {
                "prompt": full_prompt,
                "image_url": refs[0],
                "aspect_ratio": aspect_ratio,
                "num_images": 1,
                "output_format": "jpeg",
                "seed": seed,
            }
            model = "fal-ai/flux-pro/kontext/max"
        handler = await fal_client.submit_async(model, arguments=args)
    else:
        image_size = ASPECT_RATIOS.get(aspect_ratio, "landscape_16_9")
        handler = await fal_client.submit_async("fal-ai/flux/dev", arguments={
            "prompt": full_prompt, "image_size": image_size,
            "num_images": 1, "seed": seed,
        })
    result = await handler.get()
    if result and result.get("images"):
        return result["images"][0]["url"]
    return None


@router.post("/storyboard/generate-from-prompts")
async def generate_from_prompts(req: GenerateFromPromptsRequest, request: Request):
    user = await get_user(request)
    n = len(req.panels)
    if not (3 <= n <= 10):
        raise HTTPException(status_code=400, detail="panels count must be 3..10")

    base_cost = n * CREDITS["storyboard_per_panel"]
    cost = base_cost * (2 if req.two_pass else 1)
    remaining = await check_and_deduct(user["user_id"], cost,
                                       f"Storyboard ({n} panels{', two-pass' if req.two_pass else ''})")

    seed = req.seed if req.seed is not None else random.randint(1, 2_000_000_000)
    prefix = _bible_prefix(req.character_bible)

    try:
        # First pass — all panels in parallel, shared seed
        async def first_pass(p: PanelInput):
            try:
                url = await _gen_panel(p.prompt, prefix, req.character_image_url,
                                        req.scene_image_url, req.aspect_ratio, req.style, seed)
                return {"panel": p.panel, "prompt": p.prompt, "beat": p.beat,
                        "image_url": url, "seed": seed}
            except Exception as e:
                return {"panel": p.panel, "prompt": p.prompt, "beat": p.beat,
                        "image_url": None, "error": str(e), "seed": seed}

        results = await asyncio.gather(*[first_pass(p) for p in req.panels])
        results.sort(key=lambda x: x["panel"])

        # Second pass — re-render every panel using panel #1 as additional anchor (style/grade lock)
        if req.two_pass:
            anchor = next((r for r in results if r.get("image_url")), None)
            if anchor and anchor.get("image_url"):
                anchor_url = anchor["image_url"]

                async def second_pass(panel: dict):
                    if not panel.get("image_url") or panel["panel"] == anchor["panel"]:
                        return panel
                    try:
                        # Use the panel-1 image + character image for multi-ref consistency
                        new_url = await _gen_panel(
                            panel["prompt"] + " — match the lighting, color grade, and visual style of the reference panel exactly.",
                            prefix,
                            req.character_image_url or anchor_url,
                            anchor_url if req.character_image_url else (req.scene_image_url or ""),
                            req.aspect_ratio, req.style, seed,
                        )
                        if new_url:
                            panel["image_url_pass1"] = panel["image_url"]
                            panel["image_url"] = new_url
                    except Exception as e:
                        panel["pass2_error"] = str(e)
                    return panel

                results = await asyncio.gather(*[second_pass(r) for r in results])
                results.sort(key=lambda x: x["panel"])

        sb_id = uuid.uuid4().hex[:12]
        await _db.generated_storyboards.insert_one({
            "storyboard_id": sb_id, "user_email": user.get("email", ""),
            "params": req.dict(), "panels": results, "seed": seed,
            "credits_used": cost, "created_at": datetime.now(timezone.utc).isoformat(),
        })

        return {
            "storyboard_id": sb_id,
            "panels": results,
            "seed": seed,
            "two_pass": req.two_pass,
            "credits_used": cost,
            "credits_remaining": remaining,
        }
    except HTTPException:
        raise
    except Exception as e:
        await refund(user["user_id"], cost)
        raise HTTPException(status_code=500, detail=f"Generation failed: {str(e)}")


# ─── Reroll a single panel ───

class RerollRequest(BaseModel):
    storyboard_id: Optional[str] = None
    panel_number: int
    prompt: str
    character_bible: Optional[CharacterBible] = None
    character_image_url: str = ""
    scene_image_url: str = ""
    aspect_ratio: str = "16:9"
    style: str = "Cinematic"
    seed: Optional[int] = None       # if None, use a fresh random seed (different from prior)


@router.post("/storyboard/reroll-panel")
async def reroll_panel(req: RerollRequest, request: Request):
    user = await get_user(request)
    cost = CREDITS["reroll_panel"]
    remaining = await check_and_deduct(user["user_id"], cost,
                                       f"Storyboard reroll panel #{req.panel_number}")

    seed = req.seed if req.seed is not None else random.randint(1, 2_000_000_000)
    prefix = _bible_prefix(req.character_bible)

    try:
        url = await _gen_panel(req.prompt, prefix, req.character_image_url,
                                req.scene_image_url, req.aspect_ratio, req.style, seed)
        if not url:
            await refund(user["user_id"], cost)
            raise HTTPException(status_code=500, detail="Reroll returned no image")

        # If a storyboard_id is provided, patch that panel in place
        if req.storyboard_id:
            sb = await _db.generated_storyboards.find_one({"storyboard_id": req.storyboard_id})
            if sb:
                panels = sb.get("panels", [])
                for p in panels:
                    if p.get("panel") == req.panel_number:
                        p["image_url"] = url
                        p["seed"] = seed
                        p["prompt"] = req.prompt
                        p.pop("error", None)
                        break
                await _db.generated_storyboards.update_one(
                    {"storyboard_id": req.storyboard_id},
                    {"$set": {"panels": panels}},
                )

        return {
            "panel": req.panel_number,
            "image_url": url,
            "prompt": req.prompt,
            "seed": seed,
            "credits_used": cost,
            "credits_remaining": remaining,
        }
    except HTTPException:
        raise
    except Exception as e:
        await refund(user["user_id"], cost)
        raise HTTPException(status_code=500, detail=f"Reroll failed: {str(e)}")


# ─── Legacy one-shot endpoint (kept for back-compat) ───

@router.post("/storyboard")
async def generate_storyboard_legacy(req: StoryboardLegacyRequest, request: Request):
    """Legacy combined endpoint. Internally uses the new pipeline (parse → generate)."""
    await get_user(request)

    if not (3 <= req.num_panels <= 10):
        raise HTTPException(status_code=400, detail="num_panels must be between 3 and 10")

    # 1) Parse (free)
    parse = await parse_script(
        ParseRequest(
            script=req.script,
            num_panels=req.num_panels,
            has_character_image=bool(req.character_image_url),
            has_scene_image=False,
            style=req.style,
        ),
        request,
    )

    # 2) Generate
    panels_input = [PanelInput(panel=p["panel"], prompt=p["prompt"], beat=p.get("beat", ""))
                    for p in parse["panels"]]
    bible = CharacterBible(**(parse.get("character_bible") or {}))

    return await generate_from_prompts(
        GenerateFromPromptsRequest(
            panels=panels_input,
            character_bible=bible,
            character_image_url=req.character_image_url,
            aspect_ratio=req.aspect_ratio,
            style=req.style,
        ),
        request,
    )


# ─── CREDITS ───

@router.get("/credits")
async def get_credits(request: Request):
    user = await get_user(request)
    return {"credits": user.get("credits", 0)}


# ─────────────────────────────  BRAND KITS  ─────────────────────────
# A Brand Kit captures everything needed to keep a recurring brand looking
# identical across storyboards: character bible, character image, scene
# image, locked seed, default style + aspect ratio.

class BrandKitInput(BaseModel):
    name: str
    character_bible: Optional[CharacterBible] = None
    character_image_url: str = ""
    scene_image_url: str = ""
    seed: Optional[int] = None
    style: str = "Cinematic"
    aspect_ratio: str = "16:9"
    notes: str = ""


@router.get("/brand-kits")
async def list_brand_kits(request: Request):
    user = await get_user(request)
    kits = await _db.brand_kits.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("updated_at", -1).to_list(100)
    return {"kits": kits}


@router.get("/brand-kits/{kit_id}")
async def get_brand_kit(kit_id: str, request: Request):
    user = await get_user(request)
    kit = await _db.brand_kits.find_one(
        {"kit_id": kit_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not kit:
        raise HTTPException(status_code=404, detail="Brand kit not found")
    return kit


@router.post("/brand-kits")
async def create_brand_kit(kit: BrandKitInput, request: Request):
    user = await get_user(request)
    if not kit.name.strip():
        raise HTTPException(status_code=400, detail="Name required")
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        "kit_id": uuid.uuid4().hex[:12],
        "user_id": user["user_id"],
        "name": kit.name.strip()[:80],
        "character_bible": kit.character_bible.dict() if kit.character_bible else {},
        "character_image_url": kit.character_image_url,
        "scene_image_url": kit.scene_image_url,
        "seed": kit.seed,
        "style": kit.style,
        "aspect_ratio": kit.aspect_ratio,
        "notes": kit.notes[:500],
        "created_at": now,
        "updated_at": now,
    }
    await _db.brand_kits.insert_one(doc)
    return {k: v for k, v in doc.items() if k != "_id"}


@router.put("/brand-kits/{kit_id}")
async def update_brand_kit(kit_id: str, kit: BrandKitInput, request: Request):
    user = await get_user(request)
    existing = await _db.brand_kits.find_one(
        {"kit_id": kit_id, "user_id": user["user_id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Brand kit not found")
    update = {
        "name": kit.name.strip()[:80],
        "character_bible": kit.character_bible.dict() if kit.character_bible else {},
        "character_image_url": kit.character_image_url,
        "scene_image_url": kit.scene_image_url,
        "seed": kit.seed,
        "style": kit.style,
        "aspect_ratio": kit.aspect_ratio,
        "notes": kit.notes[:500],
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await _db.brand_kits.update_one(
        {"kit_id": kit_id, "user_id": user["user_id"]},
        {"$set": update},
    )
    return {**existing, **update}


@router.delete("/brand-kits/{kit_id}")
async def delete_brand_kit(kit_id: str, request: Request):
    user = await get_user(request)
    res = await _db.brand_kits.delete_one(
        {"kit_id": kit_id, "user_id": user["user_id"]}
    )
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Brand kit not found")
    return {"deleted": True, "kit_id": kit_id}
