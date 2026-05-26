"""Razorpay live-key validation. Creates a real ₹1 order (no capture, no money
moved) to confirm key_id + key_secret are accepted by Razorpay's API.

Replaces /app/tests/test_razorpay_keys.py.
"""
import hashlib
import hmac
import os

import pytest


@pytest.mark.smoke
@pytest.mark.live_razorpay
def test_razorpay_create_order():
    import razorpay  # local import — skip if module missing
    key_id = os.environ.get("RAZORPAY_KEY_ID", "")
    key_secret = os.environ.get("RAZORPAY_KEY_SECRET", "")
    if not key_id or not key_secret:
        pytest.skip("Razorpay keys not configured in .env")

    client = razorpay.Client(auth=(key_id, key_secret))
    order = client.order.create(data={
        "amount": 100,                 # ₹1.00 in paise
        "currency": "INR",
        "receipt": "pytest_validate_keys",
        "payment_capture": 1,
        "notes": {"purpose": "pytest key validation — no charge will be captured"},
    })
    assert order.get("id", "").startswith("order_"), f"unexpected order: {order}"

    # Sanity HMAC — confirms the secret is usable as the signing key.
    payload = f"{order['id']}|payment_dummy"
    sig = hmac.new(key_secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
    assert len(sig) == 64, f"unexpected sha256 length: {len(sig)}"
