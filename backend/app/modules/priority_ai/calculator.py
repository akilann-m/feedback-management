from dataclasses import dataclass
from typing import Tuple

@dataclass
class PriorityResult:
    priority: str  # 'urgent', 'high', 'normal', 'low'
    score: float
    severity: int
    urgency: int
    business_impact: int
    reasoning: str

def calculate_bug_priority(
    text: str, 
    subject: str, 
    client_tier: str = "standard", 
    prompt_injection_flag: bool = False
) -> PriorityResult:
    """
    Computes deterministic bug priority score and reasoning based on keywords,
    affected surface area, client enterprise tier, and prompt safety flags.
    """
    if prompt_injection_flag:
        return PriorityResult(
            priority="normal",
            score=3.0,
            severity=3,
            urgency=3,
            business_impact=3,
            reasoning="Automated priority scoring downgraded to Normal due to detected adversarial prompt injection signature. Held for manual Lead review."
        )

    combined = f"{subject} {text}".lower()
    
    # Severity assessment (1-5)
    severity = 2
    if any(k in combined for k in ["timeout", "504", "500", "crash", "data loss", "corrupt", "down", "outage", "blocker"]):
        severity = 5
    elif any(k in combined for k in ["loop", "fail", "slow", "lag", "expire", "unauthorized"]):
        severity = 4
    elif any(k in combined for k in ["request", "quota", "missing", "delay"]):
        severity = 3

    # Urgency assessment (1-5)
    urgency = 2
    if any(k in combined for k in ["checkout", "payment", "sso", "login", "production", "live"]):
        urgency = 5
    elif any(k in combined for k in ["soon", "urgent", "customer", "blocking"]):
        urgency = 4
    elif any(k in combined for k in ["invoice", "report", "quota"]):
        urgency = 2

    # Business impact assessment (1-5)
    impact = 2
    if client_tier == "enterprise_priority":
        impact += 1
    if "checkout" in combined or "payment" in combined:
        impact = 5
    elif "sso" in combined or "security" in combined:
        impact = 4

    # Weighted calculation
    score = (severity * 0.4) + (urgency * 0.4) + (impact * 0.2)

    if score >= 4.2:
        priority = "urgent"
        reason = f"High severity ({severity}/5) and urgency ({urgency}/5) on critical user path with direct revenue/security impact."
    elif score >= 3.2:
        priority = "high"
        reason = f"Elevated operational impact ({severity}/5, {urgency}/5) requiring same-day engineering triage under SLA."
    elif score >= 2.2:
        priority = "normal"
        reason = f"Standard operational inquiry with moderate business impact ({impact}/5)."
    else:
        priority = "low"
        reason = "Non-blocking informational or reporting request."

    return PriorityResult(
        priority=priority,
        score=round(score, 2),
        severity=severity,
        urgency=urgency,
        business_impact=impact,
        reasoning=reason
    )
