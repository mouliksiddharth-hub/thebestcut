from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from datetime import datetime, timezone
import uuid
import logging
import razorpay
import os

logger = logging.getLogger("payments")

router = APIRouter(tags=["payments"])

db = None
require_auth = None
razorpay_client = None
RAZORPAY_KEY_ID = None
PRICING_PACKAGES = None

def init(database, auth_func, rp_client, rp_key_id, pricing):
    global db, require_auth, razorpay_client, RAZORPAY_KEY_ID, PRICING_PACKAGES
    db = database
    require_auth = auth_func
    razorpay_client = rp_client
    RAZORPAY_KEY_ID = rp_key_id
    PRICING_PACKAGES = pricing


class CheckoutRequest(BaseModel):
    package_id: str

class VerifyPaymentRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


@router.get("/pricing")
async def get_pricing():
    """Get pricing packages"""
    return PRICING_PACKAGES


@router.post("/checkout")
async def create_checkout(checkout_request: CheckoutRequest, request: Request):
    """Create Razorpay order"""
    user = await require_auth(request)

    package = PRICING_PACKAGES.get(checkout_request.package_id)
    if not package:
        raise HTTPException(status_code=400, detail="Invalid package")

    if package["price"] == 0:
        raise HTTPException(status_code=400, detail="Free tier doesn't require payment")

    order_data = {
        "amount": package["price"] * 100,
        "currency": "INR",
        "receipt": f"rcpt_{uuid.uuid4().hex[:12]}",
        "payment_capture": 1,
        "notes": {
            "package_id": checkout_request.package_id,
            "user_id": user.user_id
        }
    }

    try:
        order = razorpay_client.order.create(data=order_data)
    except Exception as e:
        logger.error(f"Razorpay order creation failed: {e}")
        raise HTTPException(status_code=500, detail="Payment initialization failed")

    transaction_doc = {
        "transaction_id": f"txn_{uuid.uuid4().hex[:12]}",
        "user_id": user.user_id,
        "order_id": order["id"],
        "amount": package["price"],
        "currency": "INR",
        "package_id": checkout_request.package_id,
        "status": "created",
        "payment_status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.payment_transactions.insert_one(transaction_doc)

    return {
        "order_id": order["id"],
        "amount": order["amount"],
        "currency": order["currency"],
        "key_id": RAZORPAY_KEY_ID,
        "user_name": user.name or "",
        "user_email": user.email
    }


@router.post("/verify-payment")
async def verify_payment(payment: VerifyPaymentRequest, request: Request):
    """Verify Razorpay payment signature and credit user"""
    user = await require_auth(request)

    try:
        razorpay_client.utility.verify_payment_signature({
            "razorpay_order_id": payment.razorpay_order_id,
            "razorpay_payment_id": payment.razorpay_payment_id,
            "razorpay_signature": payment.razorpay_signature
        })
    except razorpay.errors.SignatureVerificationError:
        raise HTTPException(status_code=400, detail="Payment verification failed")

    transaction = await db.payment_transactions.find_one(
        {"order_id": payment.razorpay_order_id},
        {"_id": 0}
    )

    if not transaction:
        raise HTTPException(status_code=404, detail="Transaction not found")

    if transaction.get("payment_status") == "paid":
        return {"status": "already_processed", "message": "Payment already credited"}

    await db.payment_transactions.update_one(
        {"order_id": payment.razorpay_order_id},
        {"$set": {
            "status": "completed",
            "payment_status": "paid",
            "payment_id": payment.razorpay_payment_id,
            "paid_at": datetime.now(timezone.utc).isoformat()
        }}
    )

    package = PRICING_PACKAGES.get(transaction["package_id"])
    if package:
        credits_to_add = package["credits"]
        await db.users.update_one(
            {"user_id": user.user_id},
            {
                "$inc": {"credits_remaining": credits_to_add},
                "$set": {"tier": transaction["package_id"]}
            }
        )

    return {
        "status": "success",
        "message": f"Payment verified! {package['credits']} credits added.",
        "credits_added": package["credits"] if package else 0
    }
