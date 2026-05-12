"""Smoke test for new delivery endpoints:
  - PUT  /api/agency/projects/{pid}/delivery/final-vendor
  - GET  /api/agency/projects/{pid}/delivery/export
"""
import os, sys, asyncio, json, uuid, secrets
from datetime import datetime, timezone
from motor.motor_asyncio import AsyncIOMotorClient
import httpx

BASE = "http://localhost:8001"
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "test_database")

async def seed_user():
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]
    user_id = f"smk_{uuid.uuid4().hex[:8]}"
    token = secrets.token_urlsafe(32)
    await db.users.insert_one({
        "user_id": user_id,
        "email": f"smoke_{user_id}@local",
        "name": "Smoke Tester",
        "credits": 100000,
        "admin": True,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": token,
        "expires_at": datetime(2099, 1, 1, tzinfo=timezone.utc).isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return user_id, token, db

async def main():
    user_id, token, db = await seed_user()
    headers = {"Authorization": f"Bearer {token}"}
    project_id = f"prj_{uuid.uuid4().hex[:10]}"
    agency_id = f"agc_{uuid.uuid4().hex[:8]}"
    # minimum project doc to satisfy endpoints
    await db.projects.insert_one({
        "project_id": project_id,
        "agency_id": agency_id,
        "name": "Smoke Polish Project",
        "client_email": "client@x.com",
        "status": "in_progress",
        "stages": {"delivery": {"approved": False}},
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": user_id,
    })
    # seed a few related artefacts
    await db.scripts.insert_one({"project_id": project_id, "content": "VO: Hello world", "version": 1})
    await db.characters.insert_one({"project_id": project_id, "character_id": "c1", "name": "Hero", "image_url": "/api/uploads/x.jpg"})
    await db.production_files.insert_one({"project_id": project_id, "file_id": "pf1", "file_url": "/api/uploads/v.mp4", "original_name": "v.mp4", "file_type": "video", "created_at": datetime.now(timezone.utc).isoformat()})
    await db.delivery_files.insert_one({"project_id": project_id, "delivery_file_id": "df1", "file_url": "/api/uploads/final.mp4", "original_name": "final.mp4", "created_at": datetime.now(timezone.utc).isoformat()})

    passed = 0; failed = 0
    async with httpx.AsyncClient(timeout=20) as ac:
        # 1) Set final vendor
        r = await ac.put(f"{BASE}/api/agency/projects/{project_id}/delivery/final-vendor",
                         headers=headers, json={"vendor_email": "alice@vendor.io"})
        if r.status_code == 200 and r.json().get("delivery_final_vendor") == "alice@vendor.io":
            print("[PASS] set final vendor"); passed += 1
        else:
            print(f"[FAIL] set final vendor → {r.status_code} {r.text}"); failed += 1

        # 2) Verify it persisted on the project doc
        r = await ac.get(f"{BASE}/api/agency/projects/{project_id}", headers=headers)
        if r.status_code == 200 and r.json().get("delivery_final_vendor") == "alice@vendor.io":
            print("[PASS] final vendor persisted on project"); passed += 1
        else:
            print(f"[FAIL] final vendor persisted → {r.status_code} {r.text[:200]}"); failed += 1

        # 3) Clear final vendor
        r = await ac.put(f"{BASE}/api/agency/projects/{project_id}/delivery/final-vendor",
                         headers=headers, json={"vendor_email": ""})
        if r.status_code == 200 and r.json().get("delivery_final_vendor") is None:
            print("[PASS] clear final vendor"); passed += 1
        else:
            print(f"[FAIL] clear final vendor → {r.status_code} {r.text}"); failed += 1

        # 4) Export manifest
        r = await ac.get(f"{BASE}/api/agency/projects/{project_id}/delivery/export", headers=headers)
        if r.status_code == 200:
            m = r.json()
            ok = (
                m.get("schema") == "thebestcut.delivery.manifest.v1"
                and m["project"]["project_id"] == project_id
                and m["counts"]["characters"] == 1
                and m["counts"]["production_files"] == 1
                and m["counts"]["delivery_files"] == 1
                and len(m["delivery_files"]) == 1
                and m["delivery_files"][0]["url"] == "/api/uploads/final.mp4"
                and m["script"]["content"] == "VO: Hello world"
            )
            if ok:
                print("[PASS] export manifest content"); passed += 1
            else:
                print(f"[FAIL] export manifest content → {json.dumps(m, default=str)[:500]}"); failed += 1
        else:
            print(f"[FAIL] export manifest → {r.status_code} {r.text}"); failed += 1

        # 5) Unauth attempt
        r = await ac.get(f"{BASE}/api/agency/projects/{project_id}/delivery/export")
        if r.status_code == 401:
            print("[PASS] export requires auth"); passed += 1
        else:
            print(f"[FAIL] export unauth → {r.status_code}"); failed += 1

    # cleanup
    await db.projects.delete_one({"project_id": project_id})
    await db.scripts.delete_one({"project_id": project_id})
    await db.characters.delete_one({"project_id": project_id})
    await db.production_files.delete_one({"project_id": project_id})
    await db.delivery_files.delete_one({"project_id": project_id})
    await db.user_sessions.delete_one({"session_token": token})
    await db.users.delete_one({"user_id": user_id})

    print(f"\n=== {passed}/{passed+failed} passed ===")
    sys.exit(0 if failed == 0 else 1)

if __name__ == "__main__":
    asyncio.run(main())
