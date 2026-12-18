import uuid
import pytest
from httpx import AsyncClient
from tests.conftest import login_as


@pytest.mark.asyncio
async def test_client_space_and_project_isolation(client: AsyncClient):
    await login_as(client, "clienta@opsdesk-test.com")
    proj_res = await client.get("/projects")
    assert proj_res.status_code == 200
    codes = {p["code"] for p in proj_res.json()["data"]}
    assert codes == {"EXTA"}

    await login_as(client, "superadmin@opsdesk-test.com")
    all_projects = (await client.get("/projects")).json()["data"]
    p_int = next(p for p in all_projects if p["code"] == "INT")
    p_ext_b = next(p for p in all_projects if p["code"] == "EXTB")
    p_ext_a = next(p for p in all_projects if p["code"] == "EXTA")

    await login_as(client, "clienta@opsdesk-test.com")
    assert (await client.get(f"/projects/{p_int['id']}")).status_code == 403
    assert (await client.get(f"/projects/{p_ext_b['id']}")).status_code == 403
    assert (await client.get(f"/projects/{p_ext_a['id']}")).status_code == 200


@pytest.mark.asyncio
async def test_client_cannot_be_assigned_to_internal_project(client: AsyncClient):
    await login_as(client, "superadmin@opsdesk-test.com")
    all_projects = (await client.get("/projects")).json()["data"]
    p_int = next(p for p in all_projects if p["code"] == "INT")
    users = (await client.get("/rbac/users")).json()["data"]
    client_a = next(u for u in users if u["email"] == "clienta@opsdesk-test.com")

    res = await client.post(f"/projects/{p_int['id']}/members", json={"user_id": client_a["id"]})
    assert res.status_code == 400


@pytest.mark.asyncio
async def test_project_exclusive_modules_and_client_schema_filtering(client: AsyncClient):
    await login_as(client, "superadmin@opsdesk-test.com")
    all_projects = (await client.get("/projects")).json()["data"]
    p_ext_a = next(p for p in all_projects if p["code"] == "EXTA")
    p_ext_b = next(p for p in all_projects if p["code"] == "EXTB")

    admin_schema = (await client.get(f"/projects/{p_ext_a['id']}/ticket-schema")).json()
    assert any(m["name"] == "Internal Infra A" for m in admin_schema["modules"])

    b_mods = (await client.get(f"/projects/{p_ext_b['id']}/modules")).json()["data"]
    b_mod_id = b_mods[0]["id"]

    await login_as(client, "clienta@opsdesk-test.com")
    client_schema = (await client.get(f"/projects/{p_ext_a['id']}/ticket-schema")).json()
    assert client_schema["form_mode"] == "client"
    assert not any(m["name"] == "Internal Infra A" for m in client_schema["modules"])

    bad_ticket = await client.post(
        "/tickets",
        json={
            "project_id": p_ext_a["id"],
            "module_id": b_mod_id,
            "severity": "high",
            "subject": f"Cross-project module test {uuid.uuid4().hex[:4]}",
            "original_description": "Should be rejected",
        },
    )
    assert bad_ticket.status_code == 400
