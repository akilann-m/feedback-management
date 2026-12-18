import uuid
import pytest
from httpx import AsyncClient
from tests.conftest import login_as


@pytest.mark.asyncio
async def test_manual_ticket_workflow_flags_translation_visibility_and_exports(client: AsyncClient):
    await login_as(client, "clienta@opsdesk-test.com")
    proj = (await client.get("/projects")).json()["data"][0]
    schema = (await client.get(f"/projects/{proj['id']}/ticket-schema")).json()

    create_res = await client.post(
        "/tickets",
        json={
            "project_id": proj["id"],
            "module_id": schema["modules"][0]["id"],
            "category_id": schema["categories"][0]["id"],
            "severity": "high",
            "subject": "Manual client observation for status rules",
            "original_description": "Observed timeout on button click.",
        },
    )
    assert create_res.status_code == 201
    tid = create_res.json()["ticket"]["id"]

    await login_as(client, "bs@opsdesk-test.com")
    statuses = (await client.get(f"/statuses?project_id={proj['id']}")).json()["data"]
    clarification = next(s for s in statuses if s["name"] == "Clarification Raised")
    fixing = next(s for s in statuses if s["name"] == "Fixing in Progress")

    assert (await client.patch(f"/tickets/{tid}", json={"status_id": clarification["id"]})).status_code == 422
    assert (await client.patch(f"/tickets/{tid}", json={"status_id": fixing["id"]})).status_code == 422

    ok_upd = await client.patch(
        f"/tickets/{tid}",
        json={
            "status_id": clarification["id"],
            "remarks": "Awaiting HAR file",
            "bs_translated_brief": "Check button handler timeout",
            "client_status_note": "Team requested network trace to reproduce.",
        },
    )
    assert ok_upd.status_code == 200

    await client.post(f"/tickets/{tid}/comments", json={"content": "Internal dev stack info", "visibility": "dev_internal"})
    await client.post(f"/tickets/{tid}/comments", json={"content": "Please attach HAR file", "visibility": "client_public"})

    await login_as(client, "clienta@opsdesk-test.com")
    detail = (await client.get(f"/tickets/{tid}")).json()["ticket"]
    assert detail["bs_translated_brief"] is None
    assert detail["remarks"] is None
    assert detail["client_status_note"] == "Team requested network trace to reproduce."
    assert all(c["visibility"] == "client_public" for c in detail["comments"])

    charts = await client.get(f"/tickets/survey-charts?project_id={proj['id']}")
    assert charts.status_code == 200
    assert charts.json()["total"] >= 1

    xlsx = await client.get(f"/tickets/export.xlsx?project_id={proj['id']}")
    assert xlsx.status_code == 200
    assert xlsx.content[:2] == b"PK"

    # Raise a low-severity ticket to verify asc/desc sorting
    await client.post(
        "/tickets",
        json={
            "project_id": proj["id"],
            "module_id": schema["modules"][0]["id"],
            "category_id": schema["categories"][0]["id"],
            "severity": "low",
            "subject": "Alpha sorting test ticket",
            "original_description": "Low severity entry.",
        },
    )
    asc_rows = (await client.get("/tickets?sort_by=serial_no&sort_dir=asc")).json()["data"]
    desc_rows = (await client.get("/tickets?sort_by=serial_no&sort_dir=desc")).json()["data"]
    assert [r["serial_no"] for r in asc_rows] == sorted(r["serial_no"] for r in asc_rows)
    assert [r["serial_no"] for r in desc_rows] == sorted((r["serial_no"] for r in desc_rows), reverse=True)
    sev_rows = (await client.get("/tickets?sort_by=severity&sort_dir=asc")).json()["data"]
    assert sev_rows[0]["severity"] == "low"


@pytest.mark.asyncio
async def test_inbound_email_dedup_scrubber_and_email_logs(client: AsyncClient):
    msg_id = f"<msg-{uuid.uuid4().hex[:8]}@opsdesk-test.com>"
    res1 = await client.post(
        "/webhooks/email/inbound",
        json={
            "message_id": msg_id,
            "from_email": "clienta@opsdesk-test.com",
            "from_name": "Client Alpha",
            "to_email": "support@opsdesk.internal",
            "subject": "Zoom bug",
            "body_text": "Map zooms out. api_key=SECRET12345",
            "project_code": "EXTA",
        },
    )
    assert res1.status_code == 200
    assert res1.json()["action"] == "ticket_created"
    assert res1.json()["redactions_applied"] >= 1

    res2 = await client.post(
        "/webhooks/email/inbound",
        json={
            "message_id": msg_id,
            "from_email": "clienta@opsdesk-test.com",
            "to_email": "support@opsdesk.internal",
            "subject": "Zoom bug",
            "body_text": "Map zooms out",
            "project_code": "EXTA",
        },
    )
    assert res2.status_code == 200
    assert res2.json().get("duplicate") is True

    await login_as(client, "bs@opsdesk-test.com")
    logs = await client.get("/notifications/email-logs")
    assert logs.status_code == 200
    assert len(logs.json()["data"]) >= 1
