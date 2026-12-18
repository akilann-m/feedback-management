from fastapi import APIRouter

from .projects_router import router as projects_router
from .schema_hub_router import router as schema_hub_router
from .statuses_router import router as statuses_router
from .taxonomy_router import router as taxonomy_router

router = APIRouter(tags=["Spaces, Projects, Taxonomies & Statuses"])
router.include_router(projects_router)
router.include_router(taxonomy_router)
router.include_router(statuses_router)
router.include_router(schema_hub_router)
