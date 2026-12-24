from __future__ import annotations
import uuid
from typing import Dict, Set

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Project, ProjectMembership, ProjectTeam, Team, TeamMembership, User


async def sync_project_flag_sequence(db: AsyncSession) -> None:
    """Keep PostgreSQL projects.project_flag identity sequence >= MAX(project_flag)."""
    await db.execute(
        text(
            "SELECT setval("
            "pg_get_serial_sequence('projects', 'project_flag'), "
            "GREATEST(COALESCE((SELECT MAX(project_flag) FROM projects), 0), 1), "
            "(SELECT EXISTS (SELECT 1 FROM projects))"
            ")"
        )
    )


async def sync_project_flags(db: AsyncSession) -> None:
    """Recompute cached project_flags JSONB arrays on all Team and User rows from relational assignments."""
    await db.flush()

    pt_rows = (
        await db.execute(
            select(ProjectTeam.team_id, Project.project_flag).join(
                Project, Project.id == ProjectTeam.project_id
            )
        )
    ).all()
    team_flag_map: Dict[uuid.UUID, Set[int]] = {}
    for team_id, flag in pt_rows:
        team_flag_map.setdefault(team_id, set()).add(int(flag))

    user_flag_map: Dict[uuid.UUID, Set[int]] = {}
    tm_rows = (await db.execute(select(TeamMembership.user_id, TeamMembership.team_id))).all()
    for user_id, team_id in tm_rows:
        flags = team_flag_map.get(team_id)
        if flags:
            user_flag_map.setdefault(user_id, set()).update(flags)

    pm_rows = (
        await db.execute(
            select(ProjectMembership.user_id, Project.project_flag).join(
                Project, Project.id == ProjectMembership.project_id
            )
        )
    ).all()
    for user_id, flag in pm_rows:
        user_flag_map.setdefault(user_id, set()).add(int(flag))

    for team in (await db.execute(select(Team))).scalars().all():
        target = sorted(team_flag_map.get(team.id, ()))
        if list(team.project_flags or []) != target:
            team.project_flags = target

    for user in (await db.execute(select(User))).scalars().all():
        target = sorted(user_flag_map.get(user.id, ()))
        if list(user.project_flags or []) != target:
            user.project_flags = target
