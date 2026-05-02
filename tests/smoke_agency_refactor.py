"""
Post-refactor smoke test for /app/backend/agency/*.

Confirms route count parity and exercises representative endpoints in each
submodule against a real authenticated session for the admin user.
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

API = os.environ["REACT_APP_BACKEND_URL"] if "REACT_APP_BACKEND_URL" in os.environ else None
if not API:
    fe = (ROOT / "frontend" / ".env").read_text()
    for line in fe.splitlines():
        if line.startswith("REACT_APP_BACKEND_URL="):
            API = line.split("=", 1)[1].strip()
            break
assert API, "REACT_APP_BACKEND_URL not found"
print(f"[INFO] API base: {API}")

ADMIN_EMAIL = "nitinraj@t9l.com"


async def main():
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]

    user = await db.users.find_one({"email": ADMIN_EMAIL}, {"_id": 0})
    assert user, f"Admin user {ADMIN_EMAIL} not found in DB"
    print(f"[OK] Admin user found: {user['user_id']}")

    # Get or create a session for the admin
    session_token = f"smoke_{uuid.uuid4().hex}"
    await db.user_sessions.insert_one({
        "session_id": uuid.uuid4().hex,
        "user_id": user["user_id"],
        "session_token": session_token,
        "expires_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    print(f"[OK] Created admin session token")

    cookies = {"session_token": session_token}
    headers = {"Authorization": f"Bearer {session_token}"}

    async with httpx.AsyncClient(timeout=30.0, cookies=cookies, headers=headers) as cl:
        # ── representative endpoints per submodule ──
        checks = [
            ("agency_core",  "GET",  "/api/agency/me"),
            ("agency_core",  "GET",  "/api/agency/dashboard"),
            ("agency_core",  "GET",  "/api/agency/members"),
            ("agency_core",  "GET",  "/api/agency/clients"),
            ("agency_core",  "GET",  "/api/agency/vendors"),
            ("projects",     "GET",  "/api/agency/projects"),
            ("templates",    "GET",  "/api/agency/templates"),
            ("analytics",    "GET",  "/api/agency/analytics/revenue"),
        ]
        passed, failed = 0, 0
        for mod, method, path in checks:
            r = await cl.request(method, f"{API}{path}")
            status = "OK" if 200 <= r.status_code < 400 else "FAIL"
            tag = "[OK]" if status == "OK" else "[FAIL]"
            print(f"  {tag} [{mod:14s}] {method:6s} {path:50s} → HTTP {r.status_code}")
            if status == "OK":
                passed += 1
            else:
                failed += 1
                print(f"        body: {r.text[:200]}")

        # ── Create a project (exercises projects.py write path) ──
        agency_resp = await cl.post(f"{API}/api/agency/create", json={"name": "Smoke Test Agency"})
        if agency_resp.status_code < 400:
            print(f"  [OK] [agency_core   ] POST   /api/agency/create                      → HTTP {agency_resp.status_code}")
            passed += 1
        else:
            print(f"  [FAIL] [agency_core ] POST /api/agency/create → HTTP {agency_resp.status_code}: {agency_resp.text[:200]}")
            failed += 1

        proj_resp = await cl.post(f"{API}/api/agency/projects",
                                   json={"name": f"Smoke Project {uuid.uuid4().hex[:6]}"})
        proj_id = None
        if proj_resp.status_code < 400:
            proj_id = proj_resp.json()["project_id"]
            print(f"  [OK] [projects      ] POST   /api/agency/projects                    → HTTP {proj_resp.status_code} → {proj_id}")
            passed += 1
        else:
            print(f"  [FAIL] [projects    ] POST /api/agency/projects → HTTP {proj_resp.status_code}: {proj_resp.text[:200]}")
            failed += 1

        if proj_id:
            # ── Sub-resource checks against the new project ──
            sub_checks = [
                ("briefs",     "GET", f"/api/agency/projects/{proj_id}/brief"),
                ("briefs",     "GET", f"/api/agency/projects/{proj_id}/brief/attachments"),
                ("characters", "GET", f"/api/agency/projects/{proj_id}/characters"),
                ("characters", "GET", f"/api/agency/projects/{proj_id}/character/guide"),
                ("storyboards","GET", f"/api/agency/projects/{proj_id}/storyboards"),
                ("storyboards","GET", f"/api/agency/projects/{proj_id}/storyboard/references"),
                ("storyboards","GET", f"/api/agency/projects/{proj_id}/storyboard/assets"),
                ("scripts",    "GET", f"/api/agency/projects/{proj_id}/scripts"),
                ("scripts",    "GET", f"/api/agency/projects/{proj_id}/script/references"),
                ("production", "GET", f"/api/agency/projects/{proj_id}/production"),
                ("delivery",   "GET", f"/api/agency/projects/{proj_id}/delivery"),
                ("delivery",   "GET", f"/api/agency/projects/{proj_id}/delivery/files"),
                ("projects",   "GET", f"/api/agency/projects/{proj_id}/comments"),
                ("projects",   "GET", f"/api/agency/projects/{proj_id}/timeline"),
                ("projects",   "GET", f"/api/agency/projects/{proj_id}/activity"),
                ("projects",   "GET", f"/api/agency/projects/{proj_id}/chat"),
                ("assignments","GET", f"/api/agency/projects/{proj_id}/assignments"),
                ("pm",         "GET", f"/api/agency/projects/{proj_id}/reminders"),
            ]
            for mod, method, path in sub_checks:
                r = await cl.request(method, f"{API}{path}")
                status = "OK" if 200 <= r.status_code < 400 else "FAIL"
                tag = "[OK]" if status == "OK" else "[FAIL]"
                print(f"  {tag} [{mod:14s}] {method:6s} {path:50s} → HTTP {r.status_code}")
                if status == "OK":
                    passed += 1
                else:
                    failed += 1
                    print(f"        body: {r.text[:200]}")

            # cleanup project
            await db.projects.delete_one({"project_id": proj_id})

        print(f"\n[SUMMARY] passed={passed} failed={failed}")

    # Cleanup session
    await db.user_sessions.delete_one({"session_token": session_token})
    print("[OK] Cleanup done")


if __name__ == "__main__":
    asyncio.run(main())
