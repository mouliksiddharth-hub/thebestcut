"""Back-compat shim — the implementation now lives in /app/backend/agency/.

Kept so that `from agency_routes import router, init` continues to work
without needing to touch server.py.
"""
from agency import router, init  # noqa: F401

__all__ = ["router", "init"]
