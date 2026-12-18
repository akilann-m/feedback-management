import pytest
from httpx import AsyncClient
from tests.conftest import login_as


@pytest.mark.asyncio
async def test_soft_delete_audit_trace_and_recovery(client: AsyncClient):
    await login_as(client, "superadmin@opsdesk-test.com")
    proj = next(p for p in (await client.get("/projects")).json()["data"] if p["code"] == "EXTA")

    t_res = await client.post(
        "/tickets",
        json={
            "project_id": proj["id"],
            "severity": "low",
            "subject": "Ticket to delete and recover",
            "original_description": "Testing soft delete recovery",
        },
    )
    tid = t_res.json()["ticket"]["id"]
    sno = t_res.json()["ticket"]["serial_no"]

    assert (await client.delete(f"/tickets/{tid}")).status_code == 200
    assert (await client.get(f"/tickets/{tid}")).status_code == 404

    aud_res = await client.get(f"/audit-logs?ids={sno}")
    assert aud_res.status_code == 200
    del_entry = next(e for e in aud_res.json()["data"] if e["action"] == "ticket.deleted")
    assert del_entry["can_recover"] is True

    assert (await client.post(f"/audit-logs/recover/{tid}")).status_code == 200
    assert (await client.get(f"/tickets/{tid}")).status_code == 200


@pytest.mark.asyncio
async def test_evidence_vault_rejects_exe_and_serves_signed_clean_file(client: AsyncClient):
    await login_as(client, "superadmin@opsdesk-test.com")
    tickets = (await client.get("/tickets")).json()["data"]
    tid = tickets[0]["id"]

    bad = await client.post(
        "/evidence/upload",
        data={"ticket_id": tid},
        files={"file": ("fake.png", b"MZ\x90\x00\x03\x00", "image/png")},
    )
    assert bad.status_code == 422

    good = await client.post(
        "/evidence/upload",
        data={"ticket_id": tid},
        files={"file": ("debug.log", b"2026-12-17 INFO healthy", "text/plain")},
    )
    assert good.status_code == 200
    att_id = good.json()["attachment"]["id"]

    dl_meta = await client.get(f"/evidence/{att_id}/download-url")
    assert dl_meta.status_code == 200
    dl_path = dl_meta.json()["download_url"].replace("/api/v1", "")

    file_res = await client.get(dl_path)
    assert file_res.status_code == 200
    assert b"healthy" in file_res.content
