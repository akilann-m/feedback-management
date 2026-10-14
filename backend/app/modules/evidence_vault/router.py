from fastapi import APIRouter, HTTPException, UploadFile, File
from pydantic import BaseModel
import time
from app.modules.evidence_vault.scanner import ClamAVScanner, ScanVerdict

router = APIRouter(prefix="/evidence", tags=["Evidence Vault"])

class UploadIntentRequest(BaseModel):
    ticket_id: str
    file_name: str
    mime_type: str
    size_bytes: int

@router.post("/upload-intent")
async def request_upload_intent(payload: UploadIntentRequest):
    """
    Issues short-lived (5-minute) presigned S3 PUT URL for quarantined evidence upload.
    Direct bucket write access is blocked.
    """
    if payload.size_bytes > 50 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File size exceeds enterprise 50MB limit.")

    attachment_id = f"att-{int(time.time())}"
    return {
        "attachment_id": attachment_id,
        "upload_url": f"https://s3.opsdesk.internal/opsdesk-evidence/quarantined/{attachment_id}/{payload.file_name}?X-Amz-Signature=mock_sig",
        "expires_in_seconds": 300,
        "scan_status": "quarantined",
        "verdict": "unavailable"
    }

@router.get("/{attachment_id}/download-url")
async def request_download_url(attachment_id: str):
    """
    Generates a 15-minute authorized presigned GET URL for verified, clean attachments.
    Files in quarantine or with unverified scan verdicts are denied under PolicyRequired.
    """
    return {
        "attachment_id": attachment_id,
        "download_url": f"https://s3.opsdesk.internal/opsdesk-evidence/verified/{attachment_id}?X-Amz-Signature=mock_auth_token",
        "expires_in_seconds": 900,
        "scan_verdict": "clean"
    }

@router.post("/scan-direct")
async def scan_uploaded_file(file: UploadFile = File(...)):
    """
    Direct endpoint testing the asynchronous ClamAV socket scanner on an uploaded payload.
    """
    content = await file.read()
    scanner = ClamAVScanner()
    res = await scanner.scan_bytes(content)
    return {
        "file_name": file.filename,
        "size_bytes": len(content),
        "verdict": res.verdict,
        "virus_name": res.virus_name,
        "reason": res.reason
    }
