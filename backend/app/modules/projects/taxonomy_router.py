from __future__ import annotations
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import check_project_permission, get_current_user
from app.db.session import get_db
from app.models import ProjectCategory, ProjectModule, User
from app.services.audit_service import record_audit

from .schemas import CategoryCreate, CategoryUpdate, ModuleCreate, ModuleUpdate
from .serializers import get_project_or_404

router = APIRouter()


@router.get("/projects/{project_id}/modules")
async def list_project_modules(
    project_id: uuid.UUID,
    include_archived: bool = Query(False),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    role, _ = await check_project_permission(db, user, proj)

    stmt = select(ProjectModule).where(ProjectModule.project_id == proj.id)
    if not include_archived:
        stmt = stmt.where(ProjectModule.status == "active")
    if role.dashboard_archetype == "client":
        stmt = stmt.where(ProjectModule.visibility == "all")
    stmt = stmt.order_by(ProjectModule.sort_order.asc(), ProjectModule.name.asc())
    mods = (await db.execute(stmt)).scalars().all()
    return {
        "data": [
            {
                "id": str(m.id),
                "project_id": str(m.project_id),
                "name": m.name,
                "description": m.description,
                "visibility": m.visibility,
                "default_team_id": str(m.default_team_id) if m.default_team_id else None,
                "default_assignee_id": str(m.default_assignee_id) if m.default_assignee_id else None,
                "sort_order": m.sort_order,
                "status": m.status,
                "created_at": m.created_at.isoformat(),
            }
            for m in mods
        ]
    }


@router.post("/projects/{project_id}/modules", status_code=status.HTTP_201_CREATED)
async def create_project_module(
    project_id: uuid.UUID,
    payload: ModuleCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "taxonomy:manage")

    dup = (
        await db.execute(
            select(ProjectModule).where(
                ProjectModule.project_id == proj.id,
                ProjectModule.name == payload.name.strip(),
            )
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=400, detail=f"Module '{payload.name}' already exists in this project")

    mod = ProjectModule(
        project_id=proj.id,
        name=payload.name.strip(),
        description=payload.description,
        visibility=payload.visibility,
        default_team_id=payload.default_team_id,
        default_assignee_id=payload.default_assignee_id,
        sort_order=payload.sort_order,
    )
    db.add(mod)
    await db.flush()
    await record_audit(
        db,
        actor=user,
        action="module.created",
        entity_type="project_module",
        entity_id=str(mod.id),
        project_id=proj.id,
        module_name=mod.name,
        what_changed=f"Added exclusive module '{mod.name}' to '{proj.name}'",
    )
    await db.commit()
    return {"status": "success", "module_id": str(mod.id)}


@router.patch("/projects/{project_id}/modules/{module_id}")
async def update_project_module(
    project_id: uuid.UUID,
    module_id: uuid.UUID,
    payload: ModuleUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "taxonomy:manage")

    mod = (
        await db.execute(
            select(ProjectModule).where(ProjectModule.id == module_id, ProjectModule.project_id == proj.id)
        )
    ).scalar_one_or_none()
    if not mod:
        raise HTTPException(status_code=404, detail="Module not found")

    if payload.name is not None:
        mod.name = payload.name.strip()
    if payload.description is not None:
        mod.description = payload.description
    if payload.visibility is not None:
        mod.visibility = payload.visibility
    if payload.default_team_id is not None:
        mod.default_team_id = payload.default_team_id
    if payload.default_assignee_id is not None:
        mod.default_assignee_id = payload.default_assignee_id
    if payload.sort_order is not None:
        mod.sort_order = payload.sort_order
    if payload.status is not None:
        mod.status = payload.status

    await record_audit(
        db,
        actor=user,
        action="module.updated",
        entity_type="project_module",
        entity_id=str(mod.id),
        project_id=proj.id,
        module_name=mod.name,
        what_changed=f"Updated module '{mod.name}' ({mod.status})",
    )
    await db.commit()
    return {"status": "success"}


@router.delete("/projects/{project_id}/modules/{module_id}")
async def delete_project_module(
    project_id: uuid.UUID,
    module_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "taxonomy:manage")

    mod = (
        await db.execute(
            select(ProjectModule).where(ProjectModule.id == module_id, ProjectModule.project_id == proj.id)
        )
    ).scalar_one_or_none()
    if not mod:
        raise HTTPException(status_code=404, detail="Module not found")

    mname = mod.name
    await db.delete(mod)
    await record_audit(
        db,
        actor=user,
        action="module.deleted",
        entity_type="project_module",
        entity_id=str(module_id),
        project_id=proj.id,
        module_name=mname,
        what_changed=f"Deleted module '{mname}' from '{proj.name}'",
    )
    await db.commit()
    return {"status": "success"}


@router.get("/projects/{project_id}/categories")
async def list_project_categories(
    project_id: uuid.UUID,
    include_archived: bool = Query(False),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    role, _ = await check_project_permission(db, user, proj)

    stmt = select(ProjectCategory).where(ProjectCategory.project_id == proj.id)
    if not include_archived:
        stmt = stmt.where(ProjectCategory.status == "active")
    if role.dashboard_archetype == "client":
        stmt = stmt.where(ProjectCategory.visibility == "all")
    stmt = stmt.order_by(ProjectCategory.sort_order.asc(), ProjectCategory.name.asc())
    cats = (await db.execute(stmt)).scalars().all()
    return {
        "data": [
            {
                "id": str(c.id),
                "project_id": str(c.project_id),
                "name": c.name,
                "description": c.description,
                "visibility": c.visibility,
                "default_severity": c.default_severity,
                "sort_order": c.sort_order,
                "status": c.status,
                "created_at": c.created_at.isoformat(),
            }
            for c in cats
        ]
    }


@router.post("/projects/{project_id}/categories", status_code=status.HTTP_201_CREATED)
async def create_project_category(
    project_id: uuid.UUID,
    payload: CategoryCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "taxonomy:manage")

    dup = (
        await db.execute(
            select(ProjectCategory).where(
                ProjectCategory.project_id == proj.id,
                ProjectCategory.name == payload.name.strip(),
            )
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=400, detail=f"Category '{payload.name}' already exists in this project")

    cat = ProjectCategory(
        project_id=proj.id,
        name=payload.name.strip(),
        description=payload.description,
        visibility=payload.visibility,
        default_severity=payload.default_severity,
        sort_order=payload.sort_order,
    )
    db.add(cat)
    await db.flush()
    await record_audit(
        db,
        actor=user,
        action="category.created",
        entity_type="project_category",
        entity_id=str(cat.id),
        project_id=proj.id,
        what_changed=f"Added exclusive category '{cat.name}' to '{proj.name}'",
    )
    await db.commit()
    return {"status": "success", "category_id": str(cat.id)}


@router.patch("/projects/{project_id}/categories/{category_id}")
async def update_project_category(
    project_id: uuid.UUID,
    category_id: uuid.UUID,
    payload: CategoryUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "taxonomy:manage")

    cat = (
        await db.execute(
            select(ProjectCategory).where(ProjectCategory.id == category_id, ProjectCategory.project_id == proj.id)
        )
    ).scalar_one_or_none()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found")

    if payload.name is not None:
        cat.name = payload.name.strip()
    if payload.description is not None:
        cat.description = payload.description
    if payload.visibility is not None:
        cat.visibility = payload.visibility
    if payload.default_severity is not None:
        cat.default_severity = payload.default_severity
    if payload.sort_order is not None:
        cat.sort_order = payload.sort_order
    if payload.status is not None:
        cat.status = payload.status

    await db.commit()
    return {"status": "success"}


@router.delete("/projects/{project_id}/categories/{category_id}")
async def delete_project_category(
    project_id: uuid.UUID,
    category_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = await get_project_or_404(db, project_id)
    await check_project_permission(db, user, proj, "taxonomy:manage")

    cat = (
        await db.execute(
            select(ProjectCategory).where(ProjectCategory.id == category_id, ProjectCategory.project_id == proj.id)
        )
    ).scalar_one_or_none()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found")

    cname = cat.name
    await db.delete(cat)
    await record_audit(
        db,
        actor=user,
        action="category.deleted",
        entity_type="project_category",
        entity_id=str(category_id),
        project_id=proj.id,
        what_changed=f"Deleted category '{cname}' from '{proj.name}'",
    )
    await db.commit()
    return {"status": "success"}
