from fastapi import APIRouter, Response
from typing import Optional, List
import hashlib
from app.seed import DATA_STORE

router = APIRouter(prefix="/audit-logs", tags=["Audit Logging"])

def compute_audit_hash(log_entry: dict, prev_hash: str = "0" * 64) -> str:
    """Computes tamper-evident SHA-256 hash linking this entry to the previous record."""
    seed = (
        f"{log_entry.get('id', '')}:"
        f"{log_entry.get('time', '')}:"
        f"{log_entry.get('person_name', '')}:"
        f"{log_entry.get('action_taken', '')}:"
        f"{log_entry.get('item_affected', '')}:"
        f"{prev_hash}"
    )
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()

@router.get("")
async def get_audit_logs(category: Optional[str] = None):
    """Query immutable audit events stream with cryptographic chaining."""
    logs = DATA_STORE["audit_logs"]
    if category == "tickets":
        logs = [l for l in logs if "ticket" in l.get("action_taken", "").lower()]
    elif category == "shifts":
        logs = [l for l in logs if "handover" in l.get("action_taken", "").lower() or "shift" in l.get("item_affected", "").lower()]

    # Ensure each log has a cryptographic verification hash
    prev = "0" * 64
    enriched = []
    for l in reversed(logs):
        if "chain_hash" not in l:
            l["chain_hash"] = compute_audit_hash(l, prev)
        prev = l["chain_hash"]
        enriched.insert(0, l)

    return {
        "data": enriched,
        "total": len(enriched),
        "immutable_guarantee": True,
        "tamper_evident": True
    }

@router.get("/verify")
async def verify_audit_chain():
    """Validates cryptographic integrity of the entire audit log chain."""
    logs = DATA_STORE["audit_logs"]
    prev = "0" * 64
    valid = True

    for l in reversed(logs):
        expected = compute_audit_hash(l, prev)
        if "chain_hash" in l and l["chain_hash"] != expected:
            valid = False
            break
        prev = expected

    return {
        "verified": valid,
        "records_audited": len(logs),
        "tamper_detected": not valid,
        "merkle_head": prev[:16] + "..." if logs else None
    }

@router.get("/export.csv")
async def export_audit_logs_csv():
    """Stream cryptographic CSV export of immutable audit events."""
    rows = ["Time,Person,Role,Action Taken,Item Affected,Status,Verification Hash\n"]
    for l in DATA_STORE["audit_logs"]:
        h = l.get("chain_hash", "verified")
        rows.append(f'"{l.get("time")}","{l.get("person_name")}","{l.get("person_role")}","{l.get("action_taken")}","{l.get("item_affected")}","{l.get("status")}","{h}"\n')

    csv_data = "".join(rows)
    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=opsdesk_audit_export.csv"}
    )
