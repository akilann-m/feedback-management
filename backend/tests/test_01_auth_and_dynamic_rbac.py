import uuid
import pytest
from httpx import AsyncClient
from tests.conftest import login_as


@pytest.mark.asyncio
async def test_health_reports_postgres_redis_and_no_ai(client: AsyncClient):
    res = await client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["postgres"] is True
    assert body["redis"] is True
    assert body["ai_enabled"] is False


@pytest.mark.asyncio
async def test_login_logout_revocation_and_dynamic_role_creation(client: AsyncClient):
    data = await login_as(client, "superadmin@opsdesk-test.com")
    assert data["user"]["role"]["slug"] == "super_admin"

    slug = f"qa_lead_{uuid.uuid4().hex[:6]}"
    r_res = await client.post(
        "/rbac/roles",
        json={
            "slug": slug,
            "name": "QA Lead",
            "dashboard_archetype": "developer",
            "ticket_form_mode": "developer",
            "hierarchy_rank": 35,
            "permission_keys": ["ticket:create_internal", "ticket:update_dev_status", "ticket:comment_internal"],
        },
    )
    assert r_res.status_code == 201, r_res.text

    roles_res = await client.get("/rbac/roles")
    assert roles_res.status_code == 200
    assert any(r["slug"] == slug for r in roles_res.json()["data"])

    out = await client.post("/auth/logout")
    assert out.status_code == 200
    me_after = await client.get("/auth/me")
    assert me_after.status_code == 401


@pytest.mark.asyncio
async def test_hierarchy_authority_prevents_junior_creating_admin(client: AsyncClient):
    await login_as(client, "junior@opsdesk-test.com")
    roles = (await client.get("/rbac/roles")).json()["data"]
    admin_role = next(r for r in roles if r["slug"] == "admin")
    res = await client.post(
        "/rbac/users",
        json={
            "name": "Unauthorized User",
            "email": f"unauth_{uuid.uuid4().hex[:5]}@opsdesk-test.com",
            "role_id": admin_role["id"],
            "seniority": "lead",
        },
    )
    assert res.status_code == 403


@pytest.mark.asyncio
async def test_public_registration_client_instant_and_dev_pending_approval(client: AsyncClient):
    client_email = f"newclient_{uuid.uuid4().hex[:6]}@opsdesk-test.com"
    c_res = await client.post(
        "/auth/register",
        json={
            "name": "New Client",
            "email": client_email,
            "password": "Password123",
            "account_type": "client",
        },
    )
    assert c_res.status_code == 201, c_res.text
    assert c_res.json()["pending_approval"] is False
    assert c_res.json()["user"]["role"]["dashboard_archetype"] == "client"

    dev_email = f"newdev_{uuid.uuid4().hex[:6]}@opsdesk-test.com"
    d_res = await client.post(
        "/auth/register",
        json={
            "name": "New Dev",
            "email": dev_email,
            "password": "Password123",
            "account_type": "developer",
        },
    )
    assert d_res.status_code == 201, d_res.text
    assert d_res.json()["pending_approval"] is True

    # Pending dev cannot sign in until approved
    pending_login = await client.post("/auth/login", json={"email": dev_email, "password": "Password123"})
    assert pending_login.status_code == 403


@pytest.mark.asyncio
async def test_self_service_profile_availability_and_password_update(client: AsyncClient):
    await login_as(client, "junior@opsdesk-test.com")
    upd = await client.patch(
        "/auth/profile",
        json={
            "name": "Junior Tester",
            "username": "junior.tester",
            "availability": "on_break",
            "shift": "Afternoon (13:00–22:00)",
            "job_title": "QA Engineer",
            "timezone": "Asia/Kolkata",
            "status_note": "Testing release build",
            "notify_on_assign": False,
        },
    )
    assert upd.status_code == 200, upd.text
    profile = upd.json()["user"]
    assert profile["name"] == "Junior Tester"
    assert profile["username"] == "junior.tester"
    assert profile["initials"] == "JT"
    assert profile["availability"] == "on_break"
    assert profile["shift"] == "Afternoon (13:00–22:00)"
    assert profile["preferences"]["profile"]["job_title"] == "QA Engineer"
    assert profile["preferences"]["notify_on_assign"] is False

    # Sign in using User ID (username) instead of email
    await client.post("/auth/logout")
    uid_login = await client.post("/auth/login", json={"identifier": "junior.tester", "password": "TestPass@2026"})
    assert uid_login.status_code == 200, uid_login.text
    assert uid_login.json()["user"]["username"] == "junior.tester"

    bad_pw = await client.post(
        "/auth/change-password",
        json={"current_password": "wrong-password", "new_password": "NewPassword123"},
    )
    assert bad_pw.status_code == 400

    ok_pw = await client.post(
        "/auth/change-password",
        json={"current_password": "TestPass@2026", "new_password": "NewPassword123"},
    )
    assert ok_pw.status_code == 200, ok_pw.text

    # Restore original password & availability so test user stays predictable
    restore_pw = await client.post(
        "/auth/change-password",
        json={"current_password": "NewPassword123", "new_password": "TestPass@2026"},
    )
    assert restore_pw.status_code == 200
    await client.patch("/auth/profile", json={"availability": "available"})


