"""Smoke test for async moodboard + brand kits."""
import asyncio, os, time, httpx, uuid
from datetime import datetime, timezone, timedelta
from dotenv import load_dotenv
load_dotenv("/app/backend/.env")
from motor.motor_asyncio import AsyncIOMotorClient

API = "http://localhost:8001/api"


async def seed_user():
    c = AsyncIOMotorClient(os.environ["MONGO_URL"])
    db = c[os.environ["DB_NAME"]]
    email = "smoketest@thebestcut.local"
    user = await db.users.find_one({"email": email})
    uid = user["user_id"] if user else f"user_{uuid.uuid4().hex[:12]}"
    if not user:
        await db.users.insert_one({"user_id": uid, "email": email, "name": "Smoke",
                                    "credits": 10000, "credits_remaining": 10000,
                                    "created_at": datetime.now(timezone.utc).isoformat()})
    else:
        await db.users.update_one({"user_id": uid}, {"$set": {"credits": 10000, "credits_remaining": 10000}})
    token = f"smoke_{uuid.uuid4().hex}"
    await db.user_sessions.insert_one({
        "session_id": str(uuid.uuid4()), "user_id": uid, "session_token": token,
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    c.close()
    return token, uid

H = lambda t: {"Authorization": f"Bearer {t}", "Content-Type": "application/json"}


async def test_moodboard_async(t):
    print("\n[ASYNC MOODBOARD]")
    base = "https://images.unsplash.com/photo-1556228720-195a672e8a03?w=800"
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(f"{API}/generators/storyboard/moodboard", json={
            "base_image_url": base,
            "style_prompt": "premium organic skincare, warm beige tones, magazine editorial",
            "preserve_label_text": True,
        }, headers=H(t))
    print(f"  start status={r.status_code}  body={r.text[:200]}")
    assert r.status_code == 200, "start failed"
    job_id = r.json()["job_id"]
    print(f"  -> job_id={job_id}, polling…")

    t0 = time.time()
    while True:
        await asyncio.sleep(4)
        async with httpx.AsyncClient(timeout=10) as c:
            s = await c.get(f"{API}/generators/storyboard/moodboard/{job_id}", headers=H(t))
        d = s.json()
        elapsed = time.time() - t0
        print(f"  [{elapsed:5.1f}s] status={d['status']}", end="")
        if d["status"] == "done":
            print(f"  url={d['moodboard_url']}")
            break
        if d["status"] == "failed":
            print(f"  ERROR={d['error']}")
            break
        print()
        if elapsed > 240:
            print("  TIMEOUT")
            break


async def test_brand_kits(t):
    print("\n[BRAND KITS — full CRUD]")
    async with httpx.AsyncClient(timeout=20) as c:
        # Create
        r = await c.post(f"{API}/generators/brand-kits", json={
            "name": "Acme Skincare",
            "character_bible": {
                "outfit": "cream linen shirt, beige slacks, white sneakers",
                "hair": "shoulder-length wavy chestnut",
                "accessories": "small gold hoops",
                "makeup_or_grooming": "natural",
                "props_held": "branded glass bottle"
            },
            "character_image_url": "https://example.com/char.jpg",
            "scene_image_url": "https://example.com/scene.jpg",
            "seed": 1234567,
            "style": "Cinematic",
            "aspect_ratio": "16:9",
            "notes": "Q2 campaign — warm tones",
        }, headers=H(t))
        print(f"  create status={r.status_code}")
        assert r.status_code == 200
        kit = r.json()
        kit_id = kit["kit_id"]
        print(f"  -> kit_id={kit_id}  name={kit['name']}")

        # List
        r = await c.get(f"{API}/generators/brand-kits", headers=H(t))
        print(f"  list status={r.status_code}  count={len(r.json()['kits'])}")

        # Fetch
        r = await c.get(f"{API}/generators/brand-kits/{kit_id}", headers=H(t))
        print(f"  fetch status={r.status_code}  outfit={r.json()['character_bible']['outfit'][:40]}…")

        # Update
        r = await c.put(f"{API}/generators/brand-kits/{kit_id}", json={
            **{k: v for k, v in kit.items() if k not in ("kit_id","user_id","created_at","updated_at")},
            "name": "Acme Skincare — Q3"
        }, headers=H(t))
        print(f"  update status={r.status_code}  name={r.json().get('name')}")

        # Delete
        r = await c.delete(f"{API}/generators/brand-kits/{kit_id}", headers=H(t))
        print(f"  delete status={r.status_code}  body={r.text}")


async def main():
    token, _ = await seed_user()
    await test_brand_kits(token)
    await test_moodboard_async(token)


if __name__ == "__main__":
    asyncio.run(main())
