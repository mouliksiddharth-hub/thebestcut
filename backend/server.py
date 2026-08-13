from fastapi import FastAPI, APIRouter, HTTPException, Request, Response, Depends, UploadFile, File, Form, BackgroundTasks
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import uuid
import asyncio
import httpx
import shutil
import base64
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr, ConfigDict
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone, timedelta
from llm_shim import LlmChat, UserMessage, ImageContent
import razorpay

ROOT_DIR = Path(__file__).parent
UPLOADS_DIR = ROOT_DIR / "uploads"
UPLOADS_DIR.mkdir(exist_ok=True)
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Admin emails — bypass credit checks
ADMIN_EMAILS = os.environ.get("ADMIN_EMAILS", "moulik.siddharth@gmail.com").split(",")

# Razorpay setup
RAZORPAY_KEY_ID = os.environ.get('RAZORPAY_KEY_ID')
RAZORPAY_KEY_SECRET = os.environ.get('RAZORPAY_KEY_SECRET')
razorpay_client = razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))

# LLM key for image analysis
GEMINI_API_KEY = os.environ.get('GEMINI_API_KEY', '')
# Kept for backward compatibility within this file & agency_routes init signature
LLM_API_KEY = GEMINI_API_KEY

# Create the main app
app = FastAPI(title="TheBestCut API", version="1.0.0")

# Rate limiter — protects public abuse-prone endpoints (contact form,
# Done-For-You lead intake). Key is client IP; when running behind an
# ingress, `Request.client.host` resolves to the proxy so we prefer
# X-Forwarded-For / X-Real-IP when present.
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

def _rate_key(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        return xff.split(",")[0].strip()
    return request.headers.get("x-real-ip") or get_remote_address(request)

limiter = Limiter(key_func=_rate_key)
app.state.limiter = limiter

@app.exception_handler(RateLimitExceeded)
async def _rate_limit_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=429,
        content={
            "detail": "Too many submissions from this network — please wait a minute and try again.",
        },
    )

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Import and init agency routes
from agency_routes import router as agency_router, init as agency_init
agency_init(db, LLM_API_KEY, UPLOADS_DIR)
api_router.include_router(agency_router)

# Import and init generator routes
from generator_routes import router as generator_router, init as generator_init
generator_init(db, UPLOADS_DIR)
api_router.include_router(generator_router)

# Import and init auth routes
from auth_routes import router as auth_router, init as auth_init
auth_init(db, None)  # require_auth set after definition below
api_router.include_router(auth_router)

# Import and init payment routes
from payment_routes import router as payment_router, init as payment_init
payment_init(db, None, razorpay_client, RAZORPAY_KEY_ID, None)  # set after definitions below
api_router.include_router(payment_router)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ============ MODELS ============

class User(BaseModel):
    model_config = ConfigDict(extra="ignore")
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None
    tier: str = "starter"
    credits_remaining: int = 0
    is_admin: bool = False
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class UserSession(BaseModel):
    model_config = ConfigDict(extra="ignore")
    session_id: str
    user_id: str
    session_token: str
    expires_at: datetime
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class Template(BaseModel):
    model_config = ConfigDict(extra="ignore")
    template_id: str
    name: str
    description: str
    example_video_url: str
    example_thumbnail_url: str
    is_live: bool = True
    phase: int = 1
    best_for: str = ""

class Generation(BaseModel):
    model_config = ConfigDict(extra="ignore")
    generation_id: str
    user_id: str
    template_id: str
    status: str = "queued"  # queued, processing, completed, failed, expired
    input_data: Dict[str, Any] = {}
    output_url: Optional[str] = None
    thumbnail_url: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    expires_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc) + timedelta(days=7))
    progress: int = 0

class PaymentTransaction(BaseModel):
    model_config = ConfigDict(extra="ignore")
    transaction_id: str
    user_id: Optional[str] = None
    session_id: str
    amount: float
    currency: str = "inr"
    package_id: str
    status: str = "pending"
    payment_status: str = "pending"
    metadata: Dict[str, Any] = {}
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

# ============ REQUEST/RESPONSE MODELS ============

class GenerationCreateRequest(BaseModel):
    template_id: str
    input_data: Dict[str, Any]

class ValidateUrlRequest(BaseModel):
    url: str
    check_type: str  # "product" or "logo"

# ============ PRICING PACKAGES ============

PRICING_PACKAGES = {
    "starter": {"name": "Starter", "subtitle": "Pay as you go", "price": 2999, "currency": "inr", "credits": 1000, "videos_per_month": 1, "watermark": False, "priority_queue": False, "library_days": 7},
    "subscription": {"name": "Subscription", "subtitle": "Monthly plan", "price": 9999, "currency": "inr", "credits": 5000, "videos_per_month": 5, "watermark": False, "priority_queue": True, "library_days": 30}
}

# ============ SAMPLE VIDEO DATA ============

SAMPLE_VIDEOS = [
    {
        "id": "sample_1",
        "template": "Skincare Product Promo",
        "industry": "Skincare / D2C",
        "video_url": "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
        "thumbnail_url": "https://images.unsplash.com/photo-1762535120786-76238d9eeb0d?w=400"
    },
    {
        "id": "sample_2",
        "template": "Brand Awareness",
        "industry": "Matrimonial / Platform",
        "video_url": "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
        "thumbnail_url": "https://images.pexels.com/photos/8117901/pexels-photo-8117901.jpeg?w=400"
    },
    {
        "id": "sample_3",
        "template": "Skincare Product Promo",
        "industry": "Consumer Electronics",
        "video_url": "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4",
        "thumbnail_url": "https://images.unsplash.com/photo-1639426191907-ecbec8568bcb?w=400"
    },
    {
        "id": "sample_4",
        "template": "Brand Awareness",
        "industry": "SaaS / App",
        "video_url": "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4",
        "thumbnail_url": "https://images.pexels.com/photos/8360497/pexels-photo-8360497.jpeg?w=400"
    }
]

# ============ TEMPLATES DATA ============

TEMPLATES = [
    {
        "template_id": "ugc_with_product",
        "name": "Skincare Product Promo",
        "description": "UGC-style video featuring a physical product on screen",
        "example_video_url": "https://res.cloudinary.com/dn7rqid7o/video/upload/v1777964599/template-previews/skincare_promo_v1.mp4",
        "example_thumbnail_url": "https://res.cloudinary.com/dn7rqid7o/video/upload/so_1,w_400,c_fill,q_auto,f_jpg/v1777964599/template-previews/skincare_promo_v1.jpg",
        "is_live": True,
        "phase": 1,
        "best_for": "E-commerce, D2C, consumer goods",
        "credits_cost": 1500,
        "category": "done_for_you"
    },
    {
        "template_id": "ugc_without_product",
        "name": "Brand Awareness",
        "description": "UGC-style video focused on the offer, emotion or message",
        "example_video_url": "https://res.cloudinary.com/dn7rqid7o/video/upload/v1778408970/template-previews/brand_awareness_v2.mp4",
        "example_thumbnail_url": "https://res.cloudinary.com/dn7rqid7o/video/upload/so_1,w_400,c_fill,q_auto,f_jpg/v1778408970/template-previews/brand_awareness_v2.jpg",
        "is_live": True,
        "phase": 1,
        "best_for": "Platforms, apps, services",
        "duration_seconds": 15,
        "duration_locked": True,
        "credits_cost": 1000
    },
    {
        "template_id": "boss_talkies",
        "name": "Boss Talkies",
        "description": "Founder/exec talking-head video with your voice, logo and brand styling — generated from a single take.",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": True,
        "phase": 1,
        "best_for": "Founders, execs, thought leaders",
        "category": "self_serve",
        "duration_seconds": 60,
        "credits_cost": 1500,
        "route": "/create/boss-talkies"
    },
    {
        "template_id": "script_generator",
        "name": "Script Generator",
        "description": "AI-powered ad scripts — choose platform, tone, hook style. Get conversion-optimized copy in seconds.",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": True,
        "phase": 1,
        "best_for": "All platforms, any ad format",
        "route": "/script-generator"
    },
    {
        "template_id": "character_generator",
        "name": "Character Generator",
        "description": "Create hyper-realistic brand characters. 4 variations: Talking Head, Studio, Cinematic, Casual.",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": True,
        "phase": 1,
        "best_for": "Brand identity, UGC, avatars",
        "route": "/character-generator"
    },
    {
        "template_id": "storyboard_maker",
        "name": "Storyboard Maker",
        "description": "From script to visual storyboard. AI generates each panel with character consistency.",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": True,
        "phase": 1,
        "best_for": "Pre-production, client pitches",
        "route": "/storyboard-maker"
    },
    {
        "template_id": "testimonial_reel",
        "name": "Testimonial Reel",
        "description": "Social proof video ads featuring customer testimonials and reviews",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": False,
        "phase": 2,
        "best_for": "Social proof ads"
    },
    {
        "template_id": "brand_story",
        "name": "Brand Story",
        "description": "Origin narrative video that tells your brand's story in a compelling way",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": False,
        "phase": 2,
        "best_for": "Brand identity, awareness"
    },
    {
        "template_id": "product_showcase",
        "name": "Product Showcase",
        "description": "Hero product shots with cinematic framing and lighting",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": False,
        "phase": 2,
        "best_for": "Premium products, launches"
    },
    {
        "template_id": "comparison_ad",
        "name": "Comparison Ad",
        "description": "Before vs after comparison videos that highlight product benefits",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": False,
        "phase": 2,
        "best_for": "Before vs after"
    },
    {
        "template_id": "tutorial_style",
        "name": "Tutorial Style",
        "description": "How-to content videos that educate and convert",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": False,
        "phase": 2,
        "best_for": "How-to content"
    },
    {
        "template_id": "cinematic_promo",
        "name": "Cinematic Promo",
        "description": "High-end brand film with cinematic production quality",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": True,
        "phase": 2,
        "best_for": "High-end brand film",
        "category": "done_for_you"
    },
    {
        "template_id": "app_demo_walk",
        "name": "App Demo Walk",
        "description": "Feature highlight videos for apps and software products",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": False,
        "phase": 2,
        "best_for": "Feature highlights"
    },
    {
        "template_id": "event_teaser",
        "name": "Event Teaser",
        "description": "Launch and hype videos for events, releases and announcements",
        "example_video_url": "",
        "example_thumbnail_url": "",
        "is_live": False,
        "phase": 2,
        "best_for": "Launch & hype"
    }
]

# ============ HELPER FUNCTIONS ============

async def get_current_user(request: Request) -> Optional[User]:
    """Get current user from session token in cookie or header"""
    session_token = request.cookies.get("session_token")
    if not session_token:
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            session_token = auth_header.split(" ")[1]
    
    if not session_token:
        return None
    
    session = await db.user_sessions.find_one({"session_token": session_token}, {"_id": 0})
    if not session:
        return None
    
    # Check expiry
    expires_at = session.get("expires_at")
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        return None
    
    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user:
        return None
    
    return User(**user)

async def require_auth(request: Request) -> User:
    """Require authenticated user"""
    user = await get_current_user(request)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user

# Wire require_auth into sub-routers now that it's defined
import auth_routes
import payment_routes
auth_routes.require_auth = require_auth
payment_routes.require_auth = require_auth
payment_routes.PRICING_PACKAGES = PRICING_PACKAGES

async def send_ops_email(subject: str, html: str, text_preview: str = "", reply_to: Optional[str] = None):
    """Send an ops notification email to OPS_EMAIL.

    Replaces the old Slack-webhook fan-out. Non-blocking (`asyncio.to_thread`)
    so the FastAPI event loop stays responsive. Best-effort: never raises,
    logs on failure. Skips cleanly if RESEND_API_KEY is unset.

    When `reply_to` is set (e.g. the customer's email from a contact form),
    hitting Reply in Gmail routes the response directly to that address
    instead of Resend's shared inbox — so ops can reply to prospects in one
    tap without copy-pasting addresses.
    """
    api_key = os.environ.get("RESEND_API_KEY", "")
    ops_to = os.environ.get("OPS_EMAIL", "moulik.siddharth@gmail.com")
    sender = os.environ.get("SENDER_EMAIL", "onboarding@resend.dev")
    if not api_key:
        logger.warning("RESEND_API_KEY not set — ops notification skipped")
        return
    try:
        import resend as _resend
        _resend.api_key = api_key
        params = {
            "from": f"The Best Cut Ops <{sender}>",
            "to": [ops_to],
            "subject": subject,
            "html": html,
        }
        if text_preview:
            params["text"] = text_preview
        # Attach reply_to only when it looks like a real address — avoids
        # sending an empty string that some SMTP relays reject.
        if reply_to and "@" in reply_to and "." in reply_to.split("@")[-1]:
            params["reply_to"] = reply_to
        await asyncio.to_thread(_resend.Emails.send, params)
    except Exception as e:
        logger.error(f"Ops email notification error: {e}")


def _email_row(label: str, value: str) -> str:
    """Single label/value row for the ops-email HTML tables."""
    return (
        f'<tr><td style="padding:6px 10px 6px 0;color:#666;font-size:13px;'
        f'vertical-align:top;width:120px;">{label}</td>'
        f'<td style="padding:6px 0;color:#111;font-size:14px;">{value}</td></tr>'
    )


def _email_shell(title: str, inner_html: str) -> str:
    """Wrap ops-email content in a table-based shell for maximum client support."""
    return f"""\
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;background:#f5f3ee;padding:32px 12px;">
  <table cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.06);">
    <tr><td style="padding:20px 24px;background:#141414;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#E63946;font-weight:700;">The Best Cut</div>
      <div style="font-size:20px;font-weight:700;margin-top:4px;">{title}</div>
    </td></tr>
    <tr><td style="padding:24px;color:#141414;">
      {inner_html}
    </td></tr>
    <tr><td style="padding:14px 24px;background:#fafafa;color:#999;font-size:11px;">
      Sent from thebestcut.com · <a href="https://thebestcut.com" style="color:#999;text-decoration:underline;">thebestcut.com</a>
    </td></tr>
  </table>
</div>"""

async def simulate_video_generation(generation_id: str, user_email: str):
    """Simulate video generation process — fires webhook to n8n if configured, otherwise mocks progress"""
    
    # Get the generation details
    gen = await db.generations.find_one({"generation_id": generation_id}, {"_id": 0})
    if not gen:
        return
    
    template_id = gen.get("template_id", "")
    input_data = gen.get("input_data", {})
    
    # N8N webhook URLs — configure these in .env or set them here
    n8n_webhooks = {
        "ugc_with_product": os.environ.get("N8N_WEBHOOK_UGC_WITH_PRODUCT", ""),
        "ugc_without_product": os.environ.get("N8N_WEBHOOK_UGC_WITHOUT_PRODUCT", ""),
        "boss_talkies": os.environ.get(
            "N8N_WEBHOOK_BOSS_TALKIES",
            "https://n8n-production-cb0b9.up.railway.app/webhook/boss-talkies-v3",
        ),
    }
    
    webhook_url = n8n_webhooks.get(template_id, "")
    
    if webhook_url:
        # Fire webhook to n8n with all form data + callback URL
        await db.generations.update_one(
            {"generation_id": generation_id},
            {"$set": {"status": "processing", "progress": 10}}
        )
        
        callback_url = os.environ.get("CALLBACK_BASE_URL", "")
        if not callback_url:
            # Fallback — will be set via .env in production
            callback_url = f"https://thebestcut.com/api/webhook/n8n/{generation_id}"
        else:
            callback_url = f"{callback_url}/api/webhook/n8n/{generation_id}"
        
        payload = {
            "generation_id": generation_id,
            "template_id": template_id,
            "callback_url": callback_url,
            **input_data
        }

        # For Boss Talkies returning users: auto-inject the saved voice id so
        # the pipeline can skip the (slow + expensive) voice-cloning step.
        if template_id == "boss_talkies" and not payload.get("existing_voice_id"):
            user_row = await db.users.find_one({"user_id": gen["user_id"]}, {"_id": 0})
            saved_voice = (user_row or {}).get("boss_talkies_voice_id")
            if saved_voice:
                payload["existing_voice_id"] = saved_voice
                logger.info(f"Boss Talkies: reusing saved voice {saved_voice} for {gen['user_id']}")
        
        # Convert locally-hosted assets to publicly accessible URLs by
        # uploading to Cloudinary so the n8n pipeline can fetch them.
        # Field allowlist covers every template that ships uploads through us.
        image_fields = ["logo_url", "product_image_url", "user_logo_url"]
        video_fields = ["user_video_url"]
        audio_fields = ["user_audio_url", "clone_sample_url"]

        async def _upload_to_cloudinary(field: str, resource_type: str, folder: str):
            url = payload.get(field, "")
            if not url or "/api/uploads/" not in url:
                return
            filename = url.split("/api/uploads/")[-1]
            filepath = UPLOADS_DIR / filename
            if not filepath.exists():
                return
            try:
                with open(filepath, "rb") as f:
                    file_bytes = f.read()
                import io
                files = {"file": (filename, io.BytesIO(file_bytes))}
                form_data = {"upload_preset": "shaadi", "folder": folder}
                async with httpx.AsyncClient(timeout=120.0) as cl:
                    cloud_resp = await cl.post(
                        f"https://api.cloudinary.com/v1_1/dn7rqid7o/{resource_type}/upload",
                        files=files, data=form_data,
                    )
                    if cloud_resp.status_code == 200:
                        cloud_url = cloud_resp.json().get("secure_url", "")
                        if cloud_url:
                            payload[field] = cloud_url
                            logger.info(f"Uploaded {field} to Cloudinary ({resource_type}): {cloud_url}")
                    else:
                        logger.warning(f"Cloudinary upload failed for {field}: {cloud_resp.text[:200]}")
            except Exception as e:
                logger.warning(f"Failed to upload {field} to Cloudinary: {e}")

        for f in image_fields:
            await _upload_to_cloudinary(f, "image", "brand-logos" if "logo" in f else "product-images")
        for f in video_fields:
            await _upload_to_cloudinary(f, "video", "user-videos")
        for f in audio_fields:
            # Cloudinary 'video' resource_type also accepts audio files.
            await _upload_to_cloudinary(f, "video", "user-audio")
        
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(webhook_url, json=payload)
                logger.info(f"n8n webhook fired for {generation_id}: status {resp.status_code}")
        except Exception as e:
            logger.error(f"n8n webhook failed for {generation_id}: {e}")
            # Mark as failed if webhook can't be reached
            await db.generations.update_one(
                {"generation_id": generation_id},
                {"$set": {"status": "failed", "error_message": f"Pipeline unreachable: {str(e)}"}}
            )
        # n8n will call back to /api/webhook/n8n/{generation_id} when done
        return
    
    # ---- MOCK MODE (no webhook configured) ----
    await db.generations.update_one(
        {"generation_id": generation_id},
        {"$set": {"status": "processing", "progress": 10}}
    )
    
    for progress in [25, 50, 75, 90]:
        await asyncio.sleep(2)
        await db.generations.update_one(
            {"generation_id": generation_id},
            {"$set": {"progress": progress}}
        )
    
    mock_output_url = "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4"
    mock_thumbnail = "https://images.unsplash.com/photo-1762535120786-76238d9eeb0d?w=400"
    
    await db.generations.update_one(
        {"generation_id": generation_id},
        {"$set": {
            "status": "completed",
            "progress": 100,
            "output_url": mock_output_url,
            "thumbnail_url": mock_thumbnail
        }}
    )
    
    await send_ops_email(
        subject=f"✓ Video ready — {user_email}",
        html=_email_shell(
            "Video render complete",
            "<table cellpadding='0' cellspacing='0' border='0' width='100%'>"
            + _email_row("User", user_email)
            + _email_row("Generation", f"<code>{generation_id}</code>")
            + _email_row("Output", f'<a href="{mock_output_url}">{mock_output_url}</a>')
            + "</table>"
        ),
        text_preview=f"Video ready for {user_email} — {mock_output_url}",
        reply_to=user_email,
    )


# ============ N8N WEBHOOK CALLBACK ============

class BossTalkiesAssets(BaseModel):
    logo_url: Optional[str] = None
    video_url: Optional[str] = None
    audio_sample_url: Optional[str] = None
    cloned_voice_id: Optional[str] = None


class N8NWebhookPayload(BaseModel):
    status: str  # "complete" or "failed"
    video_url: Optional[str] = None
    render_id: Optional[str] = None
    snapshot_url: Optional[str] = None
    error_message: Optional[str] = None
    # Boss Talkies returns these so we can skip re-cloning on the next run.
    user_assets: Optional[BossTalkiesAssets] = None
    metadata: Optional[Dict[str, Any]] = None


@api_router.post("/webhook/n8n/{generation_id}")
async def n8n_webhook_callback(generation_id: str, payload: N8NWebhookPayload):
    """Callback endpoint for n8n to report video generation results"""
    
    gen = await db.generations.find_one({"generation_id": generation_id}, {"_id": 0})
    if not gen:
        raise HTTPException(status_code=404, detail="Generation not found")
    
    if payload.status == "complete" and payload.video_url:
        update_doc: Dict[str, Any] = {
            "status": "completed",
            "progress": 100,
            "output_url": payload.video_url,
            "thumbnail_url": payload.snapshot_url,
            "render_id": payload.render_id,
        }
        if payload.metadata:
            update_doc["pipeline_metadata"] = payload.metadata
        if payload.user_assets:
            update_doc["user_assets"] = payload.user_assets.dict(exclude_none=True)

        await db.generations.update_one(
            {"generation_id": generation_id},
            {"$set": update_doc}
        )

        # Boss Talkies: persist the cloned voice + reusable asset URLs on the
        # user record so their next generation can skip the voice-cloning step.
        if gen.get("template_id") == "boss_talkies" and payload.user_assets:
            assets = payload.user_assets
            user_update: Dict[str, Any] = {}
            if assets.cloned_voice_id:
                user_update["boss_talkies_voice_id"] = assets.cloned_voice_id
            if assets.audio_sample_url:
                user_update["boss_talkies_audio_sample_url"] = assets.audio_sample_url
            if assets.logo_url:
                user_update["boss_talkies_logo_url"] = assets.logo_url
            if assets.video_url:
                user_update["boss_talkies_video_url"] = assets.video_url
            if user_update:
                user_update["boss_talkies_updated_at"] = datetime.now(timezone.utc).isoformat()
                await db.users.update_one(
                    {"user_id": gen["user_id"]},
                    {"$set": user_update}
                )
                logger.info(f"Saved Boss Talkies voice/assets on user {gen['user_id']}: {list(user_update.keys())}")
        
        # Send completion notification via email
        user = await db.users.find_one({"user_id": gen["user_id"]}, {"_id": 0})
        if user:
            await send_ops_email(
                subject=f"✓ Video ready — {user['email']}",
                html=_email_shell(
                    "Video render complete",
                    "<table cellpadding='0' cellspacing='0' border='0' width='100%'>"
                    + _email_row("User", user["email"])
                    + _email_row("Generation", f"<code>{generation_id}</code>")
                    + _email_row("Output", f'<a href="{payload.video_url}">{payload.video_url}</a>')
                    + "</table>"
                ),
                text_preview=f"Video ready for {user['email']} — {payload.video_url}",
                reply_to=user["email"],
            )
    else:
        await db.generations.update_one(
            {"generation_id": generation_id},
            {"$set": {
                "status": "failed",
                "progress": 0,
                "error_message": payload.error_message or "Video generation failed"
            }}
        )
    
    return {"received": True, "generation_id": generation_id}

# ============ AUTH ROUTES (moved to auth_routes.py) ============

# ============ TEMPLATE ROUTES ============

@api_router.get("/templates")
async def get_templates():
    """Get all templates"""
    return TEMPLATES

@api_router.get("/templates/{template_id}")
async def get_template(template_id: str):
    """Get single template"""
    for template in TEMPLATES:
        if template["template_id"] == template_id:
            return template
    raise HTTPException(status_code=404, detail="Template not found")

# ============ SAMPLE VIDEOS ROUTES ============

@api_router.get("/samples")
async def get_sample_videos():
    """Get sample videos for landing page"""
    return SAMPLE_VIDEOS


# ============ TEMPLATE REQUEST ("Request This" / Done-For-You intake) ============

class TemplateRequestPayload(BaseModel):
    template_id: str
    template_label: Optional[str] = ""
    name: str
    email: str
    brand: Optional[str] = ""
    brief: str
    # Free-form context — surface (landing/templates), referrer, anything the
    # frontend wants to ship along with the lead.
    source: Optional[str] = "templates_page"
    # Honeypot: real form clients leave this empty; naive bots fill every field.
    # If non-empty we silently 200 so the bot logs a "delivered" and stops.
    website: Optional[str] = ""

@api_router.post("/template-requests")
@limiter.limit("5/minute;20/hour")
async def create_template_request(payload: TemplateRequestPayload, request: Request):
    """Done-For-You lead intake: persist the request and send an ops email."""
    # Honeypot: silently succeed so the bot moves on.
    if (payload.website or "").strip():
        logger.info(f"Honeypot triggered on /template-requests from IP {_rate_key(request)}")
        return {"request_id": "hp_" + uuid.uuid4().hex[:10], "ok": True}

    name = (payload.name or "").strip()
    email = (payload.email or "").strip()
    brief = (payload.brief or "").strip()
    if not name or not email or not brief:
        raise HTTPException(status_code=400, detail="name, email and brief are required")
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Enter a valid email")

    # Best-effort: attach the logged-in user if a session is present, but the
    # endpoint stays open so anonymous landing-page visitors can request too.
    user = None
    try:
        user = await get_current_user(request)
    except Exception:
        pass

    request_id = f"treq_{uuid.uuid4().hex[:12]}"
    doc = {
        "request_id": request_id,
        "template_id": payload.template_id,
        "template_label": payload.template_label or payload.template_id,
        "name": name,
        "email": email,
        "brand": (payload.brand or "").strip(),
        "brief": brief,
        "source": payload.source or "templates_page",
        "user_id": user.user_id if user else None,
        "user_email": user.email if user else None,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "status": "new",
    }
    await db.template_requests.insert_one(doc)

    # Fire ops email (best-effort — never blocks the response)
    try:
        brief_html = brief[:500].replace("\n", "<br>")
        await send_ops_email(
            subject=f"Done-For-You request: {doc['template_label']}",
            html=_email_shell(
                "New Done-For-You request",
                "<table cellpadding='0' cellspacing='0' border='0' width='100%'>"
                + _email_row("Template", f"{doc['template_label']} (<code>{doc['template_id']}</code>)")
                + _email_row("From", f"{name} &lt;<a href='mailto:{email}'>{email}</a>&gt;")
                + _email_row("Brand", doc["brand"] or "—")
                + _email_row("Source", doc["source"])
                + _email_row("Auth", "authed user" if user else "anonymous visitor")
                + _email_row("Request ID", f"<code>{request_id}</code>")
                + "</table>"
                + f"<div style='margin-top:16px;padding:14px 16px;background:#faf9f6;border-left:3px solid #E63946;border-radius:6px;'><div style='color:#666;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;font-weight:600;margin-bottom:8px;'>Brief</div><div style='color:#111;font-size:14px;line-height:1.5;'>{brief_html}</div></div>"
            ),
            text_preview=f"Done-For-You request from {name} <{email}> — {doc['template_label']}",
            reply_to=email,
        )
    except Exception as e:
        logger.error(f"Ops email notify on template request failed: {e}")

    return {"request_id": request_id, "ok": True}


# ─── Admin inbox: list + update template requests ───

async def _require_admin(request: Request) -> User:
    user = await require_auth(request)
    if user.email not in ADMIN_EMAILS:
        raise HTTPException(status_code=403, detail="Admin only")
    return user

@api_router.get("/admin/template-requests")
async def list_template_requests(request: Request, status: Optional[str] = None, limit: int = 200):
    """Admin: list every Done-For-You lead, optionally filtered by status."""
    await _require_admin(request)
    q: dict = {}
    if status and status != "all":
        q["status"] = status
    docs = await db.template_requests.find(q, {"_id": 0}).sort("created_at", -1).to_list(min(max(limit, 1), 500))
    # status counts for the filter bar
    pipeline = [{"$group": {"_id": "$status", "n": {"$sum": 1}}}]
    counts_raw = await db.template_requests.aggregate(pipeline).to_list(50)
    counts = {row["_id"]: row["n"] for row in counts_raw if row.get("_id")}
    total = sum(counts.values())
    return {"items": docs, "counts": counts, "total": total}

class UpdateTemplateRequestPayload(BaseModel):
    status: Optional[str] = None  # new | replied | closed
    internal_note: Optional[str] = None

@api_router.put("/admin/template-requests/{request_id}")
async def update_template_request(request_id: str, payload: UpdateTemplateRequestPayload, request: Request):
    """Admin: update a lead's status or internal note."""
    user = await _require_admin(request)
    existing = await db.template_requests.find_one({"request_id": request_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Not found")
    updates: dict = {"updated_at": datetime.now(timezone.utc).isoformat(), "updated_by": user.email}
    if payload.status is not None:
        if payload.status not in ("new", "replied", "closed"):
            raise HTTPException(status_code=400, detail="status must be one of new|replied|closed")
        updates["status"] = payload.status
    if payload.internal_note is not None:
        updates["internal_note"] = payload.internal_note.strip()
    await db.template_requests.update_one({"request_id": request_id}, {"$set": updates})
    return await db.template_requests.find_one({"request_id": request_id}, {"_id": 0})


@api_router.get("/me/boss-talkies-profile")
async def boss_talkies_profile(request: Request):
    """Returns whether the logged-in user has a saved Boss Talkies voice/assets.

    Drives the "Reuse my cloned voice" affordance on the form so returning
    users can skip uploading a voice sample.
    """
    user = await require_auth(request)
    row = await db.users.find_one({"user_id": user.user_id}, {"_id": 0})
    return {
        "has_voice": bool((row or {}).get("boss_talkies_voice_id")),
        "voice_id": (row or {}).get("boss_talkies_voice_id"),
        "audio_sample_url": (row or {}).get("boss_talkies_audio_sample_url"),
        "logo_url": (row or {}).get("boss_talkies_logo_url"),
        "last_video_url": (row or {}).get("boss_talkies_video_url"),
    }


# ============ GENERATION ROUTES ============

@api_router.post("/generations")
async def create_generation(
    request: Request,
    gen_request: GenerationCreateRequest,
    background_tasks: BackgroundTasks
):
    """Create a new video generation"""
    user = await require_auth(request)

    # Validate template (resolve cost FROM the template, not a hardcoded value —
    # different templates run for different durations and price accordingly).
    template = None
    for t in TEMPLATES:
        if t["template_id"] == gen_request.template_id:
            template = t
            break

    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    if not template["is_live"]:
        raise HTTPException(status_code=400, detail="Template not available yet")

    cost = int(template.get("credits_cost", 1000))

    # ── Boss Talkies — tiered pricing by video length ──
    # The form uploads a portrait MP4 (30–60s) and reads its duration via
    # `<video>.duration` in the browser; we charge ≤30s = 1,500cr,
    # 30s < d ≤ 60s = 3,000cr. Reject lengths outside the supported range
    # so users can't submit a 5-minute file and get the cheap rate.
    if gen_request.template_id == "boss_talkies":
        dur = gen_request.input_data.get("video_duration") if gen_request.input_data else None
        if dur is None:
            raise HTTPException(
                status_code=400,
                detail="Video duration missing — please re-upload the talking-head video."
            )
        try:
            dur_f = float(dur)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Invalid video_duration.")
        if dur_f < 5:
            raise HTTPException(
                status_code=400,
                detail="Video is too short. Boss Talkies needs at least 5 seconds of footage."
            )
        if dur_f > 65:
            raise HTTPException(
                status_code=400,
                detail=f"Video is {int(dur_f)}s — Boss Talkies caps at 60 seconds. Trim and re-upload."
            )
        cost = 1500 if dur_f <= 30 else 3000

    # Check credits (admins bypass)
    is_admin = user.email in ADMIN_EMAILS
    if not is_admin and user.credits_remaining < cost:
        raise HTTPException(
            status_code=402,
            detail=f"Not enough credits. This video costs {cost} credits and you have {user.credits_remaining}."
        )

    # Create generation
    generation_id = f"gen_{uuid.uuid4().hex[:12]}"
    generation_doc = {
        "generation_id": generation_id,
        "user_id": user.user_id,
        "template_id": gen_request.template_id,
        "status": "queued",
        "input_data": gen_request.input_data,
        "output_url": None,
        "thumbnail_url": None,
        "progress": 0,
        "credits_charged": cost,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
    }
    await db.generations.insert_one(generation_doc)

    # Deduct credits (skip for admins)
    if not is_admin:
        await db.users.update_one(
            {"user_id": user.user_id},
            {"$inc": {"credits_remaining": -cost}}
        )
    
    # Start background generation (simulated)
    background_tasks.add_task(simulate_video_generation, generation_id, user.email)
    
    return {"generation_id": generation_id, "status": "queued"}

@api_router.get("/generations")
async def get_generations(request: Request):
    """Get user's generations"""
    user = await require_auth(request)
    
    generations = await db.generations.find(
        {"user_id": user.user_id},
        {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    
    return generations

@api_router.get("/generations/{generation_id}")
async def get_generation(generation_id: str, request: Request):
    """Get single generation"""
    user = await require_auth(request)
    
    generation = await db.generations.find_one(
        {"generation_id": generation_id, "user_id": user.user_id},
        {"_id": 0}
    )
    
    if not generation:
        raise HTTPException(status_code=404, detail="Generation not found")
    
    return generation

@api_router.delete("/generations/{generation_id}")
async def delete_generation(generation_id: str, request: Request):
    """Delete a generation"""
    user = await require_auth(request)
    
    result = await db.generations.delete_one(
        {"generation_id": generation_id, "user_id": user.user_id}
    )
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Generation not found")
    
    return {"message": "Generation deleted"}

@api_router.post("/generations/{generation_id}/regenerate")
async def regenerate_video(
    generation_id: str,
    request: Request,
    background_tasks: BackgroundTasks
):
    """Regenerate a video with same inputs"""
    user = await require_auth(request)

    # Get original generation
    original = await db.generations.find_one(
        {"generation_id": generation_id, "user_id": user.user_id},
        {"_id": 0}
    )

    if not original:
        raise HTTPException(status_code=404, detail="Generation not found")

    # Resolve cost from the original's template (per-template pricing).
    template = next((t for t in TEMPLATES if t["template_id"] == original["template_id"]), None)
    cost = int(template.get("credits_cost", 1000)) if template else 1000

    # Check credits (admins bypass)
    is_admin = user.email in ADMIN_EMAILS
    if not is_admin and user.credits_remaining < cost:
        raise HTTPException(
            status_code=402,
            detail=f"Not enough credits. Regenerating this video costs {cost} credits and you have {user.credits_remaining}."
        )

    # Create new generation
    new_generation_id = f"gen_{uuid.uuid4().hex[:12]}"
    generation_doc = {
        "generation_id": new_generation_id,
        "user_id": user.user_id,
        "template_id": original["template_id"],
        "status": "queued",
        "input_data": original["input_data"],
        "output_url": None,
        "thumbnail_url": None,
        "progress": 0,
        "credits_charged": cost,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
    }
    await db.generations.insert_one(generation_doc)

    # Deduct credits (skip for admins)
    if not is_admin:
        await db.users.update_one(
            {"user_id": user.user_id},
            {"$inc": {"credits_remaining": -cost}}
        )
    
    # Start background generation
    background_tasks.add_task(simulate_video_generation, new_generation_id, user.email)
    
    return {"generation_id": new_generation_id, "status": "queued"}

# ============ MEDIA LIBRARY ROUTES ============

@api_router.get("/library")
async def get_library(request: Request):
    """Get user's media library (completed generations)"""
    user = await require_auth(request)
    
    # Get completed generations that haven't expired
    generations = await db.generations.find(
        {
            "user_id": user.user_id,
            "status": "completed"
        },
        {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    
    # Calculate days until expiry
    for gen in generations:
        expires_at = gen.get("expires_at")
        if isinstance(expires_at, str):
            expires_at = datetime.fromisoformat(expires_at)
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        
        days_left = (expires_at - datetime.now(timezone.utc)).days
        gen["days_until_expiry"] = max(0, days_left)
    
    return generations

# ============ PRICING & PAYMENT ROUTES (moved to payment_routes.py) ============

# ============ USER ACCOUNT ROUTES ============

@api_router.get("/account")
async def get_account(request: Request):
    """Get user account details"""
    user = await require_auth(request)
    
    # Get generation count
    total_generations = await db.generations.count_documents({"user_id": user.user_id})
    
    return {
        **user.model_dump(),
        "total_generations": total_generations,
        "package": PRICING_PACKAGES.get(user.tier, PRICING_PACKAGES["starter"])
    }

@api_router.put("/account")
async def update_account(request: Request, name: str = None):
    """Update user account"""
    user = await require_auth(request)
    
    update_data = {}
    if name:
        update_data["name"] = name
    
    if update_data:
        await db.users.update_one(
            {"user_id": user.user_id},
            {"$set": update_data}
        )
    
    updated_user = await db.users.find_one({"user_id": user.user_id}, {"_id": 0})
    return updated_user

@api_router.delete("/account")
async def delete_account(request: Request):
    """Delete user account"""
    user = await require_auth(request)
    
    # Delete all user data
    await db.generations.delete_many({"user_id": user.user_id})
    await db.user_sessions.delete_many({"user_id": user.user_id})
    await db.payment_transactions.delete_many({"user_id": user.user_id})
    await db.users.delete_one({"user_id": user.user_id})
    
    return {"message": "Account deleted successfully"}

# ============ DASHBOARD STATS ============

@api_router.get("/dashboard/stats")
async def get_dashboard_stats(request: Request):
    """Get dashboard statistics"""
    user = await require_auth(request)
    
    # Get recent generations
    recent_generations = await db.generations.find(
        {"user_id": user.user_id},
        {"_id": 0}
    ).sort("created_at", -1).limit(5).to_list(5)
    
    # Get stats
    total_generations = await db.generations.count_documents({"user_id": user.user_id})
    completed_count = await db.generations.count_documents(
        {"user_id": user.user_id, "status": "completed"}
    )
    processing_count = await db.generations.count_documents(
        {"user_id": user.user_id, "status": {"$in": ["queued", "processing"]}}
    )
    
    package = PRICING_PACKAGES.get(user.tier, PRICING_PACKAGES["starter"])
    
    return {
        "recent_generations": recent_generations,
        "total_generations": total_generations,
        "completed_count": completed_count,
        "processing_count": processing_count,
        "credits_remaining": user.credits_remaining,
        "credits_total": package["videos_per_month"],
        "tier": user.tier,
        "package": package
    }

# ============ FILE UPLOAD WITH QUALITY CHECK ============

PRODUCT_IMAGE_SYSTEM_PROMPT = (
    "You are an image quality checker for a professional video ad platform. "
    "Determine if this image is a suitable PRODUCT PHOTO for use in a video ad. "
    "ACCEPT if: The image shows a single physical product (bottle, jar, box, tube, device, clothing item, cosmetic, food item, gadget, etc.) "
    "on a PLAIN or SIMPLE background (white, solid color, gradient, or clean studio backdrop). The product should be clearly visible, well-lit, and in focus. "
    "Multiple angles of the SAME product are also acceptable. "
    "REJECT if: The image contains people or faces, hands holding the product, lifestyle/in-use shots with busy backgrounds, "
    "additional props (flowers, towels, accessories scattered around), text-heavy graphics, screenshots, memes, collages, "
    "landscapes, illustrations/cartoons, extremely blurry or low-resolution photos, or anything that is not a clean product shot on a plain background. "
    "Respond ONLY with JSON: {\"is_valid\": true/false, \"reason\": \"brief explanation\"}"
)

LOGO_SYSTEM_PROMPT = (
    "You are an image quality checker for a video ad platform. "
    "Determine if this image is a valid LOGO suitable for use as a brand logo in a video ad. "
    "ACCEPT if: The image is a logo, brand mark, wordmark, or icon. It should have a TRANSPARENT or SOLID SINGLE-COLOR background. "
    "Clean vector-style graphics, text-based logos, monograms, and brand symbols are all valid. "
    "The logo should be clearly visible, not pixelated, and appropriately sized (not excessively tiny). "
    "REJECT if: The image is a photograph (not a logo), contains a busy/complex background scene, "
    "is a product photo, a selfie, a screenshot, a meme, or anything that is clearly NOT a logo or brand mark. "
    "Also reject if the logo is extremely low quality, pixelated beyond recognition, or has a noisy/complex photographic background behind it. "
    "Respond ONLY with JSON: {\"is_valid\": true/false, \"reason\": \"brief explanation\"}"
)


async def _run_ai_check(system_prompt: str, user_prompt: str, filepath: str) -> dict:
    """Generic AI vision check helper."""
    try:
        with open(filepath, "rb") as f:
            image_bytes = f.read()
        image_b64 = base64.b64encode(image_bytes).decode("utf-8")

        chat = LlmChat(
            api_key=LLM_API_KEY,
            session_id=f"quality_check_{uuid.uuid4().hex[:8]}",
            system_message=system_prompt
        ).with_model("openai", "gpt-4o-mini")

        image_content = ImageContent(image_base64=image_b64)
        user_msg = UserMessage(text=user_prompt, file_contents=[image_content])
        response = await chat.send_message(user_msg)

        import json
        cleaned = response.strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
        result = json.loads(cleaned)
        return {"is_valid": result.get("is_valid", False), "reason": result.get("reason", "")}
    except Exception as e:
        logger.error(f"AI quality check error: {e}")
        return {"is_valid": True, "reason": "Quality check unavailable, allowing upload."}


def _build_file_url(request: Request, filename: str) -> str:
    base_url = str(request.base_url).rstrip('/')
    if base_url.startswith("http://") and "localhost" not in base_url:
        base_url = base_url.replace("http://", "https://", 1)
    return f"{base_url}/api/uploads/{filename}"


@api_router.post("/upload")
async def upload_file(request: Request, file: UploadFile = File(...)):
    """Upload a product image file with AI quality check"""
    allowed_types = ["image/jpeg", "image/jpg", "image/png", "image/webp"]
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Invalid file type. Allowed: JPG, PNG, WebP")

    contents = await file.read()
    if len(contents) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large. Maximum size is 10MB.")

    ext = file.filename.split(".")[-1].lower() if "." in file.filename else "jpg"
    filename = f"{uuid.uuid4().hex}.{ext}"
    filepath = UPLOADS_DIR / filename

    with open(filepath, "wb") as buffer:
        buffer.write(contents)

    quality_result = await _run_ai_check(
        PRODUCT_IMAGE_SYSTEM_PROMPT,
        "Is this a valid product-only image on a plain background with no additional props? Respond with JSON only.",
        str(filepath)
    )

    if not quality_result["is_valid"]:
        filepath.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail=f"Image rejected: {quality_result['reason']}")

    return {"url": _build_file_url(request, filename), "filename": filename}


# Boss Talkies needs raw uploads (logo, video, audio) — no AI quality check, larger size cap.
@api_router.post("/upload/media")
async def upload_media(request: Request, file: UploadFile = File(...), kind: str = "image"):
    """Generic uploader for Boss Talkies form fields.

    `kind` controls validation:
      - image: 10 MB cap, image/* mimetype
      - video: 100 MB cap, video/mp4 only (portrait 9:16 enforced client-side)
      - audio: 25 MB cap, audio/* mimetype
    """
    user = await require_auth(request)  # gate the endpoint behind auth

    if kind == "image":
        allowed = {"image/jpeg", "image/jpg", "image/png", "image/webp", "image/svg+xml"}
        max_mb = 10
    elif kind == "video":
        allowed = {"video/mp4", "video/quicktime"}
        max_mb = 100
    elif kind == "audio":
        allowed = {"audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/ogg", "audio/m4a", "audio/x-m4a", "audio/webm"}
        max_mb = 25
    else:
        raise HTTPException(status_code=400, detail=f"Unknown upload kind: {kind}")

    if file.content_type not in allowed:
        raise HTTPException(status_code=400, detail=f"Invalid {kind} mimetype: {file.content_type}")

    contents = await file.read()
    if len(contents) > max_mb * 1024 * 1024:
        raise HTTPException(status_code=400, detail=f"File too large. Max {max_mb} MB.")

    ext = (file.filename or "").rsplit(".", 1)[-1].lower() if file.filename and "." in file.filename else (
        "mp4" if kind == "video" else "mp3" if kind == "audio" else "jpg"
    )
    filename = f"{uuid.uuid4().hex}.{ext}"
    filepath = UPLOADS_DIR / filename
    with open(filepath, "wb") as buffer:
        buffer.write(contents)

    return {"url": _build_file_url(request, filename), "filename": filename, "kind": kind, "user_id": user.user_id}


@api_router.get("/uploads/{filename}")
async def get_upload(filename: str):
    """Serve uploaded file"""
    filepath = UPLOADS_DIR / filename
    if not filepath.exists():
        raise HTTPException(status_code=404, detail="File not found")
    ext = filename.split(".")[-1].lower()
    content_types = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp", "svg": "image/svg+xml"}
    from fastapi.responses import FileResponse
    return FileResponse(filepath, media_type=content_types.get(ext, "application/octet-stream"))


@api_router.post("/upload/logo")
async def upload_logo(request: Request, file: UploadFile = File(...)):
    """Upload a logo image with AI quality check — PNG or SVG only"""
    allowed_types = ["image/png", "image/svg+xml"]
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Invalid file type. Logos must be PNG or SVG with a transparent background.")

    contents = await file.read()
    if len(contents) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large. Maximum size is 5MB.")

    ext = file.filename.split(".")[-1].lower() if "." in file.filename else "png"
    filename = f"logo_{uuid.uuid4().hex}.{ext}"
    filepath = UPLOADS_DIR / filename

    with open(filepath, "wb") as buffer:
        buffer.write(contents)

    # Skip AI check for SVGs (can't be analyzed as raster images)
    if ext != "svg":
        quality_result = await _run_ai_check(
            LOGO_SYSTEM_PROMPT,
            "Is this a valid logo with a transparent or solid background? Respond with JSON only.",
            str(filepath)
        )
        if not quality_result["is_valid"]:
            filepath.unlink(missing_ok=True)
            raise HTTPException(status_code=422, detail=f"Logo rejected: {quality_result['reason']}")

    return {"url": _build_file_url(request, filename), "filename": filename}


import re


import utils.transport
import utils.session
def _resolve_google_drive_url(url: str) -> str:
    """Convert Google Drive share links to direct download URLs."""
    # File link: https://drive.google.com/file/d/FILE_ID/view?...
    file_match = re.search(r'drive\.google\.com/file/d/([a-zA-Z0-9_-]+)', url)
    if file_match:
        return f"https://drive.google.com/uc?export=download&id={file_match.group(1)}"
    # Open link: https://drive.google.com/open?id=FILE_ID
    open_match = re.search(r'drive\.google\.com/open\?id=([a-zA-Z0-9_-]+)', url)
    if open_match:
        return f"https://drive.google.com/uc?export=download&id={open_match.group(1)}"
    # Already direct: https://drive.google.com/uc?...
    if 'drive.google.com/uc' in url:
        return url
    return url


@api_router.post("/validate-url")
async def validate_image_url(request: Request, body: ValidateUrlRequest):
    """Download an image from URL, run AI quality check, and return hosted URL"""
    if body.check_type not in ("product", "logo"):
        raise HTTPException(status_code=400, detail="check_type must be 'product' or 'logo'")

    # Check for Google Drive folder links (can't download a folder)
    if "drive.google.com/drive/folders" in body.url:
        raise HTTPException(
            status_code=400,
            detail="That's a Google Drive folder link. Please share the direct link to the file instead — open the folder, right-click the file, click 'Share' → 'Copy link'."
        )

    # Convert Google Drive share links to direct download URLs
    download_url = _resolve_google_drive_url(body.url)

    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=30.0) as http_client:
            resp = await http_client.get(download_url)
            if resp.status_code != 200:
                raise HTTPException(status_code=400, detail="Could not download image from URL.")
            contents = resp.content
    except httpx.RequestError:
        raise HTTPException(status_code=400, detail="Could not download image from URL. Check the link and try again.")

    content_type = resp.headers.get("content-type", "").split(";")[0].strip()

    # Google Drive may return text/html for the download page — detect actual type from bytes
    if content_type in ["text/html", "application/octet-stream", ""] or "google" in content_type:
        # Detect from magic bytes
        if contents[:8] == b'\x89PNG\r\n\x1a\n':
            content_type = "image/png"
        elif contents[:2] in [b'\xff\xd8']:
            content_type = "image/jpeg"
        elif contents[:4] == b'RIFF' and contents[8:12] == b'WEBP':
            content_type = "image/webp"
        elif b'<svg' in contents[:500]:
            content_type = "image/svg+xml"
        else:
            raise HTTPException(status_code=400, detail="Could not detect image type. Make sure the link points directly to a PNG, JPG, WebP or SVG file.")

    if body.check_type == "product":
        if content_type not in ["image/jpeg", "image/png", "image/webp"]:
            raise HTTPException(status_code=400, detail="URL must point to a JPG, PNG, or WebP image.")
    else:
        if content_type not in ["image/png", "image/svg+xml"]:
            raise HTTPException(status_code=400, detail="Logo URL must point to a PNG or SVG image.")

    if len(contents) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image too large. Maximum 10MB.")

    ext_map = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/svg+xml": "svg"}
    ext = ext_map.get(content_type, "jpg")
    prefix = "logo_" if body.check_type == "logo" else ""
    filename = f"{prefix}{uuid.uuid4().hex}.{ext}"
    filepath = UPLOADS_DIR / filename

    with open(filepath, "wb") as buffer:
        buffer.write(contents)

    if ext == "svg":
        quality_result = {"is_valid": True, "reason": "SVG accepted."}
    elif body.check_type == "product":
        quality_result = await _run_ai_check(
            PRODUCT_IMAGE_SYSTEM_PROMPT,
            "Is this a valid product-only image on a plain background with no additional props? Respond with JSON only.",
            str(filepath)
        )
    else:
        quality_result = await _run_ai_check(
            LOGO_SYSTEM_PROMPT,
            "Is this a valid logo with a transparent or solid background? Respond with JSON only.",
            str(filepath)
        )

    if not quality_result["is_valid"]:
        filepath.unlink(missing_ok=True)
        label = "Image" if body.check_type == "product" else "Logo"
        raise HTTPException(status_code=422, detail=f"{label} rejected: {quality_result['reason']}")

    return {"url": _build_file_url(request, filename), "filename": filename}

# ============ HEALTH CHECK ============

@api_router.get("/")
async def root():
    return {"message": "TheBestCut API v1.0", "status": "healthy"}

@api_router.get("/health")
async def health():
    return {"status": "healthy", "timestamp": datetime.now(timezone.utc).isoformat()}

# ============ OPS EMAIL NOTIFICATIONS ============

@api_router.post("/notify")
@limiter.limit("5/minute;20/hour")
async def send_notification(request: Request):
    """Route contact-form / support / admin / API-request / agency-request
    submissions to the ops inbox via email, and persist a copy in DB.

    Rate limits: 5/min + 20/hour per IP. Also enforces a honeypot field
    (`website`) — real form clients leave it empty; naive bots fill every
    field. Non-empty means silently accept-drop (return 200 so the bot
    stops retrying).
    """
    body = await request.json()

    # Honeypot: silently succeed so the bot logs a "delivered" and moves on.
    if (body.get("website") or "").strip():
        logger.info(f"Honeypot triggered on /notify from IP {_rate_key(request)}")
        return {"sent": True}

    email = body.get("email", "unknown")
    message = body.get("message", "")
    msg_type = body.get("type", "contact")
    name = body.get("name", "")
    subject = body.get("subject", "")
    ts = datetime.now(timezone.utc).isoformat()

    pretty_type = msg_type.replace("_", " ").title()
    message_html = (message or "").replace("\n", "<br>")

    await send_ops_email(
        subject=f"[{pretty_type}] {subject or 'New message'} — {email}",
        html=_email_shell(
            f"New {pretty_type} message",
            "<table cellpadding='0' cellspacing='0' border='0' width='100%'>"
            + _email_row("From", f"{name or 'N/A'} &lt;<a href='mailto:{email}'>{email}</a>&gt;")
            + _email_row("Type", msg_type)
            + _email_row("Subject", subject or "—")
            + "</table>"
            + f"<div style='margin-top:16px;padding:14px 16px;background:#faf9f6;border-left:3px solid #E63946;border-radius:6px;'><div style='color:#666;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;font-weight:600;margin-bottom:8px;'>Message</div><div style='color:#111;font-size:14px;line-height:1.5;'>{message_html[:5000]}</div></div>"
        ),
        text_preview=f"{pretty_type} from {name} <{email}>: {subject or message[:100]}",
        reply_to=email if email and "@" in email else None,
    )

    # Persist a copy for the admin inbox regardless of email delivery
    await db.notifications.insert_one({
        "notification_id": uuid.uuid4().hex[:12],
        "email": email, "name": name, "subject": subject,
        "message": message, "type": msg_type,
        "timestamp": ts,
    })

    return {"sent": True}


# ============ ADMIN — DAILY OPS DIGEST (email) ============

ADMIN_TOKEN = os.environ.get("ADMIN_TOKEN", "")  # optional; if set, required as ?token=

def _ist_window_for_yesterday():
    """Return (start_iso, end_iso) for IST 'yesterday' (00:00 → 24:00)."""
    ist_now = datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
    start_ist = (ist_now - timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    end_ist   = start_ist + timedelta(days=1)
    # Convert back to UTC ISO for Mongo string comparison (we store ISO UTC)
    start_utc = start_ist - timedelta(hours=5, minutes=30)
    end_utc   = end_ist   - timedelta(hours=5, minutes=30)
    return start_utc.replace(tzinfo=timezone.utc).isoformat(), end_utc.replace(tzinfo=timezone.utc).isoformat()


async def _daily_summary_payload():
    start_iso, end_iso = _ist_window_for_yesterday()
    rng = {"$gte": start_iso, "$lt": end_iso}

    scripts   = await db.generated_scripts.count_documents({"created_at": rng})
    chars     = await db.generated_characters.count_documents({"created_at": rng})
    storyb    = await db.generated_storyboards.count_documents({"created_at": rng})
    moodb     = await db.generated_moodboards.count_documents({"created_at": rng}) if "generated_moodboards" in await db.list_collection_names() else 0
    new_users = await db.users.count_documents({"created_at": rng})
    gens      = await db.generations.count_documents({"created_at": rng}) if "generations" in await db.list_collection_names() else 0
    gens_done = await db.generations.count_documents({"created_at": rng, "status": "completed"}) if gens else 0
    gens_fail = await db.generations.count_documents({"created_at": rng, "status": "failed"}) if gens else 0

    # Revenue (paid Razorpay transactions)
    revenue = 0
    try:
        async for t in db.payment_transactions.find({"paid_at": rng, "payment_status": "paid"}, {"_id": 0, "amount": 1}):
            revenue += int(t.get("amount") or 0)
    except Exception:
        pass

    paying = await db.payment_transactions.count_documents({"paid_at": rng, "payment_status": "paid"})

    label = (datetime.fromisoformat(start_iso.replace("Z", "+00:00")) + timedelta(hours=5, minutes=30)).strftime("%a %d %b %Y")
    return {
        "label": label,
        "metrics": {
            "scripts": scripts, "characters": chars, "storyboards": storyb, "moodboards": moodb,
            "video_renders_total": gens, "video_renders_done": gens_done, "video_renders_failed": gens_fail,
            "new_users": new_users, "paid_orders": paying, "revenue_inr": revenue,
        }
    }


def _digest_to_email_html(d):
    """Compose a table-based HTML digest for maximum client support."""
    m = d["metrics"]
    def cell(label, value):
        return (
            f'<td style="padding:12px 8px;text-align:center;border:1px solid #eee;background:#fafafa;">'
            f'<div style="font-size:11px;color:#888;text-transform:uppercase;letter-spacing:0.06em;">{label}</div>'
            f'<div style="font-size:22px;font-weight:700;color:#141414;margin-top:4px;">{value}</div>'
            f'</td>'
        )
    grid = (
        "<table cellpadding='0' cellspacing='0' border='0' width='100%' style='border-collapse:collapse;'>"
        f"<tr>{cell('Scripts', m['scripts'])}{cell('Characters', m['characters'])}{cell('Storyboards', m['storyboards'])}{cell('Moodboards', m['moodboards'])}</tr>"
        f"<tr>{cell('Renders ✓', m['video_renders_done'])}{cell('Renders ✗', m['video_renders_failed'])}{cell('Users', m['new_users'])}{cell('Orders', m['paid_orders'])}</tr>"
        f"<tr><td colspan='4' style='padding:14px 8px;text-align:center;border:1px solid #eee;background:#141414;color:#ffffff;'><div style='font-size:11px;color:#E63946;text-transform:uppercase;letter-spacing:0.08em;font-weight:700;'>Revenue</div><div style='font-size:28px;font-weight:800;margin-top:4px;'>₹{m['revenue_inr']:,}</div></td></tr>"
        "</table>"
        "<p style='color:#999;font-size:12px;margin-top:16px;'>Window: yesterday 00:00–24:00 IST</p>"
    )
    return _email_shell(f"Daily digest · {d['label']}", grid)


@api_router.post("/admin/daily-summary")
async def post_daily_summary(request: Request):
    """Compute yesterday's metrics and email the digest. Optionally protected by ?token=ADMIN_TOKEN."""
    if ADMIN_TOKEN:
        token = request.query_params.get("token") or request.headers.get("x-admin-token", "")
        if token != ADMIN_TOKEN:
            raise HTTPException(status_code=401, detail="Bad admin token")

    digest = await _daily_summary_payload()
    await send_ops_email(
        subject=f"TheBestCut Daily Digest · {digest['label']}",
        html=_digest_to_email_html(digest),
        text_preview=f"TheBestCut Daily Digest · {digest['label']}",
    )
    return {"posted": True, "digest": digest}


@api_router.get("/admin/daily-summary/preview")
async def preview_daily_summary(request: Request):
    """Returns the digest JSON without sending — handy to verify."""
    if ADMIN_TOKEN:
        token = request.query_params.get("token") or request.headers.get("x-admin-token", "")
        if token != ADMIN_TOKEN:
            raise HTTPException(status_code=401, detail="Bad admin token")
    return await _daily_summary_payload()


# Background task: fire daily digest at 09:00 IST (= 03:30 UTC)
_digest_task = None

async def _digest_scheduler():
    while True:
        try:
            now_utc = datetime.now(timezone.utc)
            target_utc = now_utc.replace(hour=3, minute=30, second=0, microsecond=0)
            if target_utc <= now_utc:
                target_utc += timedelta(days=1)
            sleep_s = (target_utc - now_utc).total_seconds()
            await asyncio.sleep(sleep_s)
            try:
                digest = await _daily_summary_payload()
                await send_ops_email(
                    subject=f"TheBestCut Daily Digest · {digest['label']}",
                    html=_digest_to_email_html(digest),
                    text_preview=f"TheBestCut Daily Digest · {digest['label']}",
                )
                logger.info("Daily digest email sent")
            except Exception as e:
                logger.error(f"Daily digest failed: {e}")
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.error(f"Digest scheduler error: {e}")
            await asyncio.sleep(60)


@app.on_event("startup")
async def _start_digest_scheduler():
    global _digest_task
    if os.environ.get("DAILY_DIGEST_ENABLED", "1") == "1":
        _digest_task = asyncio.create_task(_digest_scheduler())
        logger.info("Daily digest scheduler started (09:00 IST)")


# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origin_regex=".*",   # credentials + wildcard origins require regex (see CORS spec)
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],      # ensure CORS headers present on 401/403/500 responses too
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
