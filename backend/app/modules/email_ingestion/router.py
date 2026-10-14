from fastapi import APIRouter, HTTPException, Header, status
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
import time
import re
import hmac
import hashlib

from app.core.config import settings
from app.seed import DATA_STORE
from app.modules.email_ingestion.thread_tracker import parse_ticket_token, compute_message_hash, generate_ticket_token
from app.modules.priority_ai.safety import assess_safety
from app.modules.priority_ai.calculator import calculate_bug_priority
from app.modules.priority_ai.intelligence import (
    classify_email_category, 
    detect_multi_complaints, 
    extract_smart_information
)
from app.modules.email_notifications.service import email_service


router = APIRouter(prefix="/webhooks/email", tags=["Email Ingestion"])

def generate_webhook_signature(message_id: str) -> str:
    """Generates valid HMAC-SHA256 signature for a given message_id using WEBHOOK_SECRET."""
    return hmac.new(
        settings.WEBHOOK_SECRET.encode("utf-8"),
        message_id.encode("utf-8"),
        hashlib.sha256
    ).hexdigest()

class InboundAttachmentPayload(BaseModel):
    name: str
    content_type: str
    size_bytes: int

class InboundEmailWebhook(BaseModel):
    message_id: str
    from_email: str
    from_name: Optional[str] = "Client User"
    to_email: str
    subject: str
    body_text: str
    headers: Optional[Dict[str, Any]] = None
    attachments: Optional[List[InboundAttachmentPayload]] = []

@router.post("/inbound")
async def receive_inbound_email(
    payload: InboundEmailWebhook,
    x_webhook_signature: Optional[str] = Header(None)
):
    """
    Receives inbound email webhook:
    0. HMAC signature verification (when x-webhook-signature is provided).
    1. Message-ID Deduplication (Idempotency).
    2. Secret scrubbing & prompt injection defense.
    3. Thread tracking via subaddressing (support+tk-{token}@...).
    4. Multi-complaint detection: splits into linked parent-child tickets.
    5. Smart entity extraction (error code, module, repro steps).
    """
    # Verify HMAC signature if provided by the upstream email provider
    if x_webhook_signature:
        expected_sig = generate_webhook_signature(payload.message_id)
        if not hmac.compare_digest(x_webhook_signature, expected_sig):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid webhook HMAC signature"
            )

    # 0. Anti-Looping Protection: reject self-generated notifications or automated loop emails
    if email_service.is_system_email(payload.from_email, payload.headers):
        return {
            "status": "ignored",
            "message": "Auto-loop suppressed: System notification or automated loop email detected",
            "loop_prevented": True,
            "reason": "loop_detected"
        }

    # 1. Message-ID Deduplication / Idempotency
    msg_hash = compute_message_hash(payload.message_id, payload.from_email)
    if msg_hash in DATA_STORE["ingested_hashes"]:
        return {
            "status": "success",
            "message": "Message already ingested (Idempotent 200 OK)",
            "duplicate": True
        }
    DATA_STORE["ingested_hashes"].add(msg_hash)

    # 2. Secret Redaction & Prompt Injection Defense
    safety = assess_safety(payload.body_text)

    # 3. Check for Subaddress Threading Token or Subject Ticket Number
    token = parse_ticket_token(payload.to_email)
    matched_ticket = None
    if token:
        matched_ticket = next((t for t in DATA_STORE["tickets"] if t.get("ticket_token") == token), None)
    if not matched_ticket and payload.subject:
        subj_match = re.search(r"\b(TCK-\d{4,6})\b", payload.subject)
        if subj_match:
            tck_num = subj_match.group(1)
            matched_ticket = next((t for t in DATA_STORE["tickets"] if t.get("ticket_number") == tck_num), None)

    if matched_ticket:
        # Append comment to existing ticket
        comment_id = f"c-{int(time.time())}"
        new_comment = {
            "id": comment_id,
            "author_name": payload.from_name,
            "author_role": "client",
            "is_internal": False,
            "content": safety.sanitized_text,
            "created_at": "Just now"
        }
        matched_ticket["comments"].append(new_comment)
        matched_ticket["updated_at"] = "Just now"

        # Add Audit Entry
        DATA_STORE["audit_logs"].insert(0, {
            "id": f"aud-{int(time.time())}",
            "time": "Just now",
            "person_name": payload.from_name,
            "person_role": "Client Contact",
            "action_taken": f"Appended email reply to #{matched_ticket['ticket_number']}",
            "item_affected": f"#{matched_ticket['ticket_number']}",
            "status": "completed"
        })

        # Notify assigned teammate of client response
        email_service.notify_comment_added(matched_ticket, new_comment)

        return {
            "status": "success",
            "action": "appended_to_thread",
            "ticket_number": matched_ticket["ticket_number"],
            "redactions": safety.redaction_count,
            "prompt_injection_flag": safety.prompt_injection_detected
        }

    # 4. Multi-Complaint Analysis
    multi_issues = detect_multi_complaints(safety.sanitized_text)
    
    # Extract Smart Information
    extracted_intel = extract_smart_information(safety.sanitized_text, payload.subject)
    
    # Calculate Priority
    priority_res = calculate_bug_priority(
        text=safety.sanitized_text,
        subject=payload.subject,
        client_tier="enterprise_priority" if "apex" in payload.from_email else "standard",
        prompt_injection_flag=safety.prompt_injection_detected
    )

    ticket_num = f"TCK-{int(time.time()) % 100000:05d}"
    new_token = generate_ticket_token()

    # Determine assignee: check confidence and module matching
    has_specific_module = extracted_intel.affected_module and extracted_intel.affected_module != "General Core Services"
    is_low_confidence = (extracted_intel.confidence_score < 0.75 or extracted_intel.category == "general_query") and not has_specific_module
    if is_low_confidence:
        assignee_name = "Unassigned"
        assignee_initials = "UA"
        assignee_role = "Triage Lead Review"
    else:
        # Module-specific routing to specialist
        module = (extracted_intel.affected_module or "").lower()
        matched_member = None
        if "checkout" in module or "payment" in module or "webhook" in module:
            matched_member = next((m for m in DATA_STORE["team"] if m["name"] == "Dharshan"), None)
        elif "auth" in module or "sso" in module or "login" in module:
            matched_member = next((m for m in DATA_STORE["team"] if m["name"] == "Rohit"), None)
        elif "infra" in module or "tls" in module or "cert" in module:
            matched_member = next((m for m in DATA_STORE["team"] if m["name"] == "Yokesh"), None)
        
        assignee = matched_member or next((tm for tm in DATA_STORE["team"] if tm.get("availability") == "available"), DATA_STORE["team"][0])
        assignee_name = assignee["name"]
        assignee_initials = assignee["initials"]
        assignee_role = assignee["role"]

    new_ticket = {
        "id": f"tck-{int(time.time())}",
        "ticket_number": ticket_num,
        "ticket_token": new_token,
        "subject": payload.subject,
        "client": "Apex Global" if "apex" in payload.from_email else "Enterprise Client",
        "client_contact": payload.from_name,
        "priority": priority_res.priority,
        "status": "open",
        "assignee_name": assignee_name,
        "assignee_initials": assignee_initials,
        "assignee_role": assignee_role,
        "sla_minutes_remaining": 30 if priority_res.priority == "urgent" else 120,
        "sla_due_label": "30m left" if priority_res.priority == "urgent" else "2h left",
        "category": extracted_intel.category.replace("_", " ").title(),
        "description": safety.sanitized_text,
        "notification_recipients": [],
        
        # Extracted Intelligence Metadata
        "extracted_error": extracted_intel.error_message,
        "affected_module": extracted_intel.affected_module,
        "steps_to_reproduce": extracted_intel.steps_to_reproduce,
        "expected_behavior": extracted_intel.expected_behavior,
        "actual_behavior": extracted_intel.actual_behavior,
        "ai_confidence_score": extracted_intel.confidence_score,
        "human_reviewed": not is_low_confidence,  # Pending human review
        "is_parent": len(multi_issues) > 1,
        "subtasks": [
            {
                "index": sub.index,
                "title": sub.title,
                "priority": sub.priority,
                "category": sub.category,
                "status": "open",
                "extracted_error": sub.extracted_error,
                "affected_module": sub.affected_module
            }
            for sub in multi_issues
        ] if len(multi_issues) > 1 else [],
        
        "comments": [
            {
                "id": f"c-init-{int(time.time())}",
                "author_name": payload.from_name,
                "author_role": "client",
                "is_internal": False,
                "content": safety.sanitized_text,
                "created_at": "Just now"
            }
        ],
        "attachments": [
            {
                "id": f"att-{int(time.time())}-{idx}",
                "name": att.name,
                "size": f"{att.size_bytes // 1024} KB",
                "type": "image" if "image" in att.content_type else "document",
                "scan_verdict": "clean",
                "scanVerdict": "clean"
            }
            for idx, att in enumerate(payload.attachments or [])
        ],
        "updated_at": "Just now",
        "has_prompt_injection_alert": safety.prompt_injection_detected
    }

    DATA_STORE["tickets"].insert(0, new_ticket)

    # Ingested email record
    DATA_STORE["emails"].insert(0, {
        "id": f"em-{int(time.time())}",
        "message_id": payload.message_id,
        "from_name": payload.from_name,
        "from_email": payload.from_email,
        "to_email": payload.to_email,
        "subject": payload.subject,
        "snippet": safety.sanitized_text[:120],
        "body": safety.sanitized_text,
        "received_at": "Just now",
        "is_unread": True,
        "has_attachments": len(payload.attachments or []) > 0,
        "is_dkim_verified": True,
        "related_ticket_number": ticket_num
    })

    # Add Audit Entry
    action_desc = f"Generated ticket #{ticket_num}"
    if len(multi_issues) > 1:
        action_desc += f" with {len(multi_issues)} split subtasks"
    action_desc += " from inbound email"

    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": "System",
        "person_role": "Email Gateway",
        "action_taken": action_desc,
        "item_affected": f"#{ticket_num}",
        "status": "completed"
    })

    # Dispatch email notifications (acknowledgment to sender & dispatch to teammate)
    email_service.notify_complaint_registered(new_ticket, complainant_email=payload.from_email)

    return {
        "status": "success",
        "action": "ticket_created",
        "ticket_number": ticket_num,
        "calculated_priority": priority_res.priority,
        "category": extracted_intel.category,
        "multi_complaints_detected": len(multi_issues),
        "extracted_error": extracted_intel.error_message,
        "affected_module": extracted_intel.affected_module,
        "human_review_required": True,
        "redactions_applied": safety.redaction_count,
        "prompt_injection_flag": safety.prompt_injection_detected
    }
