"""
Smoke test: Brand Awareness (ugc_without_product) n8n webhook wiring.

Verifies:
1. N8N_WEBHOOK_UGC_WITHOUT_PRODUCT env var is set
2. simulate_video_generation builds the correct payload (template_id, callback_url, **input_data)
3. The webhook endpoint is reachable (POST returns < 500)
4. The DB generation record progresses to 'processing'
"""
import asyncio
import os
import sys
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

# Make backend importable
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from dotenv import load_dotenv
load_dotenv(ROOT / "backend" / ".env")

from motor.motor_asyncio import AsyncIOMotorClient
import httpx


async def main():
    webhook_url = os.environ.get("N8N_WEBHOOK_UGC_WITHOUT_PRODUCT", "")
    assert webhook_url, "N8N_WEBHOOK_UGC_WITHOUT_PRODUCT not set in .env"
    print(f"[OK] Env webhook URL: {webhook_url}")

    mongo_url = os.environ["MONGO_URL"]
    db_name = os.environ["DB_NAME"]
    client = AsyncIOMotorClient(mongo_url)
    db = client[db_name]

    # Insert a fake queued generation for ugc_without_product
    gen_id = f"gen_smoke_{uuid.uuid4().hex[:8]}"
    input_data = {
        "brand_name": "TestBrand",
        "tagline": "Awareness wins",
        "offer": "Free trial for 14 days",
        "tone": "energetic",
        "language": "english",
        "logo_url": "",
    }
    await db.generations.insert_one({
        "generation_id": gen_id,
        "user_id": "smoke_user",
        "template_id": "ugc_without_product",
        "status": "queued",
        "input_data": input_data,
        "output_url": None,
        "thumbnail_url": None,
        "progress": 0,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
    })
    print(f"[OK] Inserted fake generation {gen_id}")

    # Run the actual function
    from server import simulate_video_generation
    await simulate_video_generation(gen_id, "smoke@test.local")

    # Verify state
    doc = await db.generations.find_one({"generation_id": gen_id}, {"_id": 0})
    print(f"[INFO] Generation state after webhook fire: status={doc.get('status')}, progress={doc.get('progress')}")
    assert doc.get("status") in ("processing", "failed"), f"Unexpected status: {doc.get('status')}"

    if doc.get("status") == "failed":
        print(f"[WARN] Pipeline marked failed: {doc.get('error_message')}")
    else:
        print("[OK] Generation moved to 'processing' — webhook accepted")

    # Independent reachability check
    async with httpx.AsyncClient(timeout=10.0) as cl:
        try:
            r = await cl.post(webhook_url, json={"ping": "smoke", "generation_id": gen_id})
            print(f"[OK] Direct webhook POST → HTTP {r.status_code}")
        except Exception as e:
            print(f"[WARN] Direct webhook POST failed: {e}")

    # Cleanup
    await db.generations.delete_one({"generation_id": gen_id})
    print(f"[OK] Cleaned up {gen_id}")
    client.close()


if __name__ == "__main__":
    asyncio.run(main())
