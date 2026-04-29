"""Exploratory tour of the Agency Mode API as a logged-in test user."""
import asyncio, os, httpx, json
from datetime import datetime, timezone, timedelta
from dotenv import load_dotenv
load_dotenv("/app/backend/.env")
from motor.motor_asyncio import AsyncIOMotorClient

API = "http://localhost:8001/api"


async def get_session():
    c = AsyncIOMotorClient(os.environ["MONGO_URL"])
    db = c[os.environ["DB_NAME"]]
    sess = await db.user_sessions.find_one({}, sort=[("created_at", -1)])
    c.close()
    return sess["session_token"]


def H(t):
    return {"Authorization": f"Bearer {t}", "Content-Type": "application/json"}


async def explore():
    token = await get_session()
    print(f"Using token: {token[:20]}…\n")

    async with httpx.AsyncClient(timeout=120) as c:
        results = {}

        # Step 1 — Who am I
        r = await c.get(f"{API}/agency/me", headers=H(token))
        results["GET /agency/me"] = (r.status_code, r.text[:200])

        # Step 2 — Dashboard
        r = await c.get(f"{API}/agency/dashboard", headers=H(token))
        results["GET /agency/dashboard"] = (r.status_code, r.text[:300])

        # Step 3 — List projects (initial)
        r = await c.get(f"{API}/agency/projects", headers=H(token))
        results["GET /agency/projects (before create)"] = (r.status_code, r.text[:200])

        # Step 4 — Try to create an agency account if needed
        r = await c.post(f"{API}/agency/create", json={"name": "Smoke Test Agency"}, headers=H(token))
        results["POST /agency/create"] = (r.status_code, r.text[:200])

        # Step 5 — Create a project
        r = await c.post(f"{API}/agency/projects", json={
            "name": "Demo Project — Skincare Q3",
            "client_name": "Acme Skincare",
            "campaign_type": "Product Launch",
            "deadline": "2026-06-30",
            "budget": 250000
        }, headers=H(token))
        results["POST /agency/projects"] = (r.status_code, r.text[:300])
        project_id = None
        if r.status_code == 200:
            project_id = r.json().get("project_id") or r.json().get("id")

        if project_id:
            # Step 6 — Submit a brief
            r = await c.post(f"{API}/agency/projects/{project_id}/brief", json={
                "objective": "Launch the new vitamin-C serum",
                "target_audience": "Urban women 22-35, beauty-conscious",
                "key_message": "Bright skin in 7 days, naturally",
                "tone": "Confident, warm",
                "platform": "Instagram, YouTube Shorts",
                "duration": "30s"
            }, headers=H(token))
            results[f"POST /agency/projects/{project_id}/brief"] = (r.status_code, r.text[:300])

            # Step 7 — Get brief back
            r = await c.get(f"{API}/agency/projects/{project_id}/brief", headers=H(token))
            results["GET …/brief"] = (r.status_code, r.text[:200])

            # Step 8 — Try character AI suggest (need a character first)
            r = await c.post(f"{API}/agency/projects/{project_id}/characters", json={
                "name": "Hero — Maya",
                "role": "Lead",
                "description": "South Asian female, 25, confident, warm"
            }, headers=H(token))
            results[f"POST …/characters"] = (r.status_code, r.text[:300])
            char_id = None
            if r.status_code == 200:
                char_id = r.json().get("character_id") or r.json().get("id")

            if char_id:
                r = await c.post(f"{API}/agency/projects/{project_id}/characters/{char_id}/ai-suggest", headers=H(token))
                results[f"POST …/characters/{char_id[:8]}/ai-suggest"] = (r.status_code, r.text[:300])

            # Step 9 — Character guide write
            r = await c.post(f"{API}/agency/projects/{project_id}/character/guide/write", json={}, headers=H(token))
            results["POST …/character/guide/write"] = (r.status_code, r.text[:300])

            # Step 10 — Script write
            r = await c.post(f"{API}/agency/projects/{project_id}/script/write", json={}, headers=H(token))
            results["POST …/script/write"] = (r.status_code, r.text[:300])

            # Step 11 — Storyboard generate
            r = await c.post(f"{API}/agency/projects/{project_id}/storyboard/generate", json={}, headers=H(token))
            results["POST …/storyboard/generate"] = (r.status_code, r.text[:300])

            # Step 12 — Timeline & activity
            r = await c.get(f"{API}/agency/projects/{project_id}/timeline", headers=H(token))
            results["GET …/timeline"] = (r.status_code, r.text[:200])

            r = await c.get(f"{API}/agency/projects/{project_id}/activity", headers=H(token))
            results["GET …/activity"] = (r.status_code, r.text[:200])

            # Step 13 — PM chat
            r = await c.post(f"{API}/agency/projects/{project_id}/pm/chat",
                              json={"message": "What's the status of my project?"},
                              headers=H(token))
            results["POST …/pm/chat"] = (r.status_code, r.text[:300])

            # Step 14 — Templates
            r = await c.get(f"{API}/agency/templates", headers=H(token))
            results["GET /agency/templates"] = (r.status_code, r.text[:200])

            # Step 15 — Revenue analytics
            r = await c.get(f"{API}/agency/analytics/revenue", headers=H(token))
            results["GET /agency/analytics/revenue"] = (r.status_code, r.text[:200])

    print("=" * 80)
    print(f"{'ENDPOINT':<55}  {'STATUS':<8}  RESPONSE PREVIEW")
    print("=" * 80)
    for k, (s, body) in results.items():
        ok = "OK" if 200 <= s < 300 else "FAIL"
        print(f"{k:<55}  {s} {ok:<5}  {body[:100]}")


if __name__ == "__main__":
    asyncio.run(explore())
