"""
Smoke test for the new delete-project and rename-agency endpoints.

Exercises:
  • PUT /api/agency/rename              — success (admin), 403 (non-admin), 400 (empty)
  • DELETE /api/agency/projects/{id}    — success + cascade, 403 non-owner, 404 missing

Uses the persisted admin account + a freshly-baked non-admin in-the-moment user.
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


async def session_for(db, user_id):
    tok = f"smoke_pd_{uuid.uuid4().hex[:10]}"
    await db.user_sessions.insert_one({
        "session_id": uuid.uuid4().hex, "user_id": user_id, "session_token": tok,
        "expires_at": (datetime.now(timezone.utc)+timedelta(hours=1)).isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return tok


async def main():
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]

    admin = await db.users.find_one({"email": "nitinraj@t9l.com"}, {"_id": 0})
    admin_tok = await session_for(db, admin["user_id"])
    admin_headers = {"Authorization": f"Bearer {admin_tok}"}

    # Fresh non-admin with credits (so they pass the paywall)
    other = {
        "user_id": f"smoke_nonadmin_{uuid.uuid4().hex[:8]}",
        "email": f"nonadmin_{uuid.uuid4().hex[:6]}@test.local",
        "name": "NonAdmin", "credits": 5000, "credits_remaining": 5000,
        "tier": "starter", "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.users.insert_one(other)
    other_tok = await session_for(db, other["user_id"])
    other_headers = {"Authorization": f"Bearer {other_tok}"}

    passed, failed = 0, 0
    async def assert_status(label, method, path, headers, expected, **kwargs):
        nonlocal passed, failed
        async with httpx.AsyncClient(timeout=20.0, headers=headers) as cl:
            r = await cl.request(method, f"{API}{path}", **kwargs)
        ok = r.status_code == expected
        print(f"  {'[OK]' if ok else '[FAIL]'} {label:55s} expected {expected}, got {r.status_code}")
        if not ok: print(f"        body: {r.text[:180]}")
        if ok: passed += 1
        else: failed += 1
        return r

    print("\n── RENAME AGENCY ──")
    # Admin creates an agency (idempotent — returns existing if already created)
    await assert_status("admin POST /agency/create",            "POST",   "/api/agency/create", admin_headers, 200, json={"name": "SmokeAgency"})
    # Admin renames
    await assert_status("admin PUT /agency/rename valid",       "PUT",    "/api/agency/rename", admin_headers, 200, json={"name": "SmokeAgency Renamed"})
    # Empty name → 400
    await assert_status("admin PUT /agency/rename empty→400",    "PUT",    "/api/agency/rename", admin_headers, 400, json={"name": "   "})
    # Non-member → 404 (they have no agency yet)
    await assert_status("nonadmin PUT /agency/rename no-agency→404", "PUT", "/api/agency/rename", other_headers, 404, json={"name": "Ghost"})
    # Unauthenticated → 401
    await assert_status("unauthed PUT /agency/rename→401",      "PUT",    "/api/agency/rename", {}, 401, json={"name": "X"})

    print("\n── DELETE PROJECT ──")
    # Admin creates a project
    async with httpx.AsyncClient(timeout=20.0, headers=admin_headers) as cl:
        r = await cl.post(f"{API}/api/agency/projects", json={"name": f"DeleteTest_{uuid.uuid4().hex[:6]}"})
        proj_id = r.json()["project_id"] if r.status_code == 200 else None
    assert proj_id, "Failed to create test project"
    print(f"  [OK] Seed project created: {proj_id}")

    # Seed child records across every cascade collection so we can verify purge
    seed_records = {
        "briefs": {"brief_id": uuid.uuid4().hex, "project_id": proj_id},
        "brief_attachments": {"attachment_id": uuid.uuid4().hex, "project_id": proj_id},
        "characters": {"character_id": uuid.uuid4().hex, "project_id": proj_id},
        "storyboards": {"storyboard_id": uuid.uuid4().hex, "project_id": proj_id},
        "scripts": {"script_id": uuid.uuid4().hex, "project_id": proj_id},
        "comments": {"comment_id": uuid.uuid4().hex, "project_id": proj_id, "stage": "brief", "text": "x"},
    }
    for coll, doc in seed_records.items():
        await db[coll].insert_one(doc)

    # Non-owner cannot delete → 403
    await assert_status("nonowner DELETE project→403", "DELETE", f"/api/agency/projects/{proj_id}", other_headers, 403)
    # Admin deletes → 200
    r = await assert_status("admin DELETE project→200", "DELETE", f"/api/agency/projects/{proj_id}", admin_headers, 200)
    if r.status_code == 200:
        data = r.json()
        cascade = data.get("cascade", {})
        print(f"        cascade counts: {cascade}")
        # At least the child collections we seeded should show deletes
        for coll in seed_records:
            assert cascade.get(coll, 0) >= 1, f"Cascade {coll} didn't delete seed record"
        print("  [OK] cascade verified across all child collections")
    # Missing → 404
    await assert_status("admin DELETE missing→404", "DELETE", f"/api/agency/projects/gone_{uuid.uuid4().hex[:8]}", admin_headers, 404)

    # Verify project gone from DB
    check = await db.projects.find_one({"project_id": proj_id})
    assert check is None, "Project still in DB after delete"
    print("  [OK] Project record confirmed gone from DB")

    # ── cleanup ──
    await db.users.delete_one({"user_id": other["user_id"]})
    await db.user_sessions.delete_many({"session_token": {"$in": [admin_tok, other_tok]}})
    for coll in seed_records:
        await db[coll].delete_many({"project_id": proj_id})

    print(f"\n[SUMMARY] passed={passed}  failed={failed}")
    if failed: sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
