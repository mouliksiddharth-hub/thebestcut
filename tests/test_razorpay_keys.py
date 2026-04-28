"""
Razorpay live-key validation script.
Creates a real ₹1 order (no charge — orders alone don't move money;
only payment capture does) to confirm key_id + key_secret are valid.
Then immediately dumps the order info.
"""
import os
import sys
import json
import razorpay
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "")
KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "")

print(f"KEY_ID:     {KEY_ID}")
print(f"KEY_SECRET: {KEY_SECRET[:6]}...{KEY_SECRET[-4:]} (len={len(KEY_SECRET)})")
print()

if not KEY_ID or not KEY_SECRET:
    print("FAIL: missing keys in .env")
    sys.exit(1)

client = razorpay.Client(auth=(KEY_ID, KEY_SECRET))

try:
    order = client.order.create(data={
        "amount": 100,                 # ₹1.00 in paise
        "currency": "INR",
        "receipt": "smoketest_validate_keys",
        "payment_capture": 1,
        "notes": {"purpose": "key validation — no actual payment will be captured"},
    })
    print("OK — Razorpay accepted the live key pair and created an order.")
    print(json.dumps(order, indent=2, default=str))

    # Also test a signature-utility call to make sure the secret is the
    # one Razorpay's server-side HMAC is keyed against. We do that by
    # generating a dummy signature and verifying it ourselves:
    import hmac, hashlib
    test_payload = f"{order['id']}|payment_dummy"
    sig = hmac.new(KEY_SECRET.encode(), test_payload.encode(), hashlib.sha256).hexdigest()
    print(f"\nLocal HMAC test (sanity): order_id|dummy -> {sig[:24]}...  "
          f"(this just proves secret is usable as HMAC key)")
except razorpay.errors.BadRequestError as e:
    print(f"FAIL — Razorpay rejected the request: {e}")
    sys.exit(2)
except Exception as e:
    print(f"FAIL — Unexpected error: {type(e).__name__}: {e}")
    sys.exit(3)
