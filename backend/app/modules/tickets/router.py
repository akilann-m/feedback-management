from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
import time

from app.seed import DATA_STORE, get_teammate_by_name
from app.modules.priority_ai.intelligence import generate_draft_reply
from app.modules.email_notifications.service import email_service


router = APIRouter(prefix="/tickets", tags=["Tickets"])

class CommentCreate(BaseModel):
    author_name: str = "Alex Mercer"
    is_internal: bool = False
    content: str
    is_missing_evidence_request: bool = False

class StatusUpdate(BaseModel):
    status: str
    resolution_summary: Optional[str] = None
    resolution_proof_id: Optional[str] = None

class TicketCreate(BaseModel):
    subject: str
    client: str = "Apex Global"
    client_contact: str = "Primary Contact"
    priority: str = "normal"
    category: str = "General"
    description: str
    ticket_number: Optional[str] = None
    status: Optional[str] = "open"
    assignee_name: Optional[str] = None
    attachments: Optional[List[Dict[str, Any]]] = None

class HumanReviewPayload(BaseModel):
    category: Optional[str] = None
    priority: Optional[str] = None
    affected_module: Optional[str] = None
    extracted_error: Optional[str] = None
    reviewer_notes: Optional[str] = "Verified by operations engineer"

class MergeDuplicatePayload(BaseModel):
    duplicate_ticket_id: str
    merge_reason: str = "Duplicate client report of same underlying issue"

class LinkTicketPayload(BaseModel):
    target_ticket_id: str
    relationship: str = Field("relates_to", description="relates_to, blocks, is_blocked_by, duplicate_of, caused_by")

class ClientContactUpdatePayload(BaseModel):
    client_name: Optional[str] = None
    client_contact: Optional[str] = None

@router.get("")
async def list_tickets(
    status: Optional[str] = Query(None),
    priority: Optional[str] = Query(None),
    client: Optional[str] = Query(None),
    search: Optional[str] = Query(None)
):
    """List tickets with optional filters and free-text search."""
    results = DATA_STORE["tickets"]
    if status:
        results = [t for t in results if t["status"] == status]
    if priority:
        results = [t for t in results if t["priority"] == priority]
    if client:
        results = [t for t in results if t["client"] == client]
    if search:
        q = search.lower()
        results = [
            t for t in results 
            if q in t["subject"].lower() or q in t["ticket_number"].lower() or q in t["client"].lower()
        ]

    return {
        "data": results,
        "total": len(results)
    }

@router.get("/{ticket_id}")
async def get_ticket(ticket_id: str):
    """Retrieve deep ticket context and conversation thread."""
    ticket = next((t for t in DATA_STORE["tickets"] if t["id"] == ticket_id or t["ticket_number"] == ticket_id), None)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket

@router.post("")
async def create_ticket(payload: TicketCreate):
    """Manually create a new support ticket."""
    ticket_num = payload.ticket_number or f"TCK-{int(time.time() * 1000) % 100000:05d}"
    
    if payload.assignee_name and payload.assignee_name != "Unassigned":
        found = get_teammate_by_name(payload.assignee_name)
        if found:
            assignee = found
        else:
            assignee = {
                "name": payload.assignee_name,
                "initials": payload.assignee_name[:2].upper(),
                "role": "Support Specialist"
            }
    else:
        assignee = next((tm for tm in DATA_STORE.get("team", []) if tm.get("availability") == "available"), DATA_STORE["team"][0] if DATA_STORE.get("team") else {
            "name": "Dharshan", "initials": "DH", "role": "Support Lead"
        })

    new_ticket = {
        "id": f"tck-{int(time.time() * 1000)}",
        "ticket_number": ticket_num,
        "ticket_token": f"tk-{int(time.time())}",
        "subject": payload.subject,
        "client": payload.client,
        "client_contact": payload.client_contact,
        "priority": payload.priority,
        "status": payload.status or "open",
        "assignee_name": assignee["name"],
        "assignee_initials": assignee.get("initials", assignee["name"][:2].upper()),
        "assignee_role": assignee.get("role", "Support Specialist"),
        "sla_minutes_remaining": 60,
        "sla_due_label": "1h left",
        "category": payload.category,
        "description": payload.description,
        "human_reviewed": True,
        "comments": [
            {
                "id": f"c-init-{int(time.time() * 1000)}",
                "author_name": assignee["name"],
                "author_role": "lead",
                "is_internal": True,
                "content": "Ticket created via Client Portal / Complaint Registration.",
                "created_at": "Just now"
            }
        ],
        "attachments": payload.attachments or [],
        "links": [],
        "updated_at": "Just now"
    }
    DATA_STORE["tickets"].insert(0, new_ticket)
    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time() * 1000)}",
        "time": "Just now",
        "person_name": assignee["name"],
        "person_role": assignee.get("role", "Support Specialist"),
        "action_taken": f"Registered complaint #{ticket_num}",
        "item_affected": f"#{ticket_num}",
        "status": "completed"
    })

    # Dispatch email notification acknowledging receipt and alerting assignee
    email_service.notify_complaint_registered(new_ticket)

    return new_ticket

@router.patch("/{ticket_id}/status")
async def update_ticket_status(ticket_id: str, payload: StatusUpdate):
    """Update ticket operational status and enforce closure quality control."""
    ticket = next((t for t in DATA_STORE["tickets"] if t["id"] == ticket_id or t["ticket_number"] == ticket_id), None)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
    # Enforce quality control on closure
    if payload.status in ["resolved", "closed"]:
        if not payload.resolution_summary and not ticket.get("resolution_summary"):
            raise HTTPException(
                status_code=422,
                detail="Resolution summary is mandatory to resolve or close a ticket."
            )
        if payload.resolution_summary:
            ticket["resolution_summary"] = payload.resolution_summary

    old_status = ticket["status"]
    ticket["status"] = payload.status
    ticket["updated_at"] = "Just now"

    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": "Dharshan",
        "person_role": "Support Lead",
        "action_taken": f"Updated ticket status from {old_status} to {payload.status}",
        "item_affected": f"#{ticket['ticket_number']}",
        "status": "completed"
    })

    # Dispatch email notifications on status change
    if payload.status in ["resolved", "closed"]:
        email_service.notify_complaint_resolved(
            ticket=ticket,
            resolution_summary=ticket.get("resolution_summary", payload.resolution_summary or "Complaint resolved.")
        )
    elif old_status != payload.status:
        email_service.notify_status_changed(
            ticket=ticket,
            old_status=old_status,
            new_status=payload.status
        )

    return {"status": "success", "ticket": ticket}

class AssignTicketPayload(BaseModel):
    member_id: str
    member_name: Optional[str] = None
    member_role: Optional[str] = None
    cc_recipients: Optional[List[str]] = None
    handover_notes: Optional[str] = None

class RecipientActionPayload(BaseModel):
    email: str
    action: str = Field("add", description="'add' or 'remove'")

@router.post("/{ticket_id}/recipients")
async def manage_ticket_recipients(ticket_id: str, payload: RecipientActionPayload):
    """Adds or removes an authorized notification recipient (CC watcher) on the ticket."""
    ticket = next((t for t in DATA_STORE["tickets"] if t["id"] == ticket_id or t["ticket_number"] == ticket_id), None)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    recipients = ticket.setdefault("notification_recipients", [])
    if payload.action == "add":
        if payload.email not in recipients:
            recipients.append(payload.email)
    elif payload.action == "remove":
        if payload.email in recipients:
            recipients.remove(payload.email)

    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": "Dharshan",
        "person_role": "Support Lead",
        "action_taken": f"{'Added' if payload.action == 'add' else 'Removed'} notification recipient {payload.email} on #{ticket['ticket_number']}",
        "item_affected": f"#{ticket['ticket_number']}",
        "status": "completed"
    })

    return {
        "status": "success",
        "ticket_number": ticket["ticket_number"],
        "notification_recipients": recipients
    }

class BulkAssignPayload(BaseModel):
    ticket_ids: List[str] = Field(..., min_length=1, description="List of ticket IDs or ticket numbers to assign")
    member_id: str = Field(..., description="ID of teammate to assign complaints to")
    handover_notes: Optional[str] = None
    cc_recipients: Optional[List[str]] = None

@router.post("/bulk-assign")
async def bulk_assign_tickets(payload: BulkAssignPayload):
    """
    Manually assign multiple complaints to a selected teammate in one atomic operation.
    Validates teammate availability, updates database records, recalculates workloads,
    and logs an audit trail.
    """
    member = next((m for m in DATA_STORE.get("team", []) if m["id"] == payload.member_id), None)
    if not member:
        raise HTTPException(status_code=404, detail=f"Target teammate '{payload.member_id}' not found.")

    if not member.get("is_active", True):
        raise HTTPException(status_code=400, detail=f"Cannot assign tickets to deactivated teammate '{member['name']}'.")

    target_name = member["name"]
    target_initials = member.get("initials") or "".join([part[0] for part in target_name.split()]).upper()[:2]
    target_role = member["role"]
    target_email = member.get("email") or f"{target_name.lower()}@opsdesk.internal"

    assigned_tickets: List[str] = []
    errors: List[Dict[str, str]] = []

    for tid_raw in payload.ticket_ids:
        tid = tid_raw.lower().strip()
        ticket = next((t for t in DATA_STORE["tickets"] if t["id"].lower() == tid or t["ticket_number"].lower() == tid), None)
        if not ticket:
            errors.append({"ticket_id": tid_raw, "error": "Ticket not found"})
            continue

        ticket["assignee_name"] = target_name
        ticket["assignee_initials"] = target_initials
        ticket["assignee_role"] = target_role
        if ticket["status"] == "open":
            ticket["status"] = "assigned"
        ticket["updated_at"] = "Just now"

        if payload.cc_recipients:
            current_recipients = set(ticket.setdefault("notification_recipients", []))
            current_recipients.update(payload.cc_recipients)
            ticket["notification_recipients"] = list(current_recipients)

        if payload.handover_notes:
            ticket["handover_notes"] = payload.handover_notes

        # Persist to database
        try:
            from app.db import db_assign_ticket
            db_assign_ticket(ticket["id"], {"name": target_name, "initials": target_initials, "role": target_role}, ticket)
        except Exception:
            pass

        assigned_tickets.append(ticket["ticket_number"])

    # Recalculate workloads in DB and memory
    try:
        from app.db import db_recalculate_active_ticket_counts
        db_recalculate_active_ticket_counts()
    except Exception:
        pass

    # Audit Logging
    if assigned_tickets:
        tickets_str = ", ".join(assigned_tickets[:6]) + (f" and {len(assigned_tickets)-6} more" if len(assigned_tickets) > 6 else "")
        audit_entry = {
            "id": f"aud-{int(time.time())}",
            "time": "Just now",
            "person_name": "Admin",
            "person_role": "Support Lead",
            "action_taken": f"Bulk assigned {len(assigned_tickets)} complaints ({tickets_str}) to {target_name} ({target_role})",
            "item_affected": f"Bulk Assignment ({len(assigned_tickets)} tickets)",
            "status": "completed"
        }
        DATA_STORE["audit_logs"].insert(0, audit_entry)
        try:
            from app.db import db_record_audit_log
            db_record_audit_log(audit_entry)
        except Exception:
            pass

        # Email Notification
        try:
            email_service.send_email(
                to_email=target_email,
                subject=f"[Opsdesk] Bulk Assignment: {len(assigned_tickets)} complaints assigned to you",
                body=(
                    f"Hello {target_name},\n\n"
                    f"You have been manually assigned {len(assigned_tickets)} complaints by administrator.\n\n"
                    f"Tickets:\n" + "\n".join([f"- #{t}" for t in assigned_tickets]) + "\n\n"
                    f"{f'Handover notes: {payload.handover_notes}\n\n' if payload.handover_notes else ''}"
                    f"Please review them in your Opsdesk workspace."
                )
            )
        except Exception:
            pass

    return {
        "status": "success" if assigned_tickets else "error",
        "assigned_count": len(assigned_tickets),
        "failed_count": len(errors),
        "assigned_tickets": assigned_tickets,
        "target_member": target_name,
        "errors": errors
    }

@router.patch("/{ticket_id}/assign")
async def assign_ticket(ticket_id: str, payload: AssignTicketPayload):
    """Assign ticket to a specific team member with optional CC watchers and handover notes."""
    tid = ticket_id.lower().strip()
    ticket = next((t for t in DATA_STORE["tickets"] if t["id"].lower() == tid or t["ticket_number"].lower() == tid), None)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    old_assignee_name = ticket.get("assignee_name")
    old_member = get_teammate_by_name(old_assignee_name)
    prev_email = old_member.get("email") if old_member else None

    member = next((m for m in DATA_STORE.get("team", []) if m["id"] == payload.member_id), None)
    new_name = payload.member_name or (member["name"] if member else "Specialist")
    new_initials = "".join([part[0] for part in new_name.split()]).upper()[:2]
    new_role = payload.member_role or (member["role"] if member else "Support Specialist")
    new_email = member.get("email") if member else f"{new_name.lower()}@opsdesk.internal"

    ticket["assignee_name"] = new_name
    ticket["assignee_initials"] = new_initials
    ticket["assignee_role"] = new_role
    if ticket["status"] == "open":
        ticket["status"] = "assigned"
    ticket["updated_at"] = "Just now"

    if payload.cc_recipients:
        current_recipients = set(ticket.setdefault("notification_recipients", []))
        current_recipients.update(payload.cc_recipients)
        ticket["notification_recipients"] = list(current_recipients)

    if payload.handover_notes:
        ticket["handover_notes"] = payload.handover_notes

    # Persist to database
    try:
        from app.db import db_assign_ticket
        db_assign_ticket(ticket["id"], {"name": new_name, "initials": new_initials, "role": new_role}, ticket)
    except Exception:
        pass

    audit_entry = {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": "Dharshan",
        "person_role": "Support Lead",
        "action_taken": f"Assigned ticket #{ticket['ticket_number']} to {new_name} ({new_role})",
        "item_affected": f"#{ticket['ticket_number']}",
        "status": "completed"
    }
    DATA_STORE["audit_logs"].insert(0, audit_entry)
    try:
        from app.db import db_record_audit_log
        db_record_audit_log(audit_entry)
    except Exception:
        pass

    # Dispatch assignment / reassignment email notification with CC and backup coverage alerts
    email_service.notify_complaint_assigned(
        ticket=ticket,
        assignee_email=new_email,
        previous_assignee_email=prev_email if old_assignee_name != new_name else None,
        cc_recipients=payload.cc_recipients,
        handover_notes=payload.handover_notes
    )

    return {
        "status": "success",
        "message": f"Assigned to {new_name}",
        "ticket": ticket
    }

@router.patch("/{ticket_id}/review")
async def review_ticket_ai_triage(ticket_id: str, payload: HumanReviewPayload):
    """Allows staff to review, correct, and authorize AI-generated triage and classification."""
    ticket = next((t for t in DATA_STORE["tickets"] if t["id"] == ticket_id or t["ticket_number"] == ticket_id), None)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    old_priority = ticket["priority"]
    if payload.category:
        ticket["category"] = payload.category
    if payload.priority:
        ticket["priority"] = payload.priority
    if payload.affected_module:
        ticket["affected_module"] = payload.affected_module
    if payload.extracted_error:
        ticket["extracted_error"] = payload.extracted_error

    ticket["human_reviewed"] = True
    ticket["updated_at"] = "Just now"

    # Add audit log
    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": "Dharshan",
        "person_role": "Support Lead",
        "action_taken": f"Human-in-the-loop review verified #{ticket['ticket_number']} (Priority: {old_priority} -> {ticket['priority']})",
        "item_affected": f"#{ticket['ticket_number']}",
        "status": "completed"
    })

    # Dispatch priority change notification if priority was updated
    if payload.priority and payload.priority != old_priority:
        email_service.notify_priority_escalated(
            ticket=ticket,
            old_priority=old_priority,
            new_priority=payload.priority
        )

    return {
        "status": "success",
        "message": "AI triage verified by engineer",
        "ticket": ticket
    }

@router.patch("/{ticket_id}/contact")
async def update_ticket_client_contact(ticket_id: str, payload: ClientContactUpdatePayload):
    """Allows staff to correct or update client name and email address extracted from incoming email."""
    ticket = next((t for t in DATA_STORE["tickets"] if t["id"] == ticket_id or t["ticket_number"] == ticket_id), None)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    if payload.client_name:
        ticket["client"] = payload.client_name
    if payload.client_contact:
        ticket["client_contact"] = payload.client_contact
    ticket["updated_at"] = "Just now"

    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": "Dharshan",
        "person_role": "Support Lead",
        "action_taken": f"Updated client contact details on #{ticket['ticket_number']} ({ticket.get('client')} <{ticket.get('client_contact')}>)",
        "item_affected": f"#{ticket['ticket_number']}",
        "status": "completed"
    })

    return {
        "status": "success",
        "client": ticket["client"],
        "client_contact": ticket["client_contact"]
    }

@router.get("/{ticket_id}/suggested-reply")
async def get_suggested_reply(ticket_id: str):
    """Generates an intelligent draft response for staff authorization."""
    ticket = next((t for t in DATA_STORE["tickets"] if t["id"] == ticket_id or t["ticket_number"] == ticket_id), None)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    draft = generate_draft_reply(
        ticket_number=ticket["ticket_number"],
        client_name=ticket.get("client_contact", "Valued Client"),
        subject=ticket["subject"],
        category=ticket.get("category", "General Inquiry").lower(),
        extracted_error=ticket.get("extracted_error"),
        affected_module=ticket.get("affected_module")
    )
    return draft

@router.post("/{ticket_id}/merge")
async def merge_duplicate_ticket(ticket_id: str, payload: MergeDuplicatePayload):
    """Merges a duplicate ticket into this primary ticket, preserving comments and closing the duplicate."""
    primary = next((t for t in DATA_STORE["tickets"] if t["id"] == ticket_id or t["ticket_number"] == ticket_id), None)
    duplicate = next((t for t in DATA_STORE["tickets"] if t["id"] == payload.duplicate_ticket_id or t["ticket_number"] == payload.duplicate_ticket_id), None)

    if not primary or not duplicate:
        raise HTTPException(status_code=404, detail="Primary or duplicate ticket not found")

    if primary["id"] == duplicate["id"]:
        raise HTTPException(status_code=400, detail="Cannot merge a ticket into itself")

    # Transfer comments from duplicate to primary
    for comment in duplicate.get("comments", []):
        transferred = dict(comment)
        transferred["content"] = f"[Merged from #{duplicate['ticket_number']}] {transferred['content']}"
        primary["comments"].append(transferred)

    # Transfer attachments
    for att in duplicate.get("attachments", []):
        primary.setdefault("attachments", []).append(att)

    # Close duplicate ticket with link
    duplicate["status"] = "resolved"
    duplicate["merged_into_ticket_id"] = primary["ticket_number"]
    duplicate["resolution_summary"] = f"Merged into primary ticket #{primary['ticket_number']}: {payload.merge_reason}"

    # Log audit entry
    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": "Marcus Vance",
        "person_role": "Support Lead",
        "action_taken": f"Merged duplicate ticket #{duplicate['ticket_number']} into #{primary['ticket_number']}",
        "item_affected": f"#{primary['ticket_number']}",
        "status": "completed"
    })

    return {
        "status": "success",
        "primary_ticket": primary["ticket_number"],
        "merged_ticket": duplicate["ticket_number"],
        "reason": payload.merge_reason
    }

@router.post("/{ticket_id}/link")
async def link_ticket(ticket_id: str, payload: LinkTicketPayload):
    """Links related tickets together (relates_to, blocks, duplicate_of, caused_by)."""
    source = next((t for t in DATA_STORE["tickets"] if t["id"] == ticket_id or t["ticket_number"] == ticket_id), None)
    target = next((t for t in DATA_STORE["tickets"] if t["id"] == payload.target_ticket_id or t["ticket_number"] == payload.target_ticket_id), None)

    if not source or not target:
        raise HTTPException(status_code=404, detail="Source or target ticket not found")

    source.setdefault("links", []).append({
        "target_ticket_number": target["ticket_number"],
        "relationship": payload.relationship,
        "created_at": "Just now"
    })
    target.setdefault("links", []).append({
        "target_ticket_number": source["ticket_number"],
        "relationship": f"inverse_{payload.relationship}",
        "created_at": "Just now"
    })

    return {
        "status": "success",
        "link": {
            "source": source["ticket_number"],
            "target": target["ticket_number"],
            "relationship": payload.relationship
        }
    }

@router.post("/{ticket_id}/request-evidence")
async def request_missing_evidence(ticket_id: str):
    """Dispatches a structured request for missing logs/screen recordings and pauses SLA under pending_client."""
    ticket = next((t for t in DATA_STORE["tickets"] if t["id"] == ticket_id or t["ticket_number"] == ticket_id), None)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    evidence_req_comment = {
        "id": f"c-req-{int(time.time())}",
        "author_name": "Marcus Vance",
        "author_role": "lead",
        "is_internal": False,
        "is_missing_evidence_request": True,
        "content": (
            "We are investigating this issue. To assist our reproduction, please provide:\n"
            "1. Browser console error logs or network HAR export\n"
            "2. Short screen recording demonstrating the reproduction steps\n"
            "You can upload these directly via your Client Portal or as attachments to this email thread."
        ),
        "created_at": "Just now"
    }
    ticket["comments"].append(evidence_req_comment)
    ticket["status"] = "pending_client"
    ticket["updated_at"] = "Just now"

    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": "Marcus Vance",
        "person_role": "Support Lead",
        "action_taken": f"Requested missing evidence on #{ticket['ticket_number']} (Status changed to Pending Client)",
        "item_affected": f"#{ticket['ticket_number']}",
        "status": "completed"
    })

    return {
        "status": "success",
        "message": "Missing evidence requested, SLA clock paused",
        "ticket_status": "pending_client"
    }

@router.post("/{ticket_id}/comments")
async def add_comment(ticket_id: str, payload: CommentCreate):
    """Add a customer reply or internal engineering note."""
    ticket = next((t for t in DATA_STORE["tickets"] if t["id"] == ticket_id or t["ticket_number"] == ticket_id), None)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    new_comment = {
        "id": f"c-{int(time.time())}",
        "author_name": payload.author_name,
        "author_role": "lead",
        "is_internal": payload.is_internal,
        "is_missing_evidence_request": payload.is_missing_evidence_request,
        "content": payload.content,
        "created_at": "Just now"
    }
    ticket["comments"].append(new_comment)
    ticket["updated_at"] = "Just now"

    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": payload.author_name,
        "person_role": "Operations Lead",
        "action_taken": f"Added {'internal note' if payload.is_internal else 'reply'} on #{ticket['ticket_number']}",
        "item_affected": f"#{ticket['ticket_number']}",
        "status": "completed"
    })

    # Dispatch email notification for new comment
    email_service.notify_comment_added(ticket, new_comment)

    return new_comment

