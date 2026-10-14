import sqlite3
import os
import json
import time
from typing import Dict, List, Any, Optional

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "opsdesk.db")

def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_database(seed_data: Optional[Dict[str, Any]] = None):
    """Initializes SQLite database tables and seeds them if empty."""
    conn = get_connection()
    cur = conn.cursor()

    cur.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        initials TEXT NOT NULL,
        role TEXT NOT NULL,
        shift TEXT NOT NULL,
        availability TEXT NOT NULL DEFAULT 'available',
        active_tickets INTEGER NOT NULL DEFAULT 0,
        avg_resolution_minutes INTEGER NOT NULL DEFAULT 20,
        backup_assignee_id TEXT,
        backup_assignee_name TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );
    """)

    cur.execute("""
    CREATE TABLE IF NOT EXISTS tickets (
        id TEXT PRIMARY KEY,
        ticket_number TEXT NOT NULL UNIQUE,
        ticket_token TEXT,
        subject TEXT NOT NULL,
        client TEXT NOT NULL,
        client_contact TEXT NOT NULL,
        priority TEXT NOT NULL,
        status TEXT NOT NULL,
        assignee_name TEXT,
        assignee_initials TEXT,
        assignee_role TEXT,
        sla_minutes_remaining INTEGER DEFAULT 120,
        sla_due_label TEXT DEFAULT '2h left',
        category TEXT DEFAULT 'General',
        description TEXT,
        data_json TEXT,
        created_at TEXT,
        updated_at TEXT
    );
    """)

    cur.execute("""
    CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        time TEXT NOT NULL,
        person_name TEXT NOT NULL,
        person_role TEXT NOT NULL,
        action_taken TEXT NOT NULL,
        item_affected TEXT NOT NULL,
        status TEXT NOT NULL,
        chain_hash TEXT
    );
    """)
    conn.commit()

    # Seed users if empty
    cur.execute("SELECT COUNT(*) as cnt FROM users")
    if cur.fetchone()["cnt"] == 0 and seed_data and "team" in seed_data:
        now = "2026-10-12 08:00:00"
        for tm in seed_data["team"]:
            cur.execute("""
            INSERT INTO users (
                id, name, email, initials, role, shift, availability,
                active_tickets, avg_resolution_minutes, backup_assignee_id,
                backup_assignee_name, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """, (
                tm["id"],
                tm["name"],
                tm.get("email", f"{tm['name'].lower()}@opsdesk.internal"),
                tm.get("initials", tm["name"][:2].upper()),
                tm["role"],
                tm.get("shift", "Morning Shift (8 AM – 4 PM)"),
                tm.get("availability", "available"),
                tm.get("active_tickets", 0),
                tm.get("avg_resolution_minutes", 20),
                tm.get("backup_assignee_id"),
                tm.get("backup_assignee_name"),
                now,
                now
            ))
        conn.commit()

    # Seed tickets if empty
    cur.execute("SELECT COUNT(*) as cnt FROM tickets")
    if cur.fetchone()["cnt"] == 0 and seed_data and "tickets" in seed_data:
        for t in seed_data["tickets"]:
            cur.execute("""
            INSERT INTO tickets (
                id, ticket_number, ticket_token, subject, client,
                client_contact, priority, status, assignee_name,
                assignee_initials, assignee_role, sla_minutes_remaining,
                sla_due_label, category, description, data_json,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                t["id"],
                t["ticket_number"],
                t.get("ticket_token"),
                t["subject"],
                t["client"],
                t["client_contact"],
                t["priority"],
                t["status"],
                t.get("assignee_name", "Unassigned"),
                t.get("assignee_initials", "UN"),
                t.get("assignee_role", "Support Specialist"),
                t.get("sla_minutes_remaining", 120),
                t.get("sla_due_label", "2h left"),
                t.get("category", "General"),
                t.get("description", ""),
                json.dumps(t),
                "Today, 09:00 AM",
                t.get("updated_at", "Just now")
            ))
        conn.commit()

    # Seed audit logs if empty
    cur.execute("SELECT COUNT(*) as cnt FROM audit_logs")
    if cur.fetchone()["cnt"] == 0 and seed_data and "audit_logs" in seed_data:
        for a in seed_data["audit_logs"]:
            cur.execute("""
            INSERT INTO audit_logs (
                id, time, person_name, person_role, action_taken,
                item_affected, status, chain_hash
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                a["id"],
                a.get("time", a.get("time: ", "Today, 9:00 AM")),
                a.get("person_name", "Admin"),
                a.get("person_role", "Support Lead"),
                a.get("action_taken", ""),
                a.get("item_affected", ""),
                a.get("status", "completed"),
                a.get("chain_hash", "")
            ))
        conn.commit()

    conn.close()

def load_team_from_db() -> List[Dict[str, Any]]:
    """Loads all active team members from database."""
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM users ORDER BY is_active DESC, name ASC")
    rows = cur.fetchall()
    team = []
    for r in rows:
        team.append({
            "id": r["id"],
            "name": r["name"],
            "email": r["email"],
            "initials": r["initials"],
            "role": r["role"],
            "shift": r["shift"],
            "availability": r["availability"],
            "active_tickets": r["active_tickets"],
            "avg_resolution_minutes": r["avg_resolution_minutes"],
            "backup_assignee_id": r["backup_assignee_id"],
            "backup_assignee_name": r["backup_assignee_name"],
            "is_active": bool(r["is_active"]),
            "created_at": r["created_at"],
            "updated_at": r["updated_at"]
        })
    conn.close()
    return team

def load_tickets_from_db() -> List[Dict[str, Any]]:
    """Loads all tickets with rich payload from database."""
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT * FROM tickets ORDER BY rowid ASC")
    rows = cur.fetchall()
    tickets = []
    for r in rows:
        ticket_data = json.loads(r["data_json"]) if r["data_json"] else {}
        ticket_data["id"] = r["id"]
        ticket_data["ticket_number"] = r["ticket_number"]
        ticket_data["subject"] = r["subject"]
        ticket_data["client"] = r["client"]
        ticket_data["client_contact"] = r["client_contact"]
        ticket_data["priority"] = r["priority"]
        ticket_data["status"] = r["status"]
        ticket_data["assignee_name"] = r["assignee_name"]
        ticket_data["assignee_initials"] = r["assignee_initials"]
        ticket_data["assignee_role"] = r["assignee_role"]
        ticket_data["sla_minutes_remaining"] = r["sla_minutes_remaining"]
        ticket_data["sla_due_label"] = r["sla_due_label"]
        ticket_data["category"] = r["category"]
        ticket_data["description"] = r["description"]
        ticket_data["updated_at"] = r["updated_at"]
        tickets.append(ticket_data)
    conn.close()
    return tickets

def db_create_user(user_data: Dict[str, Any]) -> Dict[str, Any]:
    """Inserts a new team member into the users table."""
    conn = get_connection()
    cur = conn.cursor()
    now = time.strftime("%Y-%m-%d %H:%M:%S")
    cur.execute("""
    INSERT INTO users (
        id, name, email, initials, role, shift, availability,
        active_tickets, avg_resolution_minutes, backup_assignee_id,
        backup_assignee_name, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    """, (
        user_data["id"],
        user_data["name"],
        user_data["email"],
        user_data["initials"],
        user_data["role"],
        user_data.get("shift", "Morning Shift (8 AM – 4 PM)"),
        user_data.get("availability", "available"),
        0,
        user_data.get("avg_resolution_minutes", 20),
        user_data.get("backup_assignee_id"),
        user_data.get("backup_assignee_name"),
        now,
        now
    ))
    conn.commit()
    conn.close()
    return user_data

def db_update_user(user_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Updates an existing team member in the users table."""
    conn = get_connection()
    cur = conn.cursor()
    now = time.strftime("%Y-%m-%d %H:%M:%S")

    fields = []
    values = []
    allowed = ["name", "email", "role", "shift", "availability", "backup_assignee_id", "backup_assignee_name", "is_active", "initials"]
    for k in allowed:
        if k in updates and updates[k] is not None:
            fields.append(f"{k} = ?")
            values.append(updates[k])

    if not fields:
        conn.close()
        return None

    fields.append("updated_at = ?")
    values.append(now)
    values.append(user_id)

    cur.execute(f"UPDATE users SET {', '.join(fields)} WHERE id = ?", tuple(values))
    conn.commit()

    cur.execute("SELECT * FROM users WHERE id = ?", (user_id,))
    row = cur.fetchone()
    conn.close()
    if not row:
        return None

    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "initials": row["initials"],
        "role": row["role"],
        "shift": row["shift"],
        "availability": row["availability"],
        "active_tickets": row["active_tickets"],
        "avg_resolution_minutes": row["avg_resolution_minutes"],
        "backup_assignee_id": row["backup_assignee_id"],
        "backup_assignee_name": row["backup_assignee_name"],
        "is_active": bool(row["is_active"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"]
    }

def db_recalculate_active_ticket_counts():
    """Recalculates active ticket counts for each teammate in users table."""
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("UPDATE users SET active_tickets = 0")
    cur.execute("""
    SELECT assignee_name, COUNT(*) as cnt
    FROM tickets
    WHERE status NOT IN ('resolved', 'closed') AND assignee_name IS NOT NULL AND assignee_name != 'Unassigned'
    GROUP BY assignee_name
    """)
    counts = cur.fetchall()
    for row in counts:
        cur.execute("UPDATE users SET active_tickets = ? WHERE name = ?", (row["cnt"], row["assignee_name"]))
    conn.commit()
    conn.close()

def db_assign_ticket(ticket_id: str, new_assignee: Dict[str, Any], ticket_payload: Dict[str, Any]) -> bool:
    """Updates ticket assignee in tickets table and recalculates workloads."""
    conn = get_connection()
    cur = conn.cursor()
    tid = ticket_id.lower().strip()

    cur.execute("SELECT * FROM tickets WHERE LOWER(id) = ? OR LOWER(ticket_number) = ?", (tid, tid))
    row = cur.fetchone()
    if not row:
        conn.close()
        return False

    real_id = row["id"]
    new_status = "assigned" if row["status"] == "open" else row["status"]
    
    cur.execute("""
    UPDATE tickets SET
        assignee_name = ?,
        assignee_initials = ?,
        assignee_role = ?,
        status = ?,
        updated_at = 'Just now',
        data_json = ?
    WHERE id = ?
    """, (
        new_assignee["name"],
        new_assignee["initials"],
        new_assignee["role"],
        new_status,
        json.dumps(ticket_payload),
        real_id
    ))
    conn.commit()
    conn.close()
    db_recalculate_active_ticket_counts()
    return True

def db_record_audit_log(entry: Dict[str, Any]):
    """Records an immutable audit event to audit_logs table."""
    conn = get_connection()
    cur = conn.cursor()
    audit_id = entry.get("id") or f"aud-{int(time.time()*1000)}-{os.urandom(2).hex()}"
    cur.execute("""
    INSERT OR REPLACE INTO audit_logs (
        id, time, person_name, person_role, action_taken,
        item_affected, status, chain_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        audit_id,
        entry.get("time", "Just now"),
        entry.get("person_name", "System"),
        entry.get("person_role", "Admin"),
        entry.get("action_taken", ""),
        entry.get("item_affected", ""),
        entry.get("status", "completed"),
        entry.get("chain_hash", "")
    ))
    conn.commit()
    conn.close()
