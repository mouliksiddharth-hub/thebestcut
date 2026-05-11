"""Verify agency credit gates actually block zero-credit users and deduct on success."""
import asyncio, os, uuid, httpx
from datetime import datetime, timezone, timedelta
from dotenv import load_dotenv
load_dotenv("/app/backend/.env")
from motor.motor_asyncio import AsyncIOMotorClient

API = "http://localhost:8001/api"


async def seed(email, credits):
    c = AsyncIOMotorClient(os.environ["MONGO_URL"])
    db = c[os.environ["DB_NAME"]]
    uid = f"user_{uuid.uuid4().hex[:12]}"
    await db.users.delete_many({"email": email})
    await db.users.insert_one({
        "user_id": uid, "email": email, "name": "Gate Test",
        "credits": credits, "credits_remaining": credits,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    token = f"gate_{uuid.uuid4().hex}"
    await db.user_sessions.insert_one({
        "session_id": str(uuid.uuid4()), "user_id": uid, "session_token": token,
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    c.close()
    return uid, token


H = lambda t: {"Authorization": f"Bearer {t}", "Content-Type": "application/json"}


async def get_credits(email):
    c = AsyncIOMotorClient(os.environ["MONGO_URL"])
    db = c[os.environ["DB_NAME"]]
    u = await db.users.find_one({"email": email}, {"_id": 0})
    c.close()
    return (u or {}).get("credits_remaining") or (u or {}).get("credits") or 0


async def setup_project(token):
    async with httpx.AsyncClient(timeout=30) as cl:
        r = await cl.post(f"{API}/agency/create", json={"name": "Gate Agency"}, headers=H(token))
        r = await cl.post(f"{API}/agency/projects", json={"name": "Gate Project"}, headers=H(token))
        return r.json().get("project_id")


async def run():
    # ── Scenario 1: zero-credit non-admin user ──
    print("=" * 70)
    print("[1] ZERO-CREDIT NON-ADMIN USER — should be blocked with 402")
    print("=" * 70)
    uid, token = await seed("no_credits@test.local", 0)
    project_id = await setup_project(token)
    print(f"  project_id={project_id}, credits={await get_credits('no_credits@test.local')}")

    async with httpx.AsyncClient(timeout=30) as cl:
        r = await cl.post(f"{API}/agency/projects/{project_id}/brief",
                          json={"raw_text": "Launch a cold brew for Gen Z."}, headers=H(token))
        print(f"  POST brief                  → {r.status_code}  {r.text[:120]}")

        r = await cl.post(f"{API}/agency/projects/{project_id}/script/write",
                          json={}, headers=H(token))
        print(f"  POST script/write           → {r.status_code}  {r.text[:120]}")

        r = await cl.post(f"{API}/agency/projects/{project_id}/pm/chat",
                          json={"message": "Status?"}, headers=H(token))
        print(f"  POST pm/chat                → {r.status_code}  {r.text[:120]}")

        # Non-cost endpoints must still work
        r = await cl.get(f"{API}/agency/projects/{project_id}/timeline", headers=H(token))
        print(f"  GET timeline (non-cost)     → {r.status_code}  (expected 200)")
        r = await cl.get(f"{API}/agency/dashboard", headers=H(token))
        print(f"  GET dashboard (non-cost)    → {r.status_code}  (expected 200)")

    # ── Scenario 2: user with 500 credits — brief (50cr) should succeed and deduct ──
    print("\n" + "=" * 70)
    print("[2] USER WITH 500 CREDITS — brief_parse (50cr) should succeed, deduct 50")
    print("=" * 70)
    uid, token = await seed("some_credits@test.local", 500)
    project_id = await setup_project(token)
    before = await get_credits("some_credits@test.local")
    print(f"  credits before: {before}")

    async with httpx.AsyncClient(timeout=90) as cl:
        r = await cl.post(f"{API}/agency/projects/{project_id}/brief",
                          json={"raw_text": "Launch a cold brew for Gen Z."}, headers=H(token))
        print(f"  POST brief → {r.status_code}")

    after = await get_credits("some_credits@test.local")
    print(f"  credits after: {after}  (expected 450 if gate deducted 50)")

    # ── Scenario 3: admin user — should bypass charges entirely ──
    print("\n" + "=" * 70)
    print("[3] ADMIN USER — should bypass charge, credits unchanged")
    print("=" * 70)
    admin_email = os.environ.get("ADMIN_EMAILS", "moulik.siddharth@gmail.com").split(",")[0].strip()
    uid, token = await seed(admin_email, 50)  # very low credits
    project_id = await setup_project(token)
    before = await get_credits(admin_email)
    print(f"  admin email: {admin_email}  credits: {before}")

    async with httpx.AsyncClient(timeout=90) as cl:
        r = await cl.post(f"{API}/agency/projects/{project_id}/script/write",
                          json={}, headers=H(token))
        print(f"  POST script/write (100cr normally) → {r.status_code}")

    after = await get_credits(admin_email)
    print(f"  admin credits after: {after}  (expected {before} — admin bypass)")


if __name__ == "__main__":
    asyncio.run(run())
