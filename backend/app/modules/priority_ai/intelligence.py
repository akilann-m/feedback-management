import re
from typing import List, Dict, Any, Optional
from dataclasses import dataclass, asdict

@dataclass
class ExtractedEntities:
    category: str
    error_message: Optional[str]
    affected_module: Optional[str]
    steps_to_reproduce: Optional[str]
    expected_behavior: Optional[str]
    actual_behavior: Optional[str]
    confidence_score: float

@dataclass
class SubComplaint:
    index: int
    title: str
    description: str
    category: str
    priority: str
    extracted_error: Optional[str]
    affected_module: Optional[str]

def classify_email_category(subject: str, text: str) -> str:
    """Classifies an incoming email into one of 5 enterprise categories."""
    combined = f"{subject} {text}".lower()
    
    if any(k in combined for k in ["outage", "production down", "emergency", "sev1", "critical incident", "breach", "data loss"]):
        return "urgent_incident"
    elif any(k in combined for k in ["error", "bug", "exception", "failed", "failing", "failure", "504", "500", "crash", "timeout", "broken", "traceback", "expired", "degraded"]):
        return "bug_report"
    elif any(k in combined for k in ["feature request", "enhancement", "can we add", "suggestion", "would like to request", "roadmap"]):
        return "feature_request"
    elif any(k in combined for k in ["unacceptable", "terrible", "escalate", "compensation", "dissatisfied", "sla breach", "complaint"]):
        return "complaint"
    else:
        return "general_query"

def detect_multi_complaints(text: str) -> List[SubComplaint]:
    """
    Detects if one email contains multiple independent issues (e.g. numbered issues,
    bullet points, or distinct topic markers) and splits them into discrete sub-complaints.
    """
    lines = text.split("\n")
    issues = []
    
    # Pattern matching for "Issue 1:", "1.", "Problem 1:", "Bug 1:"
    issue_pattern = re.compile(r"(?i)^(?:(?:issue|problem|bug|ticket|item)\s*#?\s*(\d+)[:\.\-]|(\d+)[\.\)]\s+)(.+)")
    
    current_issue_title = None
    current_issue_body = []
    
    for line in lines:
        stripped = line.strip()
        match = issue_pattern.match(stripped)
        if match:
            if current_issue_title and current_issue_body:
                issues.append((current_issue_title, "\n".join(current_issue_body).strip()))
                current_issue_body = []
            
            # Group 3 is title remainder
            title_text = match.group(3) if match.group(3) else stripped
            current_issue_title = title_text
        elif current_issue_title:
            current_issue_body.append(line)
            
    if current_issue_title and current_issue_body:
        issues.append((current_issue_title, "\n".join(current_issue_body).strip()))
        
    # If no numbered list, check for explicit markdown headers "## Issue"
    if not issues:
        header_blocks = re.split(r"(?i)\n(?:##|\*\*Issue|\*\*Problem)\s*", text)
        if len(header_blocks) > 2:
            for idx, block in enumerate(header_blocks[1:], start=1):
                block_lines = block.strip().split("\n")
                issues.append((block_lines[0], "\n".join(block_lines[1:]).strip()))

    result: List[SubComplaint] = []
    for idx, (title, body) in enumerate(issues, start=1):
        cat = classify_email_category(title, body)
        entities = extract_smart_information(body, title)
        result.append(SubComplaint(
            index=idx,
            title=title[:120],
            description=body,
            category=cat,
            priority="urgent" if cat == "urgent_incident" else ("high" if cat == "bug_report" else "normal"),
            extracted_error=entities.error_message,
            affected_module=entities.affected_module
        ))
        
    return result

def extract_smart_information(text: str, subject: str = "") -> ExtractedEntities:
    """Extracts structured entities, error messages, and reproduction steps from raw text."""
    combined = f"{subject}\n{text}"
    cat = classify_email_category(subject, text)
    
    # Error message extraction
    error_match = re.search(r"(?i)(?:error|exception|status|code|failed with|returns|returned|received|got)\s*[:=\-]?\s*([0-9]{3}[^\n\.,;]*|[A-Za-z0-9_]+Error|[A-Za-z0-9_]+Exception|Gateway Timeout|Internal Server Error[^\n\.,;]*)", combined)
    if not error_match:
        error_match = re.search(r"(?i)\b([0-9]{3}\s+(?:Gateway Timeout|Internal Server Error|Bad Gateway|Service Unavailable|Unauthorized|Forbidden))\b", combined)
    error_message = error_match.group(1).strip() if error_match else None
    
    # Affected module extraction
    affected_module = None
    if re.search(r"(?i)\b(tls|ssl|cert|certificate|domain|dns)\b", combined):
        affected_module = "Infrastructure & TLS"
    elif re.search(r"(?i)\b(checkout|payment|stripe|adyen|webhook)\b|\bpayment\s+gateway\b", combined):
        affected_module = "Checkout & Webhooks"
    elif re.search(r"(?i)\b(sso|saml|okta|login|auth|session|token|redirect)\b", combined):
        affected_module = "Authentication & SSO"
    elif re.search(r"(?i)\b(database|postgres|sql|query|schema|migration)\b", combined):
        affected_module = "Database Layer"
    elif re.search(r"(?i)\b(report|export|csv|dashboard|analytics)\b", combined):
        affected_module = "Reporting & Analytics"
    else:
        affected_module = "General Core Services"
        
    # Steps to reproduce
    repro_match = re.search(r"(?i)(?:steps to reproduce|reproduction steps|how to reproduce)[:\s]*([\s\S]+?)(?:\n\n|\n[A-Z]|$)", text)
    steps_to_reproduce = repro_match.group(1).strip() if repro_match else None
    if not steps_to_reproduce:
        if "when" in combined.lower():
            when_match = re.search(r"(?i)(when [^\.\n]+(?:\.|\n))", combined)
            if when_match:
                steps_to_reproduce = when_match.group(1).strip()
                
    # Expected vs Actual
    expected_match = re.search(r"(?i)(?:expected behavior|expected)[:\s]*([^\n\.]+\.?)", combined)
    expected_behavior = expected_match.group(1).strip() if expected_match else "Operations and requests complete with HTTP 200 OK without timeout."
    
    actual_match = re.search(r"(?i)(?:actual behavior|actual|result)[:\s]*([^\n\.]+\.?)", combined)
    actual_behavior = actual_match.group(1).strip() if actual_match else (error_message or "Request fails or times out.")
    
    confidence = 0.94 if (error_message and affected_module) else (0.85 if affected_module else 0.72)
    
    return ExtractedEntities(
        category=cat,
        error_message=error_message,
        affected_module=affected_module,
        steps_to_reproduce=steps_to_reproduce,
        expected_behavior=expected_behavior,
        actual_behavior=actual_behavior,
        confidence_score=confidence
    )

def generate_draft_reply(
    ticket_number: str,
    client_name: str,
    subject: str,
    category: str,
    extracted_error: Optional[str] = None,
    affected_module: Optional[str] = None
) -> Dict[str, str]:
    """
    Generates a draft response for staff authorization.
    Strict enterprise policy: Drafts are advisory and require human review.
    """
    if category == "urgent_incident" or "checkout" in subject.lower() or "504" in str(extracted_error):
        body = (
            f"Dear {client_name},\n\n"
            f"Thank you for notifying Opsdesk regarding the incident reported under #{ticket_number}: '{subject}'.\n\n"
            f"Our Senior Operations and Engineering Leads have initiated high-priority investigation into the "
            f"{affected_module or 'affected service'}, specifically targeting the {extracted_error or 'upstream timeout'} error.\n\n"
            f"We have engaged our network infrastructure telemetry to trace the gateway latency. "
            f"An engineer has been assigned to your ticket, and we will provide a milestone update within 30 minutes.\n\n"
            f"Best regards,\nOpsdesk Technical Support Operations"
        )
    elif category == "bug_report":
        body = (
            f"Dear {client_name},\n\n"
            f"We have logged your bug report #{ticket_number} regarding '{subject}'.\n\n"
            f"Our engineering team has isolated the issue within '{affected_module or 'the application'}' and is currently "
            f"replicating the behavior in our staging environment.\n\n"
            f"To accelerate resolution, if you have additional diagnostic logs, screen recordings, or HTTP HAR traces, "
            f"please reply directly to this email or attach them via your secure Client Portal.\n\n"
            f"Sincerely,\nOpsdesk Enterprise Support"
        )
    else:
        body = (
            f"Dear {client_name},\n\n"
            f"Thank you for contacting Opsdesk. We have registered your request under ticket #{ticket_number}.\n\n"
            f"A support specialist has been assigned and is reviewing your inquiry. We will update you as soon as the details are confirmed.\n\n"
            f"Best regards,\nOpsdesk Client Services"
        )
        
    return {
        "ticket_number": ticket_number,
        "suggested_reply": body,
        "human_review_required": True,
        "disclaimer": "CONFIDENTIAL: This draft was generated by Opsdesk Intelligence. Staff review and authorization are mandatory before dispatch."
    }
