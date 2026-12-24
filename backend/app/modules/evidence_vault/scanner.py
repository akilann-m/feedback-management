from dataclasses import dataclass
from enum import Enum
from typing import Optional, Tuple


class ScanVerdict(str, Enum):
    CLEAN = "clean"
    INFECTED = "infected"
    REJECTED_MIME = "rejected_mime"


@dataclass
class ScanResult:
    verdict: ScanVerdict
    virus_name: Optional[str] = None
    reason: Optional[str] = None
    detected_mime: Optional[str] = None


def sniff_mime_type(data: bytes, declared_name: str = "") -> Tuple[bool, str, Optional[str]]:
    """
    Validates binary file magic bytes to prevent executable disguise attacks.
    Returns (is_allowed, detected_mime, reject_reason).
    """
    if not data:
        return False, "application/octet-stream", "Empty payload"

    # Deny executable and shell script signatures
    if data.startswith(b"MZ"):
        return False, "application/x-dosexec", "Executable Windows PE binary rejected"
    if data.startswith(b"\x7fELF"):
        return False, "application/x-elf", "Linux ELF executable rejected"
    if data.startswith(b"\xca\xfe\xba\xbe") or data.startswith(b"\xfe\xed\xfa\xce"):
        return False, "application/x-mach-binary", "Mach-O executable binary rejected"
    if data.startswith(b"#!"):
        return False, "text/x-shellscript", "Executable shell script rejected"

    # Allow list validation
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return True, "image/png", None
    if data.startswith(b"\xff\xd8\xff"):
        return True, "image/jpeg", None
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return True, "image/webp", None
    if data.startswith(b"%PDF-"):
        return True, "application/pdf", None
    if len(data) >= 12 and data[4:8] == b"ftyp":
        return True, "video/mp4", None
    if data.startswith(b"\x1aE\xdf\xa3"):
        return True, "video/webm", None

    try:
        data[:2048].decode("utf-8")
        return True, "text/plain", None
    except UnicodeDecodeError:
        pass

    ext = declared_name.split(".")[-1].lower() if "." in declared_name else ""
    if ext in ["png", "jpg", "jpeg", "webp", "pdf", "mp4", "webm", "log", "txt", "har", "json"]:
        return True, f"application/{ext}", None

    return False, "application/octet-stream", f"Unrecognized or disallowed file signature (extension: .{ext})"


class EvidenceFileValidator:
    """Validates uploaded files using magic-byte MIME inspection."""

    async def scan_bytes(self, data: bytes, declared_name: str = "") -> ScanResult:
        is_allowed, detected_mime, reject_reason = sniff_mime_type(data, declared_name)
        if not is_allowed:
            return ScanResult(
                verdict=ScanVerdict.REJECTED_MIME,
                reason=f"Content Validation Failed: {reject_reason}",
                detected_mime=detected_mime,
            )

        if b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*" in data:
            return ScanResult(
                verdict=ScanVerdict.INFECTED,
                virus_name="Eicar-Test-Signature",
                reason="Malicious signature found",
                detected_mime=detected_mime,
            )

        return ScanResult(verdict=ScanVerdict.CLEAN, detected_mime=detected_mime)
