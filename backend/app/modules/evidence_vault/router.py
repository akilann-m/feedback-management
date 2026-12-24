from __future__ import annotations
import hashlib
import hmac
import os
import time
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import check_project_permission, get_current_user
from app.db.session import get_db
from app.models import Attachment, Project, Ticket, User
from app.modules.evidence_vault.scanner import EvidenceFileValidator, ScanVerdict
from app.services.audit_service import record_audit

router = APIRouter(prefix="/evidence", tags=["Evidence Vault"])


def _sign_download(attachment_id: str, expires_at: int) -> str:
    msg = f"{attachment_id}:{expires_at}".encode("utf-8")
    return hmac.new(settings.SECRET_KEY.encode("utf-8"), msg, hashlib.sha256).hexdigest()


@router.post("/upload")
async def upload_ticket_evidence(
    ticket_id: uuid.UUID = Form(...),
    is_resolution_proof: bool = Form(False),
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ticket = (await db.execute(select(Ticket).where(Ticket.id == ticket_id, Ticket.is_deleted.is_(False)))).scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    proj = (await db.execute(select(Project).where(Project.id == ticket.project_id))).scalar_one()
    await check_project_permission(db, user, proj)

    content = await file.read()
    if len(content) > settings.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(status_code=400, detail="File exceeds 50 MB limit")

    scanner = EvidenceFileValidator()
    scan_res = await scanner.scan_bytes(content, file.filename or "")

    if scan_res.verdict in (ScanVerdict.INFECTED, ScanVerdict.REJECTED_MIME):
        raise HTTPException(
            status_code=422,
            detail=f"Attachment rejected ({scan_res.verdict.value}): {scan_res.reason or scan_res.virus_name}",
        )

    os.makedirs(settings.VAULT_STORAGE_DIR, exist_ok=True)
    att_id = uuid.uuid4()
    safe_name = os.path.basename(file.filename or "attachment.bin")
    storage_key = f"{att_id}_{safe_name}"
    dest_path = os.path.join(settings.VAULT_STORAGE_DIR, storage_key)
    with open(dest_path, "wb") as f:
        f.write(content)

    att = Attachment(
        id=att_id,
        ticket_id=ticket.id,
        uploaded_by_id=user.id,
        file_name=safe_name,
        mime_type=scan_res.detected_mime or file.content_type or "application/octet-stream",
        size_bytes=len(content),
        storage_key=storage_key,
        scan_verdict=scan_res.verdict.value,
        is_resolution_proof=is_resolution_proof,
    )
    db.add(att)
    await record_audit(
        db,
        actor=user,
        action="evidence.uploaded",
        entity_type="attachment",
        entity_id=str(att.id),
        project_id=proj.id,
        ticket_id=ticket.id,
        ticket_serial_no=ticket.serial_no,
        what_changed=f"Uploaded evidence '{safe_name}' (verdict={att.scan_verdict})",
    )
    await db.commit()
    return {
        "status": "success",
        "attachment": {
            "id": str(att.id),
            "file_name": att.file_name,
            "mime_type": att.mime_type,
            "size_bytes": att.size_bytes,
            "scan_verdict": att.scan_verdict,
        },
    }


@router.get("/{attachment_id}/download-url")
async def get_presigned_download_url(
    attachment_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    att = (await db.execute(select(Attachment).where(Attachment.id == attachment_id))).scalar_one_or_none()
    if not att:
        raise HTTPException(status_code=404, detail="Attachment not found")
    ticket = (await db.execute(select(Ticket).where(Ticket.id == att.ticket_id))).scalar_one()
    proj = (await db.execute(select(Project).where(Project.id == ticket.project_id))).scalar_one()
    await check_project_permission(db, user, proj)

    if att.scan_verdict != "clean":
        raise HTTPException(status_code=403, detail=f"Download blocked under quarantine policy (verdict={att.scan_verdict})")

    expires = int(time.time()) + 900
    sig = _sign_download(str(att.id), expires)
    return {
        "attachment_id": str(att.id),
        "download_url": f"/api/v1/evidence/{att.id}/file?expires={expires}&sig={sig}",
        "expires_in_seconds": 900,
    }


@router.get("/{attachment_id}/file")
async def download_presigned_file(
    attachment_id: uuid.UUID,
    expires: int = Query(...),
    sig: str = Query(...),
    db: AsyncSession = Depends(get_db),
):
    if time.time() > expires:
        raise HTTPException(status_code=403, detail="Presigned URL expired")
    expected = _sign_download(str(attachment_id), expires)
    if not hmac.compare_digest(sig, expected):
        raise HTTPException(status_code=403, detail="Invalid presigned signature")

    att = (await db.execute(select(Attachment).where(Attachment.id == attachment_id))).scalar_one_or_none()
    if not att or att.scan_verdict != "clean":
        raise HTTPException(status_code=404, detail="Attachment unavailable")

    path = os.path.join(settings.VAULT_STORAGE_DIR, att.storage_key)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="File missing from vault")
    return FileResponse(path, media_type=att.mime_type, filename=att.file_name)
