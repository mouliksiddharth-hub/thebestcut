"""
Smoke test: agency credit-gate.

Confirms:
1. 0-credit non-admin user is BLOCKED (HTTP 402) on every write endpoint.
2. 0-credit user can still GET (read-only demo).
3. Admin (in ADMIN_EMAILS) bypasses everything regardless of credits.
"""
import asyncio
import os
import sys
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
from dotenv import load_dotenv
load_dotenv(ROOT / "backend" / ".env")
from motor.motor_asyncio import AsyncIOMotorClient
import httpx

API = open(ROOT / "frontend" / ".env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]
print(f"[INFO] API: {API}")


async def make_session(db, user_id):
    tok = f"smoke_{uuid.uuid4().hex}"
    await db.user_sessions.insert_one({
        "session_id": uuid.uuid4().hex,
        "user_id": user_id,
        "session_token": tok,
        "expires_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return tok


async def main():
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]

    # ── 1. Create a fresh 0-credit user ──
    free_user = {
        "user_id": f"smoke_free_{uuid.uuid4().hex[:8]}",
        "email": f"smokefree_{uuid.uuid4().hex[:6]}@test.local",
        "name": "Smoke Free User",
        "credits": 0,
        "credits_remaining": 0,
        "tier": "starter",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.users.insert_one(free_user)
    free_token = await make_session(db, free_user["user_id"])
    print(f"[OK] Created 0-credit user: {free_user['email']}")

    # ── 2. Admin user ──
    admin = await db.users.find_one({"email": "nitinraj@t9l.com"}, {"_id": 0})
    admin_token = await make_session(db, admin["user_id"])
    print(f"[OK] Admin session for: {admin['email']}")

    fail_count = 0
    pass_count = 0

    async def try_request(label, token, method, path, expected_status, **kwargs):
        nonlocal pass_count, fail_count
        async with httpx.AsyncClient(cookies={"session_token": token}, timeout=15.0) as cl:
            r = await cl.request(method, f"{API}{path}", **kwargs)
        ok = r.status_code == expected_status
        tag = "[OK]" if ok else "[FAIL]"
        print(f"  {tag} {label:55s} expected {expected_status}, got {r.status_code}")
        if not ok and r.text:
            print(f"        body: {r.text[:150]}")
        if ok:
            pass_count += 1
        else:
            fail_count += 1
        return r

    # ── 3. 0-credit user: writes should ALL return 402 ──
    print("\n── 0-credit user (should 402 on writes, 200 on reads) ──")
    await try_request("0cred POST /agency/create",  free_token, "POST",  "/api/agency/create",  402, json={"name": "Demo"})
    await try_request("0cred GET  /agency/me",      free_token, "GET",   "/api/agency/me",      200)
    await try_request("0cred GET  /agency/templates",free_token, "GET",   "/api/agency/templates", 200)
    await try_request("0cred POST /agency/projects",free_token, "POST",  "/api/agency/projects",402, json={"name": "Demo Proj"})
    await try_request("0cred POST /agency/upload",  free_token, "POST",  "/api/agency/upload",  402, files={"file": ("x.png", b"\x89PNG", "image/png")})
    await try_request("0cred POST /agency/members/invite", free_token, "POST", "/api/agency/members/invite", 402, json={"email": "x@y.com", "role": "client", "name": "Test"})

    # ── 4. Admin: writes should succeed (NOT 402) ──
    print("\n── Admin (must bypass — never 402) ──")
    r = await try_request("admin GET  /agency/me",   admin_token, "GET",  "/api/agency/me",    200)
    r = await try_request("admin POST /agency/projects", admin_token, "POST", "/api/agency/projects", 200, json={"name": f"AdminTest_{uuid.uuid4().hex[:6]}"})
    proj_id = None
    if r.status_code == 200:
        proj_id = r.json().get("project_id")
    if proj_id:
        await try_request(f"admin POST /agency/projects/{{id}}/brief",
                          admin_token, "POST", f"/api/agency/projects/{proj_id}/brief", 200,
                          json={"raw_text": "A coffee brand ad for millennials. Vibrant and modern."})
        await db.projects.delete_one({"project_id": proj_id})
        await db.briefs.delete_many({"project_id": proj_id})

    # ── 5. Top up the free user, retry → should now succeed ──
    print("\n── 0-credit user → topped up to 5000cr → writes should succeed ──")
    await db.users.update_one({"user_id": free_user["user_id"]},
                               {"$set": {"credits_remaining": 5000, "credits": 5000}})
    r = await try_request("topped POST /agency/create", free_token, "POST", "/api/agency/create", 200, json={"name": "After Topup"})

    # ── Cleanup ──
    await db.users.delete_one({"user_id": free_user["user_id"]})
    await db.user_sessions.delete_one({"session_token": free_token})
    await db.user_sessions.delete_one({"session_token": admin_token})
    await db.agencies.delete_many({"created_by": free_user["user_id"]})
    await db.agency_members.delete_many({"user_id": free_user["user_id"]})

    print(f"\n[SUMMARY] passed={pass_count}  failed={fail_count}")
    if fail_count:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
