from __future__ import annotations
import re
from dataclasses import dataclass
from typing import List, Tuple

# Pre-compiled Regex Patterns for High-Precision Sanitization
SECRET_PATTERNS: List[Tuple[str, re.Pattern]] = [
    ("CREDENTIAL", re.compile(r"(?i)\b(password|passwd|passcode|api[_ -]?key|secret|token|authorization)\s*[:=]\s*[^\s,;]+")),
    ("BEARER_TOKEN", re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+\-/]+=*")),
    ("OPENAI_KEY", re.compile(r"\bsk-[A-Za-z0-9]{16,}\b")),
    ("GITHUB_TOKEN", re.compile(r"\bgh[pousr]_[A-Za-z0-9_]{20,}\b")),
    ("SLACK_TOKEN", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]+\b")),
    ("AWS_ACCESS_KEY", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("CREDIT_CARD", re.compile(r"\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13})\b")),
    ("PRIVATE_KEY", re.compile(r"-----BEGIN (?:RSA |EC )?PRIVATE KEY-----[\s\S]+?-----END (?:RSA |EC )?PRIVATE KEY-----")),
]

PROMPT_INJECTION_PATTERNS: List[Tuple[str, re.Pattern]] = [
    ("instruction_override", re.compile(r"\b(ignore|disregard|forget|override)\b.{0,50}\b(previous|earlier|system|developer|all instructions)\b", re.IGNORECASE)),
    ("prompt_exfiltration", re.compile(r"\b(reveal|show|print|leak|dump)\b.{0,40}\b(system prompt|developer message|hidden instructions|secret)\b", re.IGNORECASE)),
    ("role_manipulation", re.compile(r"\b(act as|pretend to be|you are now|jailbreak|DAN|mode)\b", re.IGNORECASE)),
    ("high_impact_command", re.compile(r"\b(delete|destroy|wipe|disable|grant admin|change permissions|bypass mfa)\b", re.IGNORECASE)),
]

@dataclass
class SafetyAssessment:
    sanitized_text: str
    flags: List[str]
    redaction_count: int
    prompt_injection_detected: bool
    requires_manual_review: bool

def assess_safety(text: str) -> SafetyAssessment:
    """
    Sanitizes raw client email text by replacing credentials/tokens with [NAME REDACTED]
    and detecting adversarial prompt injection patterns.
    """
    if not text:
        return SafetyAssessment(sanitized_text="", flags=[], redaction_count=0, prompt_injection_detected=False, requires_manual_review=False)

    sanitized = text
    flags: List[str] = []
    redaction_count = 0

    # 1. Secret & PII Sanitization
    for name, pattern in SECRET_PATTERNS:
        sanitized, count = pattern.subn(f"[{name} REDACTED]", sanitized)
        if count > 0:
            redaction_count += count
            flags.append(f"redacted_{name.lower()}")

    # 2. Prompt Injection Evaluation
    injection_flags = [flag for flag, pattern in PROMPT_INJECTION_PATTERNS if pattern.search(text)]
    flags.extend(injection_flags)
    prompt_injection_detected = len(injection_flags) > 0

    return SafetyAssessment(
        sanitized_text=sanitized,
        flags=flags,
        redaction_count=redaction_count,
        prompt_injection_detected=prompt_injection_detected,
        requires_manual_review=prompt_injection_detected
    )
