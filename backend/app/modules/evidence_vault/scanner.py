import asyncio
from dataclasses import dataclass
from enum import Enum
from typing import Optional, Tuple
from app.core.config import settings

class ScanVerdict(str, Enum):
    CLEAN = "clean"
    INFECTED = "infected"
    UNAVAILABLE = "unavailable"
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

    # Check for executable and shell script signatures (Deny list)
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
    elif data.startswith(b"\xff\xd8\xff"):
        return True, "image/jpeg", None
    elif len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return True, "image/webp", None
    elif data.startswith(b"%PDF-"):
        return True, "application/pdf", None
    elif len(data) >= 12 and data[4:8] == b"ftyp":
        return True, "video/mp4", None
    elif data.startswith(b"\x1aE\xdf\xa3"):
        return True, "video/webm", None
    else:
        # Check if ASCII / UTF-8 plain text (logs, errors, code snippets)
        try:
            data[:2048].decode("utf-8")
            return True, "text/plain", None
        except UnicodeDecodeError:
            pass

    # Generic binary fallback for recognized safe media extensions
    ext = declared_name.split(".")[-1].lower() if "." in declared_name else ""
    if ext in ["png", "jpg", "jpeg", "webp", "pdf", "mp4", "webm", "log", "txt", "har", "json"]:
        return True, f"application/{ext}", None

    return False, "application/octet-stream", f"Unrecognized or disallowed file signature (extension: .{ext})"

class ClamAVScanner:
    """
    Asynchronous TCP streaming client for ClamAV daemon (clamd) using INSTREAM protocol.
    Adheres to the fail-closed PolicyRequired design pattern and magic-byte sniffing.
    """
    def __init__(self, host: str = settings.CLAMAV_HOST, port: int = settings.CLAMAV_PORT):
        self.host = host
        self.port = port

    async def scan_bytes(self, data: bytes, declared_name: str = "") -> ScanResult:
        """
        Sniffs magic bytes then streams binary payload to clamd over TCP socket.
        """
        # 1. Magic-byte MIME sniffing
        is_allowed, detected_mime, reject_reason = sniff_mime_type(data, declared_name)
        if not is_allowed:
            return ScanResult(
                verdict=ScanVerdict.REJECTED_MIME,
                reason=f"Content Validation Failed: {reject_reason}",
                detected_mime=detected_mime
            )

        # 2. EICAR test string simulation check
        if b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*" in data:
            return ScanResult(
                verdict=ScanVerdict.INFECTED,
                virus_name="Eicar-Test-Signature",
                reason="Malicious signature found",
                detected_mime=detected_mime
            )

        # 3. Stream to ClamAV Daemon
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(self.host, self.port),
                timeout=2.0
            )
            
            # Send INSTREAM command
            writer.write(b"zINSTREAM\0")
            await writer.drain()

            # Send chunk size + chunk
            chunk_len = len(data).to_bytes(4, byteorder="big")
            writer.write(chunk_len + data)
            # Send 0-length chunk to terminate stream
            writer.write((0).to_bytes(4, byteorder="big"))
            await writer.drain()

            response = await reader.read(1024)
            writer.close()
            await writer.wait_closed()

            resp_str = response.decode("utf-8", errors="ignore").strip()
            if "OK" in resp_str:
                return ScanResult(verdict=ScanVerdict.CLEAN, detected_mime=detected_mime)
            elif "FOUND" in resp_str:
                virus = resp_str.split("FOUND")[0].strip()
                return ScanResult(verdict=ScanVerdict.INFECTED, virus_name=virus, detected_mime=detected_mime)
            else:
                return ScanResult(verdict=ScanVerdict.UNAVAILABLE, reason=f"Unexpected response: {resp_str}", detected_mime=detected_mime)

        except Exception as exc:
            # Scanner unreachable: Fail-Closed enforcement
            if settings.CLAMAV_POLICY == "required":
                return ScanResult(
                    verdict=ScanVerdict.UNAVAILABLE,
                    reason=f"ClamAV daemon unreachable ({exc}). File quarantined under PolicyRequired.",
                    detected_mime=detected_mime
                )
            else:
                return ScanResult(verdict=ScanVerdict.CLEAN, reason="PolicyOff fallback", detected_mime=detected_mime)
