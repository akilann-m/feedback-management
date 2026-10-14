from fastapi import APIRouter, HTTPException
from typing import Dict, Any, List
from pydantic import BaseModel
import datetime

from app.modules.sla_escalation.engine import (
    DEFAULT_SLA_TARGETS, 
    calculate_sla_deadline, 
    evaluate_ticket_sla_status,
    ORGANIZATION_HOLIDAYS
)
from app.seed import DATA_STORE

router = APIRouter(prefix="/sla", tags=["SLA & Business Hours"])

class SlaCalculationRequest(BaseModel):
    priority: str
    created_at: str
    use_business_hours: bool = True

@router.get("/policies")
async def get_sla_policies():
    """Returns organizational SLA target matrix and configured holiday calendars."""
    return {
        "policies": [
            {
                "priority": p,
                "first_response_minutes": target.first_response_minutes,
                "resolution_minutes": target.resolution_minutes,
                "warning_threshold_percent": target.warning_threshold_percent
            }
            for p, target in DEFAULT_SLA_TARGETS.items()
        ],
        "business_hours": {
            "start": "08:00:00",
            "end": "17:00:00",
            "timezone": "UTC",
            "workdays": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
        },
        "holidays": sorted(list(ORGANIZATION_HOLIDAYS))
    }

@router.get("/status/{ticket_id}")
async def get_ticket_sla_status(ticket_id: str):
    """Calculates real-time SLA metrics, breach warnings, and client pauses for a ticket."""
    ticket = next((t for t in DATA_STORE["tickets"] if t["id"] == ticket_id or t.get("ticket_number") == ticket_id), None)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
        
    created_at_iso = ticket.get("created_at_iso", datetime.datetime.now(datetime.timezone.utc).isoformat())
    status = ticket.get("status", "open")
    priority = ticket.get("priority", "normal")
    total_paused = ticket.get("total_time_pending_client_minutes", 0)
    
    return evaluate_ticket_sla_status(
        created_at_iso=created_at_iso,
        priority=priority,
        status=status,
        total_paused_minutes=total_paused
    )

@router.post("/calculate")
async def calculate_sla(req: SlaCalculationRequest):
    """Simulates SLA deadline projection accounting for business hours."""
    try:
        dt = datetime.datetime.fromisoformat(req.created_at.replace("Z", "+00:00"))
    except Exception:
        dt = datetime.datetime.now(datetime.timezone.utc)
        
    first_resp, resolution = calculate_sla_deadline(
        created_at=dt,
        priority=req.priority,
        use_business_hours=req.use_business_hours
    )
    
    return {
        "priority": req.priority,
        "input_created_at": dt.isoformat(),
        "first_response_due_at": first_resp.isoformat(),
        "resolution_due_at": resolution.isoformat(),
        "uses_business_hours": req.use_business_hours
    }
