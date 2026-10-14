from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
import time

from app.seed import DATA_STORE, get_teammate_by_id, get_backup_teammate
from app.modules.email_notifications.service import email_service

router = APIRouter(prefix="/shifts", tags=["Shift Operations"])

# Initialize handovers list in DATA_STORE if not present
if "handovers" not in DATA_STORE:
    DATA_STORE["handovers"] = [
        {
            "id": "hnd-init-1",
            "from_user": "Dharshan",
            "to_user": "Rohit",
            "ticket_count": 3,
            "tickets": ["TCK-00142", "TCK-00139", "TCK-00138"],
            "notes": "Morning to afternoon rotation. Focus on TCK-00142 checkout webhook 504.",
            "status": "acknowledged",
            "created_at": "Today, 8:42 AM",
            "acknowledged_at": "Today, 8:45 AM",
            "is_escalated": False
        }
    ]

class HandoverPayload(BaseModel):
    to_user_id: str
    handover_notes: str

class AvailabilityUpdate(BaseModel):
    user_id: str
    availability: str  # 'available', 'on_break', 'offline', 'on_leave'
    reason: Optional[str] = None

@router.get("/coverage")
async def get_coverage_summary():
    """Retrieve on-duty specialists count, presence roster, and pending handovers."""
    active_count = len([m for m in DATA_STORE["team"] if m["availability"] in ["available", "on_break"]])
    pending_handovers = [h for h in DATA_STORE["handovers"] if h["status"] == "pending_acknowledgement"]
    
    return {
        "on_duty_count": active_count,
        "total_rostered": len(DATA_STORE["team"]),
        "specialists": DATA_STORE["team"],
        "pending_handovers_count": len(pending_handovers),
        "handovers": DATA_STORE["handovers"]
    }

@router.get("/handovers")
async def list_handovers():
    """Returns complete shift handover audit lineage."""
    return {
        "data": DATA_STORE["handovers"],
        "total": len(DATA_STORE["handovers"])
    }

@router.post("/handover")
async def execute_shift_handover(payload: HandoverPayload):
    """
    Atomically reassigns all active tickets to the incoming specialist
    with status 'pending_acknowledgement' and records a mandatory audit event.
    """
    target = next((m for m in DATA_STORE["team"] if m["id"] == payload.to_user_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Target specialist not found")

    if target.get("availability") == "offline" or target.get("availability") == "on_leave":
        raise HTTPException(
            status_code=400, 
            detail=f"Cannot hand over tickets to {target['name']} because they are currently {target.get('availability')}."
        )

    transferred_ticket_nums = []
    for ticket in DATA_STORE["tickets"]:
        if ticket["status"] not in ["resolved", "closed"]:
            ticket["assignee_name"] = target["name"]
            ticket["assignee_initials"] = target["initials"]
            ticket["assignee_role"] = target["role"]
            ticket["handover_status"] = "pending_acknowledgement"
            ticket["updated_at"] = "Just now"
            transferred_ticket_nums.append(ticket["ticket_number"])

    handover_id = f"hnd-{int(time.time())}"
    handover_record = {
        "id": handover_id,
        "from_user": "Alex Mercer",
        "to_user": target["name"],
        "ticket_count": len(transferred_ticket_nums),
        "tickets": transferred_ticket_nums,
        "notes": payload.handover_notes,
        "status": "pending_acknowledgement",
        "created_at": "Just now",
        "acknowledged_at": None,
        "is_escalated": False
    }
    DATA_STORE["handovers"].insert(0, handover_record)

    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": "Alex Mercer",
        "person_role": "Outgoing Shift Lead",
        "action_taken": f"Initiated handover of {len(transferred_ticket_nums)} tickets to {target['name']} (Awaiting recipient acknowledgement)",
        "item_affected": "Shift Handover",
        "status": "pending"
    })

    return {
        "status": "success",
        "handover_id": handover_id,
        "transferred_count": len(transferred_ticket_nums),
        "recipient": target["name"],
        "status_code": "pending_acknowledgement",
        "timestamp": "Just now"
    }

@router.post("/handover/{handover_id}/acknowledge")
async def acknowledge_handover(handover_id: str):
    """
    Receiving teammate formally acknowledges and accepts responsibility
    for handed-over tickets.
    """
    handover = next((h for h in DATA_STORE["handovers"] if h["id"] == handover_id), None)
    if not handover:
        raise HTTPException(status_code=404, detail="Handover event not found")

    handover["status"] = "acknowledged"
    handover["acknowledged_at"] = "Just now"

    for ticket in DATA_STORE["tickets"]:
        if ticket["ticket_number"] in handover["tickets"]:
            ticket["handover_status"] = "acknowledged"

    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": handover["to_user"],
        "person_role": "Incoming Shift Lead",
        "action_taken": f"Acknowledged and accepted handover of {handover['ticket_count']} tickets",
        "item_affected": f"Handover #{handover_id}",
        "status": "verified"
    })

    return {
        "status": "success",
        "message": f"Handover #{handover_id} acknowledged by {handover['to_user']}",
        "handover": handover
    }

@router.get("/handover/preview")
async def preview_handover(user_id: str):
    """
    Previews handover details for a specialist: active tickets and designated backup teammate.
    """
    specialist = get_teammate_by_id(user_id)
    if not specialist:
        raise HTTPException(status_code=404, detail="Specialist not found")

    active_tickets = [
        t for t in DATA_STORE["tickets"]
        if t.get("assignee_name") == specialist["name"] and t.get("status") not in ["resolved", "closed"]
    ]
    backup_specialist = get_backup_teammate(specialist)

    return {
        "specialist": specialist,
        "active_tickets": active_tickets,
        "ticket_count": len(active_tickets),
        "backup_specialist": backup_specialist
    }

@router.patch("/availability")
async def update_specialist_availability(payload: AvailabilityUpdate):
    """Updates team member availability status and logs presence transition."""
    target = next((m for m in DATA_STORE["team"] if m["id"] == payload.user_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Team member not found")

    old_status = target["availability"]
    target["availability"] = payload.availability
    if payload.availability == "on_break":
        target["break_minutes_remaining"] = 30
    elif payload.availability == "on_leave":
        target["leave_reason"] = payload.reason or "Scheduled annual leave"
        
    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": target["name"],
        "person_role": target["role"],
        "action_taken": f"Availability updated: {old_status} -> {payload.availability}",
        "item_affected": "User Presence",
        "status": "completed"
    })

    # Absence handover alert to designated backup specialist
    backup_notified = None
    if payload.availability in ["offline", "on_leave"] and old_status not in ["offline", "on_leave"]:
        active_tickets = [
            t for t in DATA_STORE["tickets"]
            if t.get("assignee_name") == target["name"] and t.get("status") not in ["resolved", "closed"]
        ]
        backup = get_backup_teammate(target)
        if backup and active_tickets:
            subject = f"[Opsdesk Handover Alert] Absence Coverage: {target['name']} is {payload.availability.replace('_', ' ')}"
            ticket_list_str = "\n".join([f"- {t['ticket_number']}: {t.get('complaint_type', 'Issue')} ({t.get('client_name', 'Client')})" for t in active_tickets[:8]])
            body = (
                f"Hello {backup['name']},\n\n"
                f"This is an automated Opsdesk coverage alert.\n"
                f"Teammate {target['name']} is now marked as {payload.availability.upper()}."
                f"{f' Reason: {payload.reason}' if payload.reason else ''}\n\n"
                f"As their designated backup specialist, you have {len(active_tickets)} active ticket(s) under review:\n"
                f"{ticket_list_str}\n\n"
                f"Please check your Opsdesk queue to ensure uninterrupted SLA response."
            )
            email_service.send_email(
                to_email=backup["email"],
                subject=subject,
                body=body
            )
            backup_notified = backup["name"]
            DATA_STORE["audit_logs"].insert(0, {
                "id": f"aud-{int(time.time())}",
                "time": "Just now",
                "person_name": "System Coverage Daemon",
                "person_role": "Opsdesk Automation",
                "action_taken": f"Absence handover notification dispatched to backup {backup['name']} ({backup['email']}) for {len(active_tickets)} active tickets",
                "item_affected": f"Backup Coverage ({target['name']} -> {backup['name']})",
                "status": "completed"
            })

    return {"status": "success", "user": target, "backup_notified": backup_notified}
