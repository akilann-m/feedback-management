from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional, Dict, Any
import time
import re

from app.seed import DATA_STORE, get_teammate_by_id, get_teammate_by_name
from app.db import (
    db_create_user, 
    db_update_user, 
    load_team_from_db, 
    db_record_audit_log,
    db_assign_ticket,
    db_recalculate_active_ticket_counts
)

router = APIRouter(prefix="/team", tags=["Team Management"])

class TeammateCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100, description="Full name of specialist")
    email: EmailStr = Field(..., description="Corporate email address")
    role: str = Field(..., min_length=2, max_length=100, description="Job role or specialization")
    shift: Optional[str] = Field("Standard", description="Assigned role/department")
    availability: Optional[str] = Field("available", description="Presence: available, on_break, offline, on_leave")
    backup_assignee_id: Optional[str] = Field(None, description="Designated backup teammate for coverage")

class TeammateUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    email: Optional[EmailStr] = None
    role: Optional[str] = Field(None, min_length=2, max_length=100)
    shift: Optional[str] = None
    availability: Optional[str] = None
    backup_assignee_id: Optional[str] = None
    is_active: Optional[bool] = None

class DeactivatePayload(BaseModel):
    reassign_to_member_id: Optional[str] = Field(None, description="Optional target teammate to inherit active complaints")
    reason: Optional[str] = Field(None, description="Administrative justification for deactivation")

@router.get("", response_model=Dict[str, Any])
async def list_team_members(
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    search: Optional[str] = Query(None, description="Search by name, email, or role"),
    shift: Optional[str] = Query(None, description="Filter by shift keyword")
):
    """Retrieve full roster of technical specialists backed by persistent database."""
    # Ensure fresh active ticket counts
    try:
        db_recalculate_active_ticket_counts()
        db_members = load_team_from_db()
        if db_members:
            DATA_STORE["team"] = db_members
    except Exception:
        pass

    members = DATA_STORE.get("team", [])

    if is_active is not None:
        members = [m for m in members if m.get("is_active", True) == is_active]
    if shift:
        members = [m for m in members if shift.lower() in m.get("shift", "").lower()]
    if search:
        q = search.lower().strip()
        members = [
            m for m in members 
            if q in m.get("name", "").lower() 
            or q in m.get("email", "").lower() 
            or q in m.get("role", "").lower()
        ]

    return {
        "status": "success",
        "total": len(members),
        "data": members
    }

@router.get("/{member_id}")
async def get_team_member(member_id: str):
    """Retrieve deep profile context for a single specialist."""
    member = get_teammate_by_id(member_id)
    if not member:
        raise HTTPException(status_code=404, detail=f"Team member '{member_id}' not found")

    # Get active tickets assigned to this specialist
    active_tickets = [
        t for t in DATA_STORE.get("tickets", [])
        if t.get("assignee_name") == member["name"] and t.get("status") not in ["resolved", "closed"]
    ]

    return {
        "status": "success",
        "member": member,
        "active_tickets_count": len(active_tickets),
        "active_tickets": active_tickets
    }

@router.post("", status_code=status.HTTP_201_CREATED)
async def create_team_member(payload: TeammateCreate):
    """
    Registers a new teammate into the database, validates uniqueness,
    and assigns working shift schedules.
    """
    clean_email = str(payload.email).lower().strip()
    clean_name = payload.name.strip()

    # 1. Validate email duplicate
    existing = next((m for m in DATA_STORE.get("team", []) if m.get("email", "").lower() == clean_email), None)
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"A teammate with email '{clean_email}' already exists (Specialist: {existing.get('name')})."
        )

    # 2. Validate backup teammate if specified
    backup_name = None
    if payload.backup_assignee_id:
        backup = get_teammate_by_id(payload.backup_assignee_id)
        if not backup:
            raise HTTPException(
                status_code=400,
                detail=f"Designated backup teammate ID '{payload.backup_assignee_id}' does not exist."
            )
        backup_name = backup["name"]

    # 3. Generate member record
    new_id = f"tm-{int(time.time() * 1000) % 1000000}"
    name_parts = clean_name.split()
    initials = "".join([p[0] for p in name_parts]).upper()[:2] if name_parts else "SP"

    member_dict = {
        "id": new_id,
        "name": clean_name,
        "email": clean_email,
        "initials": initials,
        "role": payload.role.strip(),
        "shift": payload.shift or "Standard",
        "availability": payload.availability or "available",
        "active_tickets": 0,
        "avg_resolution_minutes": 20,
        "backup_assignee_id": payload.backup_assignee_id,
        "backup_assignee_name": backup_name,
        "is_active": True,
        "created_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "updated_at": time.strftime("%Y-%m-%d %H:%M:%S")
    }

    # 4. Persist to SQLite Database
    try:
        db_create_user(member_dict)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database persistence failure: {str(e)}")

    # 5. Sync in-memory store
    DATA_STORE["team"].append(member_dict)

    # 6. Audit Logging
    audit_entry = {
        "id": f"aud-{int(time.time()*1000)}-{int(time.perf_counter_ns()%10000)}",
        "time": "Just now",
        "person_name": "Admin",
        "person_role": "Operations Lead",
        "action_taken": f"Onboarded new teammate {clean_name} ({payload.role})",
        "item_affected": f"Team Member #{new_id}",
        "status": "completed"
    }
    DATA_STORE["audit_logs"].insert(0, audit_entry)
    db_record_audit_log(audit_entry)

    return {
        "status": "success",
        "message": f"Teammate {clean_name} successfully added.",
        "member": member_dict
    }

@router.patch("/{member_id}")
async def update_team_member(member_id: str, payload: TeammateUpdate):
    """
    Updates supported fields of an existing specialist in the database.
    """
    member = get_teammate_by_id(member_id)
    if not member:
        raise HTTPException(status_code=404, detail=f"Team member '{member_id}' not found")

    updates: Dict[str, Any] = {}

    if payload.email is not None:
        clean_email = str(payload.email).lower().strip()
        existing = next(
            (m for m in DATA_STORE.get("team", []) if m["id"] != member_id and m.get("email", "").lower() == clean_email),
            None
        )
        if existing:
            raise HTTPException(
                status_code=400,
                detail=f"Email '{clean_email}' is already in use by teammate {existing.get('name')}."
            )
        updates["email"] = clean_email
        member["email"] = clean_email

    if payload.name is not None:
        clean_name = payload.name.strip()
        updates["name"] = clean_name
        member["name"] = clean_name
        name_parts = clean_name.split()
        initials = "".join([p[0] for p in name_parts]).upper()[:2] if name_parts else "SP"
        updates["initials"] = initials
        member["initials"] = initials

    if payload.role is not None:
        updates["role"] = payload.role.strip()
        member["role"] = payload.role.strip()

    if payload.shift is not None:
        updates["shift"] = payload.shift.strip()
        member["shift"] = payload.shift.strip()

    if payload.availability is not None:
        updates["availability"] = payload.availability.strip()
        member["availability"] = payload.availability.strip()

    if payload.backup_assignee_id is not None:
        if payload.backup_assignee_id == member_id:
            raise HTTPException(status_code=400, detail="A specialist cannot designate themselves as their own backup.")
        backup = get_teammate_by_id(payload.backup_assignee_id)
        if not backup:
            raise HTTPException(status_code=400, detail=f"Backup teammate '{payload.backup_assignee_id}' not found.")
        updates["backup_assignee_id"] = payload.backup_assignee_id
        updates["backup_assignee_name"] = backup["name"]
        member["backup_assignee_id"] = payload.backup_assignee_id
        member["backup_assignee_name"] = backup["name"]

    if payload.is_active is not None:
        updates["is_active"] = int(payload.is_active)
        member["is_active"] = payload.is_active

    # Persist to DB
    try:
        updated_db_record = db_update_user(member_id, updates)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database update failure: {str(e)}")

    # Audit Logging
    audit_entry = {
        "id": f"aud-{int(time.time()*1000)}-{int(time.perf_counter_ns()%10000)}",
        "time": "Just now",
        "person_name": "Admin",
        "person_role": "Operations Lead",
        "action_taken": f"Updated profile for {member['name']} ({', '.join(updates.keys())})",
        "item_affected": f"Team Member #{member_id}",
        "status": "completed"
    }
    DATA_STORE["audit_logs"].insert(0, audit_entry)
    db_record_audit_log(audit_entry)

    return {
        "status": "success",
        "message": f"Updated details for {member['name']}",
        "member": member
    }

@router.delete("/{member_id}")
@router.post("/{member_id}/deactivate")
async def deactivate_team_member(member_id: str, payload: Optional[DeactivatePayload] = None):
    """
    Safely soft-deactivates a specialist from the team roster.
    If the specialist has active tickets, requires a designated reassignment target.
    """
    member = get_teammate_by_id(member_id)
    if not member:
        raise HTTPException(status_code=404, detail=f"Team member '{member_id}' not found")

    # Find active tickets
    active_tickets = [
        t for t in DATA_STORE.get("tickets", [])
        if t.get("assignee_name") == member["name"] and t.get("status") not in ["resolved", "closed"]
    ]

    reassign_target = None
    if active_tickets:
        target_id = payload.reassign_to_member_id if payload else None
        if not target_id:
            ticket_nums = [t["ticket_number"] for t in active_tickets]
            raise HTTPException(
                status_code=400,
                detail={
                    "error": "active_tickets_conflict",
                    "message": f"Cannot deactivate {member['name']}: they currently hold {len(active_tickets)} active ticket(s) ({', '.join(ticket_nums)}). Please specify 'reassign_to_member_id' to transfer workload safely.",
                    "active_tickets_count": len(active_tickets),
                    "ticket_numbers": ticket_nums
                }
            )
        reassign_target = get_teammate_by_id(target_id)
        if not reassign_target or not reassign_target.get("is_active", True):
            raise HTTPException(
                status_code=400,
                detail=f"Reassignment target '{target_id}' is invalid or deactivated."
            )

        # Reassign all active tickets
        for t in active_tickets:
            t["assignee_name"] = reassign_target["name"]
            t["assignee_initials"] = reassign_target["initials"]
            t["assignee_role"] = reassign_target["role"]
            t["updated_at"] = "Just now"
            db_assign_ticket(
                t["id"],
                {
                    "name": reassign_target["name"],
                    "initials": reassign_target["initials"],
                    "role": reassign_target["role"]
                },
                t
            )

    # Perform soft deactivation
    member["is_active"] = False
    member["availability"] = "offline"
    member["active_tickets"] = 0

    db_update_user(member_id, {
        "is_active": 0,
        "availability": "offline"
    })
    db_recalculate_active_ticket_counts()

    reassign_msg = f" (Reassigned {len(active_tickets)} tickets to {reassign_target['name']})" if reassign_target else ""
    audit_entry = {
        "id": f"aud-{int(time.time()*1000)}-{int(time.perf_counter_ns()%10000)}",
        "time": "Just now",
        "person_name": "Admin",
        "person_role": "Operations Lead",
        "action_taken": f"Deactivated teammate {member['name']}{reassign_msg}",
        "item_affected": f"Team Member #{member_id}",
        "status": "completed"
    }
    DATA_STORE["audit_logs"].insert(0, audit_entry)
    db_record_audit_log(audit_entry)

    return {
        "status": "success",
        "message": f"Teammate {member['name']} deactivated.",
        "reassigned_ticket_count": len(active_tickets) if active_tickets else 0,
        "reassigned_to": reassign_target["name"] if reassign_target else None
    }
