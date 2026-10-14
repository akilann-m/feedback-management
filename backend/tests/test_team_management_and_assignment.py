import os
import sys
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app
from app.seed import DATA_STORE
from app.db import load_team_from_db, load_tickets_from_db

client = TestClient(app)

def test_01_list_team_members():
    """Verify listing team members loads database-backed roster."""
    response = client.get("/api/v1/team")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert data["total"] >= 5
    names = [m["name"] for m in data["data"]]
    assert "Dharshan" in names
    assert "Rohit" in names

def test_02_create_teammate_success():
    """Verify adding a new specialist persists to database."""
    payload = {
        "name": "Ananya Roy",
        "email": "ananya.roy.test@opsdesk.internal",
        "role": "Security Operations Specialist",
        "shift": "Morning Shift (8 AM – 4 PM)",
        "availability": "available",
        "backup_assignee_id": "tm-1"
    }
    response = client.post("/api/v1/team", json=payload)
    assert response.status_code == 201
    res_data = response.json()
    assert res_data["status"] == "success"
    assert res_data["member"]["name"] == "Ananya Roy"
    assert res_data["member"]["email"] == "ananya.roy.test@opsdesk.internal"
    assert res_data["member"]["backup_assignee_name"] == "Dharshan"

    # Verify directly from database
    db_team = load_team_from_db()
    db_member = next((m for m in db_team if m["email"] == "ananya.roy.test@opsdesk.internal"), None)
    assert db_member is not None
    assert db_member["role"] == "Security Operations Specialist"

def test_03_create_teammate_duplicate_email_rejected():
    """Verify duplicate email rejection."""
    payload = {
        "name": "Duplicate Test",
        "email": "ananya.roy.test@opsdesk.internal",
        "role": "Analyst"
    }
    response = client.post("/api/v1/team", json=payload)
    assert response.status_code == 400
    assert "already exists" in response.json()["detail"]

def test_04_update_teammate_details():
    """Verify updating role, shift, and availability in database."""
    # Find Ananya
    team = client.get("/api/v1/team").json()["data"]
    ananya = next(m for m in team if m["email"] == "ananya.roy.test@opsdesk.internal")

    update_payload = {
        "role": "Principal Security Engineer",
        "shift": "Night Shift (8 PM – 4 AM)",
        "availability": "on_break"
    }
    response = client.patch(f"/api/v1/team/{ananya['id']}", json=update_payload)
    assert response.status_code == 200
    res_data = response.json()
    assert res_data["member"]["role"] == "Principal Security Engineer"
    assert res_data["member"]["shift"] == "Night Shift (8 PM – 4 AM)"
    assert res_data["member"]["availability"] == "on_break"

    # Verify database reflection
    db_team = load_team_from_db()
    updated_db = next(m for m in db_team if m["id"] == ananya["id"])
    assert updated_db["role"] == "Principal Security Engineer"

def test_05_bulk_assign_tickets():
    """Verify bulk assigning complaints to a teammate."""
    team = client.get("/api/v1/team").json()["data"]
    ananya = next(m for m in team if m["email"] == "ananya.roy.test@opsdesk.internal")

    bulk_payload = {
        "ticket_ids": ["TCK-00142", "TCK-00139"],
        "member_id": ananya["id"],
        "handover_notes": "Bulk reassigned to Ananya for security audit."
    }
    response = client.post("/api/v1/tickets/bulk-assign", json=bulk_payload)
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert data["assigned_count"] == 2
    assert "TCK-00142" in data["assigned_tickets"]
    assert "TCK-00139" in data["assigned_tickets"]

    # Verify tickets in DB have Ananya as assignee
    db_tickets = load_tickets_from_db()
    t142 = next(t for t in db_tickets if t["ticket_number"] == "TCK-00142")
    t139 = next(t for t in db_tickets if t["ticket_number"] == "TCK-00139")
    assert t142["assignee_name"] == "Ananya Roy"
    assert t139["assignee_name"] == "Ananya Roy"

    # Verify Ananya's workload counter
    updated_team = client.get("/api/v1/team").json()["data"]
    ananya_updated = next(m for m in updated_team if m["id"] == ananya["id"])
    assert ananya_updated["active_tickets"] == 2

def test_06_bulk_assign_invalid_teammate():
    """Verify bulk assignment fails gracefully when teammate ID is invalid."""
    bulk_payload = {
        "ticket_ids": ["TCK-00142"],
        "member_id": "tm-invalid-nonexistent"
    }
    response = client.post("/api/v1/tickets/bulk-assign", json=bulk_payload)
    assert response.status_code == 404

def test_07_deactivate_blocked_when_active_tickets_exist():
    """Verify safe deactivation blocks if active tickets are held without reassignment target."""
    team = client.get("/api/v1/team").json()["data"]
    ananya = next(m for m in team if m["email"] == "ananya.roy.test@opsdesk.internal")

    # Try to deactivate without reassignment
    response = client.post(f"/api/v1/team/{ananya['id']}/deactivate", json={})
    assert response.status_code == 400
    detail = response.json()["detail"]
    assert detail["error"] == "active_tickets_conflict"
    assert detail["active_tickets_count"] == 2

def test_08_deactivate_with_safe_reassignment():
    """Verify deactivation succeeds when reassign_to_member_id is supplied."""
    team = client.get("/api/v1/team").json()["data"]
    ananya = next(m for m in team if m["email"] == "ananya.roy.test@opsdesk.internal")

    response = client.post(f"/api/v1/team/{ananya['id']}/deactivate", json={
        "reassign_to_member_id": "tm-1",
        "reason": "Temporary departure"
    })
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert data["reassigned_ticket_count"] == 2
    assert data["reassigned_to"] == "Dharshan"

    # Verify Ananya is now inactive
    db_team = load_team_from_db()
    ananya_db = next(m for m in db_team if m["id"] == ananya["id"])
    assert ananya_db["is_active"] is False
    assert ananya_db["availability"] == "offline"

    # Verify tickets were transferred to Dharshan
    db_tickets = load_tickets_from_db()
    t142 = next(t for t in db_tickets if t["ticket_number"] == "TCK-00142")
    assert t142["assignee_name"] == "Dharshan"

    # Clean up test user from DB
    from app.db import get_connection
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("DELETE FROM users WHERE id = ?", (ananya["id"],))
    conn.commit()
    conn.close()
    DATA_STORE["team"] = [m for m in DATA_STORE["team"] if m["id"] != ananya["id"]]
