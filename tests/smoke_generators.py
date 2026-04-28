"""
End-to-end smoke test for TheBestCut generators.
Seeds a test user + session directly in MongoDB to bypass Google OAuth,
then runs Script -> Character -> Storyboard against the running backend.
"""
import asyncio
import os
import sys
import uuid
import json
import time
import httpx
from datetime import datetime, timezone, timedelta
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

from motor.motor_asyncio import AsyncIOMotorClient

API_BASE = os.environ.get("CALLBACK_BASE_URL", "http://localhost:8001").rstrip("/")
API = f"{API_BASE}/api"

TEST_EMAIL = "smoketest@thebestcut.local"


async def seed_user():
    client = AsyncIOMotorClient(os.environ["MONGO_URL"])
    db = client[os.environ["DB_NAME"]]

    user = await db.users.find_one({"email": TEST_EMAIL})
    if not user:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "email": TEST_EMAIL,
            "name": "Smoke Test",
            "tier": "starter",
            "credits": 5000,
            "credits_remaining": 5000,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    else:
        user_id = user["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"credits": 5000, "credits_remaining": 5000}},
        )

    token = f"smoke_{uuid.uuid4().hex}"
    await db.user_sessions.insert_one({
        "session_id": str(uuid.uuid4()),
        "user_id": user_id,
        "session_token": token,
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    client.close()
    return token


def hdr(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


async def test_script(token):
    print("\n" + "=" * 60)
    print("[1/3] SCRIPT GENERATOR")
    print("=" * 60)
    payload = {
        "platform": "Instagram Reels",
        "tone": "Confident",
        "language": "English",
        "hook_style": "Question",
        "duration": "15s",
        "viral_formula": True,
        "product_description": "an organic cold-pressed coffee brand for Gen Z students",
        "tab": "ai_script",
    }
    t0 = time.time()
    async with httpx.AsyncClient(timeout=120) as client:
        r = await client.post(f"{API}/generators/script", json=payload, headers=hdr(token))
    dt = time.time() - t0
    if r.status_code != 200:
        print(f"FAIL  status={r.status_code}  body={r.text[:400]}")
        return None
    data = r.json()
    print(f"OK    {dt:.1f}s  credits_used={data['credits_used']}  remaining={data['credits_remaining']}")
    print(f"      Script preview:\n        " + data["script"].replace("\n", "\n        ")[:600])
    return data["script"]


async def test_character(token):
    print("\n" + "=" * 60)
    print("[2/3] CHARACTER GENERATOR (4 parallel fal.ai variations)")
    print("=" * 60)
    payload = {
        "ethnicity": "South Asian",
        "age": "24",
        "gender": "Female",
        "style": "Studio Portrait",
        "expression": "Confident",
        "aspect_ratio": "1:1",
        "brief": "wearing a beige knit sweater and silver hoop earrings, soft warm tones",
        "tab": "realism",
    }
    t0 = time.time()
    async with httpx.AsyncClient(timeout=300) as client:
        r = await client.post(f"{API}/generators/character", json=payload, headers=hdr(token))
    dt = time.time() - t0
    if r.status_code != 200:
        print(f"FAIL  status={r.status_code}  body={r.text[:400]}")
        return None
    data = r.json()
    print(f"OK    {dt:.1f}s  credits_used={data['credits_used']}  remaining={data['credits_remaining']}")
    print(f"      Generated {len(data['images'])} variations:")
    for i, u in enumerate(data["images"], 1):
        print(f"        {i}. {u}")
    return data["images"][0] if data["images"] else None


async def test_storyboard(token, script_text, ref_image_url):
    print("\n" + "=" * 60)
    print("[3/3] STORYBOARD GENERATOR (Gemini -> fal.ai Kontext, 5 panels)")
    print("=" * 60)
    payload = {
        "script": script_text or (
            "Hook: Tired of bland coffee? "
            "Body: Meet the cold brew that keeps Gen Z up. Bold, organic, ready in seconds. "
            "CTA: Try the boldest sip of your day — link in bio."
        ),
        "character_image_url": ref_image_url or "",
        "num_panels": 5,
        "aspect_ratio": "16:9",
        "style": "Cinematic",
    }
    t0 = time.time()
    async with httpx.AsyncClient(timeout=300) as client:
        r = await client.post(f"{API}/generators/storyboard", json=payload, headers=hdr(token))
    dt = time.time() - t0
    if r.status_code != 200:
        print(f"FAIL  status={r.status_code}  body={r.text[:400]}")
        return
    data = r.json()
    print(f"OK    {dt:.1f}s  credits_used={data['credits_used']}  remaining={data['credits_remaining']}")
    print(f"      Reference image used: {bool(ref_image_url)}")
    for p in data["panels"]:
        ok = "OK" if p.get("image_url") else "FAIL"
        print(f"        Panel {p['panel']}: [{ok}] {p['prompt'][:90]}")
        if p.get("image_url"):
            print(f"                 -> {p['image_url']}")


async def main():
    print("Seeding test user + session...")
    token = await seed_user()
    print(f"Session token: {token[:20]}...")

    script = await test_script(token)
    ref_url = await test_character(token)
    await test_storyboard(token, script, ref_url)

    print("\n" + "=" * 60)
    print("DONE")
    print("=" * 60)


if __name__ == "__main__":
    asyncio.run(main())
