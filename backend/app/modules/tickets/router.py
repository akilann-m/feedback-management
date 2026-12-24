from fastapi import APIRouter

from .analytics_export_router import router as analytics_export_router
from .comments_meetings_router import router as comments_meetings_router
from .schemas import TicketCreate
from .tickets_router import create_ticket, router as tickets_router

router = APIRouter(tags=["Manual Ticketing, Feedback & Meeting Notes"])
router.include_router(analytics_export_router)
router.include_router(tickets_router)
router.include_router(comments_meetings_router)

__all__ = ["router", "TicketCreate", "create_ticket"]
