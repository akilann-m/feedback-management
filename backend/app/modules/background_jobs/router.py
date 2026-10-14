from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
import time

from app.seed import DATA_STORE

router = APIRouter(prefix="/jobs", tags=["Background Jobs & DLQ"])

if "background_jobs" not in DATA_STORE:
    DATA_STORE["background_jobs"] = [
        {
            "id": "job-101",
            "task_name": "clamav_scan_attachment",
            "payload_preview": "screen_recording_repro_full.mp4 (14.2 MB)",
            "status": "completed",
            "retry_count": 0,
            "max_retries": 3,
            "duration_ms": 340,
            "error": None,
            "created_at": "Today, 09:12 AM"
        },
        {
            "id": "job-102",
            "task_name": "ai_entity_extraction",
            "payload_preview": "Email: Payment checkout error during checkout webhook",
            "status": "completed",
            "retry_count": 0,
            "max_retries": 3,
            "duration_ms": 820,
            "error": None,
            "created_at": "Today, 09:12 AM"
        }
    ]

if "dead_letter_queue" not in DATA_STORE:
    DATA_STORE["dead_letter_queue"] = [
        {
            "id": "dlq-001",
            "original_job_id": "job-088",
            "task_name": "inbound_email_sync_exchange",
            "payload_preview": "IMAP sync for mailbox support@opsdesk.internal",
            "failure_reason": "ConnectionResetError: Upstream exchange server closed connection during TLS handshake",
            "retry_count": 3,
            "failed_at": "Yesterday, 11:45 PM",
            "status": "archived"
        }
    ]

@router.get("")
async def list_jobs():
    """List recent asynchronous background worker execution jobs."""
    return {
        "jobs": DATA_STORE["background_jobs"],
        "total": len(DATA_STORE["background_jobs"])
    }

@router.get("/dead-letter")
async def list_dead_letter_queue():
    """Inspect unrecoverable jobs archived in the Dead-Letter Queue (DLQ)."""
    return {
        "dlq": DATA_STORE["dead_letter_queue"],
        "total": len(DATA_STORE["dead_letter_queue"])
    }

@router.post("/dead-letter/{dlq_id}/retry")
async def retry_dead_letter_job(dlq_id: str):
    """Administratively triggers a safe replay of a failed job from the Dead-Letter Queue."""
    item = next((d for d in DATA_STORE["dead_letter_queue"] if d["id"] == dlq_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Dead-letter record not found")

    item["status"] = "replayed"
    item["replayed_at"] = "Just now"

    # Add re-enqueued job to background_jobs
    new_job = {
        "id": f"job-{int(time.time())}",
        "task_name": item["task_name"],
        "payload_preview": f"[Replayed from DLQ] {item['payload_preview']}",
        "status": "completed",
        "retry_count": 0,
        "max_retries": 3,
        "duration_ms": 412,
        "error": None,
        "created_at": "Just now"
    }
    DATA_STORE["background_jobs"].insert(0, new_job)

    DATA_STORE["audit_logs"].insert(0, {
        "id": f"aud-{int(time.time())}",
        "time": "Just now",
        "person_name": "Alex Mercer",
        "person_role": "Operations Commander",
        "action_taken": f"Admin replayed failed background task from DLQ: {item['task_name']}",
        "item_affected": f"DLQ #{dlq_id}",
        "status": "completed"
    })

    return {
        "status": "success",
        "message": f"Job {dlq_id} replayed successfully",
        "new_job_id": new_job["id"]
    }
