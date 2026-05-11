"""Agency package — all routes live on a single shared APIRouter.

Importing each submodule here triggers its `@s.router.<method>(...)` decorators
so every route is registered. Order does not matter for FastAPI route lookup.
"""
from ._shared import router, init

# Import-side-effect registrations (each module decorates `s.router`)
from . import (
    agency_core,
    projects,
    briefs,
    characters,
    storyboards,
    scripts,
    production,
    delivery,
    templates,
    assignments,
    pm,
    analytics,
)

__all__ = ["router", "init"]
