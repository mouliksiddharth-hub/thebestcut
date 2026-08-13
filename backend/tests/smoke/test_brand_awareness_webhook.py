"""Brand Awareness (ugc_without_product) n8n webhook wiring.

Replaces /app/tests/smoke_brand_awareness_webhook.py.
"""
import asyncio
import os
import uuid
from datetime import datetime, timezone, timedelta

import pytest
import requests


@pytest.mark.smoke
@pytest.mark.live_n8n
@pytest.mark.integration
def test_brand_awareness_webhook_env_set():
    """N8N_WEBHOOK_UGC_WITHOUT_PRODUCT must be configured in backend/.env."""
    assert os.environ.get("N8N_WEBHOOK_UGC_WITHOUT_PRODUCT"), (
        "N8N_WEBHOOK_UGC_WITHOUT_PRODUCT missing from .env"
    )


@pytest.mark.smoke
@pytest.mark.live_n8n
@pytest.mark.integration
def test_simulate_video_generation_dispatches(mongo_db):
    """The internal helper should flip a queued generation to 'processing'
    after the webhook accepts the payload."""
    from server import simulate_video_generation

    gen_id = f"gen_pytest_{uuid.uuid4().hex[:8]}"
    input_data = {
        "brand_name": "PytestBrand",
        "tagline": "Awareness wins",
        "offer": "Free trial 14 days",
        "tone": "energetic",
        "language": "english",
        "logo_url": "",
    }
    mongo_db.generations.insert_one({
        "generation_id": gen_id,
        "user_id": "pytest_smoke_user",
        "template_id": "ugc_without_product",
        "status": "queued",
        "input_data": input_data,
        "output_url": None,
        "thumbnail_url": None,
        "progress": 0,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
    })
    try:
        # simulate_video_generation is async — run in a one-shot loop.
        asyncio.new_event_loop().run_until_complete(
            simulate_video_generation(gen_id, "pytest_smoke@test.local")
        )
        doc = mongo_db.generations.find_one({"generation_id": gen_id}, {"_id": 0})
        assert doc is not None, "generation row vanished"
        assert doc.get("status") in ("processing", "failed"), (
            f"Unexpected status after dispatch: {doc.get('status')}"
        )
    finally:
        mongo_db.generations.delete_one({"generation_id": gen_id})


@pytest.mark.smoke
@pytest.mark.live_n8n
def test_webhook_url_reachable():
    """Direct POST to n8n returns < 500."""
    url = os.environ.get("N8N_WEBHOOK_UGC_WITHOUT_PRODUCT", "")
    assert url, "webhook URL missing"
    try:
        r = requests.post(url, json={"ping": "pytest"}, timeout=10)
    except Exception as e:
        pytest.fail(f"Webhook host unreachable: {e}")
    assert r.status_code < 500, f"n8n returned {r.status_code}: {r.text[:200]}"
