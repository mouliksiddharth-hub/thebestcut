from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from datetime import datetime, timezone, timedelta
import uuid
import asyncio
import httpx
import logging
import os
import secrets
from urllib.parse import urlencode

logger = logging.getLogger("auth")

router = APIRouter(prefix="/auth", tags=["auth"])

db = None
require_auth = None

def init(database, auth_func):
    global db, require_auth
    db = database
    require_auth = auth_func


# REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS,
# THIS BREAKS THE AUTH. The redirect_uri sent to Google MUST be derived
# from the live request origin so preview and prod both work without code
# changes — and MUST exactly match what's registered in Google Cloud Console.
GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"


def _google_redirect_uri(request: Request) -> str:
    """Build the OAuth redirect URI from the live request origin.

    Must exactly match an entry in Google Cloud Console → OAuth client →
    "Authorized redirect URIs". Currently registered:
      - https://thebestcut.com/api/auth/google/callback
      - https://bestcut-continue.preview.emergentagent.com/api/auth/google/callback

    The backend runs behind a Kubernetes/Cloudflare ingress that terminates
    TLS, so `request.url.scheme` is `http` internally. We honour the
    `X-Forwarded-Proto` header (set by the ingress) — and default to
    `https` so we never accidentally hand Google an `http://` URI it
    rejects as "redirect_uri_mismatch".
    """
    proto = request.headers.get("x-forwarded-proto", "https").split(",")[0].strip()
    host = request.headers.get("x-forwarded-host") or request.url.netloc
    return f"{proto}://{host}/api/auth/google/callback"


# Allowlist of frontend origins we'll bounce users back to after OAuth.
# Pulled from env (comma-separated) so each environment can extend it
# without code changes. We always include the request's own derived
# origin as a fallback, so preview keeps working unchanged.
_DEFAULT_FRONTEND_ORIGINS = (
    "https://thebestcut.com,"
    "https://www.thebestcut.com,"
    "https://bestcut-continue.preview.emergentagent.com,"
    "https://bestcut-continue.emergent.host"
)


def _allowed_frontend_origins() -> set[str]:
    raw = os.environ.get("ALLOWED_FRONTEND_ORIGINS") or _DEFAULT_FRONTEND_ORIGINS
    return {o.strip().rstrip("/") for o in raw.split(",") if o.strip()}


def _safe_return_origin(candidate: str | None, request: Request) -> str:
    """Return `candidate` only if it's in the allowlist, else derive from request."""
    if candidate:
        c = candidate.strip().rstrip("/")
        if c in _allowed_frontend_origins():
            return c
        logger.warning(f"return_origin {c!r} not in allowlist — falling back to request host")
    proto = request.headers.get("x-forwarded-proto", "https").split(",")[0].strip()
    host = request.headers.get("x-forwarded-host") or request.url.netloc
    return f"{proto}://{host}"


@router.get("/google/login")
async def google_login(request: Request, redirect: str = "/dashboard", return_origin: str = ""):
    """Kick off the Google OAuth Authorization Code flow.

    Issues a CSRF-protection `state` token, stashes the user's post-login
    redirect target alongside it in MongoDB (5-min TTL), and redirects the
    browser to Google's consent screen.

    `return_origin` (validated against allowlist) lets the frontend tell us
    which host to bounce the user back to. Critical in production where the
    user's custom domain (thebestcut.com) differs from the deployment host
    (bestcut-continue.emergent.host) that REACT_APP_BACKEND_URL points at.
    """
    client_id = os.environ.get("GOOGLE_CLIENT_ID")
    if not client_id:
        raise HTTPException(status_code=500, detail="Google OAuth not configured")

    safe_origin = _safe_return_origin(return_origin or None, request)

    state = secrets.token_urlsafe(32)
    await db.oauth_login_states.insert_one({
        "state": state,
        "redirect": redirect,
        "return_origin": safe_origin,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat(),
    })

    params = {
        "client_id": client_id,
        "redirect_uri": _google_redirect_uri(request),
        "response_type": "code",
        "scope": "openid email profile",
        "access_type": "online",
        "prompt": "select_account",
        "state": state,
    }
    return RedirectResponse(f"{GOOGLE_AUTHORIZE_URL}?{urlencode(params)}")


@router.get("/google/callback")
async def google_callback(request: Request, code: str = "", state: str = ""):
    """Handle Google's redirect after consent.

    Exchanges the authorization code for tokens, fetches userinfo, upserts
    the user record (preserving credits/tier/admin flags via email match),
    then mints a one-time `session_id` we hand to the SPA. The frontend
    `AuthCallback.jsx` already calls `POST /api/auth/session` with that id,
    which validates it below and returns the persistent session_token —
    so the entire downstream auth flow keeps working unchanged.
    """
    if not code or not state:
        raise HTTPException(status_code=400, detail="Missing code or state")

    state_doc = await db.oauth_login_states.find_one({"state": state}, {"_id": 0})
    if not state_doc:
        raise HTTPException(status_code=400, detail="Invalid or expired state")
    if datetime.fromisoformat(state_doc["expires_at"]) < datetime.now(timezone.utc):
        await db.oauth_login_states.delete_one({"state": state})
        raise HTTPException(status_code=400, detail="State expired, please log in again")
    await db.oauth_login_states.delete_one({"state": state})

    client_id = os.environ.get("GOOGLE_CLIENT_ID")
    client_secret = os.environ.get("GOOGLE_CLIENT_SECRET")
    if not client_id or not client_secret:
        raise HTTPException(status_code=500, detail="Google OAuth not configured")

    async with httpx.AsyncClient(timeout=15.0) as cl:
        tok_resp = await cl.post(GOOGLE_TOKEN_URL, data={
            "code": code,
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": _google_redirect_uri(request),
            "grant_type": "authorization_code",
        })
        if tok_resp.status_code != 200:
            logger.error(f"Google token exchange failed: {tok_resp.status_code} {tok_resp.text[:200]}")
            raise HTTPException(status_code=400, detail="Token exchange failed")
        access_token = tok_resp.json().get("access_token")

        ui_resp = await cl.get(GOOGLE_USERINFO_URL, headers={"Authorization": f"Bearer {access_token}"})
        if ui_resp.status_code != 200:
            raise HTTPException(status_code=400, detail="Failed to fetch user info")
        ui = ui_resp.json()

    email = (ui.get("email") or "").lower()
    if not email:
        raise HTTPException(status_code=400, detail="No email returned by Google")

    # Persist a one-time session_id mapping → user info, exchanged by
    # `POST /api/auth/session` in the existing flow. 5-minute TTL.
    one_time_id = secrets.token_urlsafe(32)
    await db.oauth_login_sessions.insert_one({
        "session_id": one_time_id,
        "email": email,
        "name": ui.get("name") or email.split("@")[0],
        "picture": ui.get("picture"),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat(),
    })

    # The SPA's existing AuthCallback page already handles `#session_id=...`
    # in the URL fragment, so by sending the user back to the SAME path that
    # already worked under Emergent we get zero frontend changes.
    target = state_doc.get("redirect") or "/dashboard"
    if not target.startswith("/"):
        target = "/dashboard"
    # Prefer the frontend origin the user came from (validated at /login time);
    # fall back to deriving from the callback request if it's missing (e.g.
    # stale state docs from before this change rolled out).
    origin = state_doc.get("return_origin") or _safe_return_origin(None, request)
    return RedirectResponse(f"{origin}{target}#session_id={one_time_id}")


class SessionRequest(BaseModel):
    session_id: str


@router.post("/session")
async def process_session(request: SessionRequest, response: Response):
    """Exchange a one-time session_id for a persistent session_token.

    Handles BOTH sources of session_id transparently:
      1. NEW path — internal one-time IDs minted by our `/google/callback`
         endpoint above (looked up in MongoDB collection
         `oauth_login_sessions`). This is the active first-party Google flow.
      2. LEGACY path — Emergent-managed OAuth (`demobackend.emergentagent.com`).
         Kept as a fallback so any in-flight Emergent sessions during cutover
         still work.
    """
    data = None
    # Path 1 — our own one-time session id
    oauth_row = await db.oauth_login_sessions.find_one({"session_id": request.session_id}, {"_id": 0})
    if oauth_row:
        if datetime.fromisoformat(oauth_row["expires_at"]) < datetime.now(timezone.utc):
            await db.oauth_login_sessions.delete_one({"session_id": request.session_id})
            raise HTTPException(status_code=401, detail="Login link expired, please sign in again")
        await db.oauth_login_sessions.delete_one({"session_id": request.session_id})  # single-use
        data = {
            "email": oauth_row["email"],
            "name": oauth_row.get("name"),
            "picture": oauth_row.get("picture"),
            "session_token": secrets.token_urlsafe(32),  # mint a fresh long-lived token
        }

    # Path 2 — legacy Emergent flow (kept as a fallback for any unfinished sessions)
    if not data:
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
