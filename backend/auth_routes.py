from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel
from datetime import datetime, timezone, timedelta
import uuid
import asyncio
import httpx
import logging
import os

logger = logging.getLogger("auth")

router = APIRouter(prefix="/auth", tags=["auth"])

db = None
require_auth = None

def init(database, auth_func):
    global db, require_auth
    db = database
    require_auth = auth_func


class SessionRequest(BaseModel):
    session_id: str


@router.post("/session")
async def process_session(request: SessionRequest, response: Response):
    """Exchange session_id for session token"""
    data = None
    last_error = None
    for attempt in range(3):
        try:
            async with httpx.AsyncClient() as client_http:
                resp = await client_http.get(
                    "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                    headers={"X-Session-ID": request.session_id}
                )
                if resp.status_code == 200:
                    data = resp.json()
                    break
                else:
                    last_error = f"Status {resp.status_code}"
                    logger.warning(f"Auth session exchange attempt {attempt+1}/3 failed: {last_error}")
        except httpx.RequestError as e:
            last_error = str(e)
            logger.warning(f"Auth session exchange attempt {attempt+1}/3 error: {last_error}")
        if attempt < 2:
            await asyncio.sleep(1)

    if not data:
        logger.error(f"Auth session exchange failed after 3 attempts: {last_error}")
        raise HTTPException(status_code=401, detail="Invalid session")

    email = data.get("email")
    name = data.get("name")
    picture = data.get("picture")
    session_token = data.get("session_token")

    existing_user = await db.users.find_one({"email": email}, {"_id": 0})

    if existing_user:
        user_id = existing_user["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": name, "picture": picture}}
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        new_user = {
            "user_id": user_id,
            "email": email,
            "name": name,
            "picture": picture,
            "tier": "starter",
            "credits_remaining": 0,
            "created_at": datetime.now(timezone.utc).isoformat()
        }
        await db.users.insert_one(new_user)

    session_doc = {
        "session_id": str(uuid.uuid4()),
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.user_sessions.insert_one(session_doc)

    # Link invited agency members (vendors/clients) to this user
    await db.agency_members.update_many(
        {"email": email, "user_id": None},
        {"$set": {"user_id": user_id, "status": "active"}}
    )

    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        secure=True,
        # `lax` (not `none`) — both frontend and backend are served same-origin
        # behind the same Kubernetes ingress / Cloudflare host, so CSRF
        # protection from `lax` is appropriate. Critically, Chrome incognito
        # and Safari ITP both block `samesite=none` cookies set during OAuth
        # callback redirects (treated as third-party), which caused the
        # infinite login loop. `lax` allows the cookie to ride top-level
        # navigations (including the OAuth bounce-back) and works in incognito.
        samesite="lax",
        path="/",
        max_age=7 * 24 * 60 * 60
    )

    user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    # Return the session_token in the response body as well so the frontend
    # can persist it to localStorage and attach it as a `Bearer` header on
    # subsequent requests. This is essential because the Kubernetes/Cloudflare
    # ingress in front of the backend rewrites the `Access-Control-Allow-Origin`
    # response header to `*`, which — combined with `allow_credentials: true` —
    # violates the CORS spec and causes Chrome incognito (strictest mode) to
    # silently drop the `Set-Cookie` header. Bearer tokens in the body
    # bypass this ingress quirk entirely. The cookie path above is kept as
    # a defense-in-depth fallback for clients where it does work.
    user["session_token"] = session_token
    return user


@router.get("/me")
async def get_me(request: Request):
    """Get current user"""
    user = await require_auth(request)
    data = user.model_dump()
    admin_emails = {e.strip().lower() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()}
    data["is_admin"] = (data.get("email") or "").lower() in admin_emails
    return data


@router.post("/logout")
async def logout(request: Request, response: Response):
    """Logout user"""
    session_token = request.cookies.get("session_token")
    if session_token:
        await db.user_sessions.delete_one({"session_token": session_token})
    response.delete_cookie(key="session_token", path="/", samesite="lax", secure=True)
    return {"message": "Logged out successfully"}
