from fastapi import APIRouter

from .auth_router import router as auth_router
from .helpers import clean_username as _clean_username, generate_unique_username as _generate_unique_username
from .profile_router import router as profile_router

router = APIRouter(prefix="/auth", tags=["Authentication"])
router.include_router(auth_router)
router.include_router(profile_router)

__all__ = ["router", "_clean_username", "_generate_unique_username"]
