import os
import asyncpg
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

# Point tests at an isolated opsdesk_test DB so the primary opsdesk DB stays 100% clean
TEST_DB_URL = "postgresql+asyncpg://opsdesk:opsdesk_dev_pass@127.0.0.1:5439/opsdesk_test"
os.environ["DATABASE_URL"] = TEST_DB_URL

from app.core.security import hash_password
from app.db.base import Base
from app.db.seed import seed_initial_data
from app.db.session import get_db
from app.main import app
from app.models import (
    Project,
    ProjectCategory,
    ProjectMembership,
    ProjectModule,
    ProjectTeam,
    Role,
    Team,
    TeamMembership,
    User,
)

test_engine = create_async_engine(TEST_DB_URL, pool_pre_ping=True)
TestSessionLocal = async_sessionmaker(bind=test_engine, class_=AsyncSession, expire_on_commit=False, autoflush=False)


async def _override_get_db():
    async with TestSessionLocal() as session:
        yield session


app.dependency_overrides[get_db] = _override_get_db


@pytest_asyncio.fixture(scope="session", autouse=True)
async def prepare_isolated_test_db():
    # Ensure opsdesk_test database exists
    admin_conn = await asyncpg.connect("postgresql://opsdesk:opsdesk_dev_pass@127.0.0.1:5439/opsdesk")
    exists = await admin_conn.fetchval("SELECT 1 FROM pg_database WHERE datname = 'opsdesk_test'")
    if not exists:
        await admin_conn.execute("CREATE DATABASE opsdesk_test")
    await admin_conn.close()

    # Reset schema in opsdesk_test cleanly
    async with test_engine.begin() as conn:
        await conn.execute(text("DROP SCHEMA public CASCADE"))
        await conn.execute(text("CREATE SCHEMA public"))
        await conn.run_sync(Base.metadata.create_all)

    # Seed system roles/statuses + minimal test fixtures ONLY inside opsdesk_test
    async with TestSessionLocal() as db:
        await seed_initial_data(db)

        from sqlalchemy import select
        roles = {r.slug: r for r in (await db.execute(select(Role))).scalars().all()}
        pw = hash_password("TestPass@2026")

        sa = User(name="Test Admin", email="superadmin@opsdesk-test.com", initials="TA", password_hash=pw, role_id=roles["super_admin"].id, seniority="lead")
        bs = User(name="Test BS", email="bs@opsdesk-test.com", initials="TB", password_hash=pw, role_id=roles["business_support"].id, seniority="lead")
        dev = User(name="Test Junior", email="junior@opsdesk-test.com", initials="TJ", password_hash=pw, role_id=roles["junior_dev"].id, seniority="junior")
        client_a = User(name="Client Alpha", email="clienta@opsdesk-test.com", initials="CA", password_hash=pw, role_id=roles["client"].id, seniority="na")
        db.add_all([sa, bs, dev, client_a])
        await db.flush()

        team = Team(name="Test Squad", team_type="developer", lead_user_id=dev.id)
        db.add(team)
        await db.flush()
        db.add(TeamMembership(team_id=team.id, user_id=dev.id, team_role="member"))

        p_int = Project(code="INT", name="Internal Test Project", space_type="internal", created_by_id=sa.id)
        p_ext_a = Project(code="EXTA", name="External Alpha", space_type="external", client_org_name="Alpha Org", created_by_id=sa.id)
        p_ext_b = Project(code="EXTB", name="External Beta", space_type="external", client_org_name="Beta Org", created_by_id=sa.id)
        db.add_all([p_int, p_ext_a, p_ext_b])
        await db.flush()

        db.add(ProjectMembership(project_id=p_ext_a.id, user_id=client_a.id, assigned_by_id=sa.id))
        db.add(ProjectTeam(project_id=p_ext_a.id, team_id=team.id, assigned_by_id=sa.id))
        from app.services.project_flag_service import sync_project_flags
        await sync_project_flags(db)

        db.add_all([
            ProjectModule(project_id=p_ext_a.id, name="Public Module A", visibility="all", sort_order=1),
            ProjectModule(project_id=p_ext_a.id, name="Internal Infra A", visibility="internal_only", sort_order=2),
            ProjectModule(project_id=p_ext_b.id, name="Beta Only Module", visibility="all", sort_order=1),
            ProjectCategory(project_id=p_ext_a.id, name="Bug A", visibility="all", sort_order=1),
        ])
        await db.commit()

    yield
    await test_engine.dispose()


@pytest_asyncio.fixture
async def client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver/api/v1") as ac:
        yield ac


async def login_as(client: AsyncClient, email: str, password: str = "TestPass@2026"):
    res = await client.post("/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()
