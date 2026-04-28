"""Smoke test for the new storyboard pipeline + moodboard + character framing."""
import asyncio, os, time, httpx, uuid
from datetime import datetime, timezone, timedelta
from dotenv import load_dotenv
load_dotenv("/app/backend/.env")
from motor.motor_asyncio import AsyncIOMotorClient

API_BASE = os.environ["CALLBACK_BASE_URL"].rstrip("/")
API = f"{API_BASE}/api"


async def seed_user():
    c = AsyncIOMotorClient(os.environ["MONGO_URL"])
    db = c[os.environ["DB_NAME"]]
    email = "smoketest@thebestcut.local"
    user = await db.users.find_one({"email": email})
    if not user:
        uid = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({"user_id": uid, "email": email, "name": "Smoke",
                                    "credits": 10000, "credits_remaining": 10000,
                                    "created_at": datetime.now(timezone.utc).isoformat()})
    else:
        uid = user["user_id"]
        await db.users.update_one({"user_id": uid}, {"$set": {"credits": 10000, "credits_remaining": 10000}})
    token = f"smoke_{uuid.uuid4().hex}"
    await db.user_sessions.insert_one({
        "session_id": str(uuid.uuid4()), "user_id": uid, "session_token": token,
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    c.close()
    return token

H = lambda t: {"Authorization": f"Bearer {t}", "Content-Type": "application/json"}


async def test_character_framing(t, framing):
    print(f"\n[CHARACTER · framing={framing}]")
    payload = {"ethnicity":"South Asian","age":"24","gender":"Female","style":"Studio Portrait",
               "expression":"Confident","framing":framing,"aspect_ratio":"1:1",
               "brief":"oversized cream sweater, gold hoop earrings","tab":"realism"}
    t0 = time.time()
    async with httpx.AsyncClient(timeout=300) as c:
        r = await c.post(f"{API}/generators/character", json=payload, headers=H(t))
    print(f"  status={r.status_code}  {time.time()-t0:.1f}s")
    if r.status_code != 200:
        print(f"  FAIL: {r.text[:300]}")
        return None
    d = r.json()
    print(f"  variations={len(d['variations'])}")
    for v in d["variations"]:
        print(f"    seed={v['seed']}  {v['url']}")
    return d


async def test_parse(t):
    print("\n[PARSE]")
    script = ("Hook: Coffee that doesn't taste like a punishment? "
              "Body: Cold-brew, single-origin Ethiopia, ready in 5 seconds. "
              "Show pour, sip, smile, lifestyle moment with friends. "
              "CTA: 30% off your first bag — thebestcoffee.in")
    t0 = time.time()
    async with httpx.AsyncClient(timeout=60) as c:
        r = await c.post(f"{API}/generators/storyboard/parse", json={
            "script": script, "num_panels": 6, "style": "Cinematic",
            "has_character_image": True, "has_scene_image": False
        }, headers=H(t))
    print(f"  status={r.status_code}  {time.time()-t0:.1f}s")
    if r.status_code != 200:
        print(f"  FAIL: {r.text[:300]}"); return None
    d = r.json()
    print(f"  num_panels={d['num_panels']}  estimated={d['estimated_cost']}cr")
    print(f"  bible: {d['character_bible']}")
    for p in d["panels"]:
        print(f"    P{p['panel']}: {p['prompt'][:120]}")
    return d


async def test_generate_and_reroll(t, char_url, parsed):
    print("\n[GENERATE-FROM-PROMPTS]")
    payload = {
        "panels": [{"panel": p["panel"], "prompt": p["prompt"], "beat": p.get("beat", "")} for p in parsed["panels"]],
        "character_bible": parsed["character_bible"],
        "character_image_url": char_url,
        "scene_image_url": "",
        "aspect_ratio": "16:9",
        "style": "Cinematic",
        "two_pass": False,
    }
    t0 = time.time()
    async with httpx.AsyncClient(timeout=600) as c:
        r = await c.post(f"{API}/generators/storyboard/generate-from-prompts", json=payload, headers=H(t))
    print(f"  status={r.status_code}  {time.time()-t0:.1f}s")
    if r.status_code != 200:
        print(f"  FAIL: {r.text[:400]}"); return None
    d = r.json()
    print(f"  storyboard_id={d['storyboard_id']}  seed={d['seed']}  used={d['credits_used']}cr  remaining={d['credits_remaining']}cr")
    for p in d["panels"]:
        ok = "OK" if p.get("image_url") else f"FAIL ({p.get('error','?')})"
        print(f"    P{p['panel']}: [{ok}]  {p.get('image_url','')}")

    # Reroll panel 2
    print("\n[REROLL panel 2]")
    p2 = next(p for p in d["panels"] if p["panel"] == 2)
    t0 = time.time()
    async with httpx.AsyncClient(timeout=200) as c:
        r = await c.post(f"{API}/generators/storyboard/reroll-panel", json={
            "storyboard_id": d["storyboard_id"], "panel_number": 2, "prompt": p2["prompt"],
            "character_bible": parsed["character_bible"], "character_image_url": char_url,
            "aspect_ratio": "16:9", "style": "Cinematic"
        }, headers=H(t))
    print(f"  status={r.status_code}  {time.time()-t0:.1f}s")
    if r.status_code == 200:
        rd = r.json()
        print(f"  new image: {rd['image_url']}  seed={rd['seed']}  used={rd['credits_used']}cr")
    else:
        print(f"  FAIL: {r.text[:300]}")


async def test_admin_summary():
    print("\n[ADMIN SLACK SUMMARY · preview]")
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.get(f"{API}/admin/slack-summary/preview")
    print(f"  status={r.status_code}")
    if r.status_code == 200:
        print(f"  {r.json()}")


async def main():
    token = await seed_user()
    print(f"token={token[:20]}...")
    char = await test_character_framing(token, "Lifestyle")
    parsed = await test_parse(token)
    if char and parsed:
        await test_generate_and_reroll(token, char["variations"][0]["url"], parsed)
    await test_admin_summary()


if __name__ == "__main__":
    asyncio.run(main())
