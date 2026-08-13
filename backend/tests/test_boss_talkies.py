"""
Boss Talkies backend tests.

Covers:
- GET /api/templates → boss_talkies present with correct category, cost, route
- GET /api/me/boss-talkies-profile → 401 anon, 200 authed
- POST /api/upload/media (image/video/audio) → validation + happy path
- POST /api/generations with template_id=boss_talkies (admin bypass) → 200 + n8n dispatch
- POST /api/webhook/n8n/{generation_id} with user_assets → persists boss_talkies_*

Seeds:
- Admin user (moulik.siddharth@gmail.com) with a 24h session_token (mints to MongoDB).
"""
import io
import os
import sys
import uuid
import asyncio
from datetime import datetime, timezone, timedelta
from pathlib import Path

import pytest
import requests
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent.parent
load_dotenv(ROOT / "backend" / ".env")

from motor.motor_asyncio import AsyncIOMotorClient  # noqa: E402

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
if not BASE_URL:
    # fall back to frontend env file
    frontend_env = ROOT / "frontend" / ".env"
    if frontend_env.exists():
        for line in frontend_env.read_text().splitlines():
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip()
                break
BASE_URL = (BASE_URL or "http://localhost:8001").rstrip("/")
API = f"{BASE_URL}/api"

ADMIN_EMAIL = "moulik.siddharth@gmail.com"


# ---------- Fixtures ----------

@pytest.fixture(scope="module")
def admin_token():
    """Mint a 24h session token for the admin user directly in MongoDB."""
    async def _seed():
        client = AsyncIOMotorClient(os.environ["MONGO_URL"])
        db = client[os.environ["DB_NAME"]]
        user = await db.users.find_one({"email": ADMIN_EMAIL})
        if not user:
            user_id = f"user_{uuid.uuid4().hex[:12]}"
            await db.users.insert_one({
                "user_id": user_id,
                "email": ADMIN_EMAIL,
                "name": "Admin Smoke",
                "tier": "admin",
                "credits": 100000,
                "credits_remaining": 100000,
                "created_at": datetime.now(timezone.utc).isoformat(),
            })
        else:
            user_id = user["user_id"]
        token = f"smoke_bt_{uuid.uuid4().hex}"
        await db.user_sessions.insert_one({
            "session_id": str(uuid.uuid4()),
            "user_id": user_id,
            "session_token": token,
            "expires_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        client.close()
        return token, user_id

    return asyncio.run(_seed())


@pytest.fixture(scope="module")
def auth_headers(admin_token):
    token, _ = admin_token
    return {"Authorization": f"Bearer {token}"}


# ---------- TEMPLATES catalog ----------

class TestTemplatesCatalog:
    def test_boss_talkies_present(self):
        r = requests.get(f"{API}/templates", timeout=30)
        assert r.status_code == 200, r.text
        templates = r.json()
        assert isinstance(templates, list)
        bt = next((t for t in templates if t.get("template_id") == "boss_talkies"), None)
        assert bt is not None, "boss_talkies template missing from /api/templates"
        assert bt.get("category") == "self_serve", f"category={bt.get('category')}"
        assert bt.get("credits_cost") == 1500, f"credits_cost={bt.get('credits_cost')}"
        assert bt.get("route") == "/create/boss-talkies", f"route={bt.get('route')}"
        assert bt.get("is_live") is True


# ---------- /me/boss-talkies-profile ----------

class TestProfileEndpoint:
    def test_anon_returns_401(self):
        r = requests.get(f"{API}/me/boss-talkies-profile", timeout=15)
        assert r.status_code == 401, f"expected 401 anon got {r.status_code}: {r.text}"

    def test_authed_returns_200_with_schema(self, auth_headers):
        r = requests.get(f"{API}/me/boss-talkies-profile", headers=auth_headers, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        for key in ("has_voice", "voice_id", "audio_sample_url", "logo_url", "last_video_url"):
            assert key in data, f"missing key {key} in response: {data}"
        assert isinstance(data["has_voice"], bool)


# ---------- /upload/media ----------

class TestUploadMedia:
    def test_image_happy_path(self, auth_headers):
        # 1x1 PNG bytes
        png = bytes.fromhex(
            "89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C489"
            "0000000A49444154789C6300010000000500010D0A2DB40000000049454E44AE426082"
        )
        files = {"file": ("test.png", io.BytesIO(png), "image/png")}
        r = requests.post(
            f"{API}/upload/media?kind=image",
            headers=auth_headers,
            files=files,
            timeout=30,
        )
        assert r.status_code == 200, r.text
        data = r.json()
        for k in ("url", "filename", "kind", "user_id"):
            assert k in data
        assert data["kind"] == "image"
        assert data["filename"].endswith(".png")
        assert data["url"].startswith("http")

    def test_image_rejects_bad_mimetype(self, auth_headers):
        files = {"file": ("test.txt", io.BytesIO(b"hello"), "text/plain")}
        r = requests.post(
            f"{API}/upload/media?kind=image",
            headers=auth_headers,
            files=files,
            timeout=15,
        )
        assert r.status_code == 400, r.text
        assert "mimetype" in r.text.lower() or "invalid" in r.text.lower()

    def test_unknown_kind_rejected(self, auth_headers):
        files = {"file": ("test.png", io.BytesIO(b"x"), "image/png")}
        r = requests.post(
            f"{API}/upload/media?kind=bogus",
            headers=auth_headers,
            files=files,
            timeout=15,
        )
        assert r.status_code == 400
        assert "unknown" in r.text.lower()

    def test_anon_blocked(self):
        files = {"file": ("test.png", io.BytesIO(b"x"), "image/png")}
        r = requests.post(f"{API}/upload/media?kind=image", files=files, timeout=15)
        assert r.status_code == 401

    def test_audio_happy_path(self, auth_headers):
        files = {"file": ("clip.mp3", io.BytesIO(b"\x00" * 1024), "audio/mpeg")}
        r = requests.post(
            f"{API}/upload/media?kind=audio",
            headers=auth_headers,
            files=files,
            timeout=30,
        )
        assert r.status_code == 200, r.text
        assert r.json()["kind"] == "audio"


# ---------- /generations (single happy path — n8n is live, don't spam) ----------

class TestBossTalkiesGeneration:
    def test_create_generation_dispatches_and_persists(self, auth_headers, admin_token):
        """One end-to-end POST → expect 200 + DB record. We don't wait for n8n callback."""
        payload = {
            "template_id": "boss_talkies",
            "input_data": {
                "name": "Smoke Tester",
                "designation": "QA Engineer",
                "company_website": "https://example.com",
                "user_video_url": "https://example.com/fake-video.mp4",
                "user_logo_url": "https://example.com/fake-logo.png",
                "video_duration": 45,
                "audio_source": "clone",
                "clone_sample_url": "https://example.com/fake-sample.mp3",
                "language": "english",
                "country": "India",
                "brand_brief": "smoke test brief",
            },
        }
        r = requests.post(
            f"{API}/generations",
            headers={**auth_headers, "Content-Type": "application/json"},
            json=payload,
            timeout=60,
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert "generation_id" in body, body
        gen_id = body["generation_id"]
        assert isinstance(gen_id, str) and len(gen_id) > 0

        # GET back the generation
        get_r = requests.get(f"{API}/generations/{gen_id}", headers=auth_headers, timeout=15)
        # Some apps return 200; if endpoint differs that's still useful info.
        if get_r.status_code == 200:
            doc = get_r.json()
            assert doc.get("template_id") == "boss_talkies"
            assert doc.get("status") in ("queued", "processing", "completed", "failed")

    def test_invalid_template_id_rejected(self, auth_headers):
        r = requests.post(
            f"{API}/generations",
            headers={**auth_headers, "Content-Type": "application/json"},
            json={"template_id": "no_such_template", "input_data": {}},
            timeout=20,
        )
        assert r.status_code == 404


# ---------- Webhook callback persists boss_talkies_* on user ----------

class TestWebhookPersistsUserAssets:
    def test_callback_persists_voice_and_assets(self, auth_headers, admin_token):
        """
        Seed a fake boss_talkies generation owned by the admin user, then call
        /api/webhook/n8n/{gen_id} with user_assets and verify those fields
        land on the user document.
        """
        token, user_id = admin_token

        async def _seed_and_verify():
            client = AsyncIOMotorClient(os.environ["MONGO_URL"])
            db = client[os.environ["DB_NAME"]]

            gen_id = f"gen_bt_smoke_{uuid.uuid4().hex[:8]}"
            await db.generations.insert_one({
                "generation_id": gen_id,
                "user_id": user_id,
                "template_id": "boss_talkies",
                "status": "processing",
                "input_data": {},
                "progress": 50,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "expires_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
            })

            payload = {
                "status": "complete",
                "video_url": "https://cdn.example.com/bt_video.mp4",
                "user_assets": {
                    "cloned_voice_id": f"voice_{uuid.uuid4().hex[:6]}",
                    "audio_sample_url": "https://cdn.example.com/bt_sample.mp3",
                    "logo_url": "https://cdn.example.com/bt_logo.png",
                    "video_url": "https://cdn.example.com/bt_video.mp4",
                },
            }

            r = requests.post(
                f"{API}/webhook/n8n/{gen_id}",
                json=payload,
                timeout=30,
            )
            assert r.status_code in (200, 201, 202, 204), f"webhook status={r.status_code} body={r.text}"

            # Confirm user document persisted boss_talkies_* fields
            row = await db.users.find_one({"user_id": user_id}, {"_id": 0})
            client.close()
            return row, payload, gen_id

        row, payload, gen_id = asyncio.run(_seed_and_verify())
        assert row is not None
        assert row.get("boss_talkies_voice_id") == payload["user_assets"]["cloned_voice_id"], row
        assert row.get("boss_talkies_audio_sample_url") == payload["user_assets"]["audio_sample_url"]
        assert row.get("boss_talkies_logo_url") == payload["user_assets"]["logo_url"]
        assert row.get("boss_talkies_video_url") == payload["user_assets"]["video_url"]

        # Profile endpoint should now reflect has_voice=True
        r = requests.get(f"{API}/me/boss-talkies-profile", headers=auth_headers, timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert data["has_voice"] is True
        assert data["voice_id"] == payload["user_assets"]["cloned_voice_id"]
