import datetime
from typing import Dict, Any, Optional, Tuple
from dataclasses import dataclass

@dataclass
class SlaTarget:
    priority: str
    first_response_minutes: int
    resolution_minutes: int
    warning_threshold_percent: int = 75

DEFAULT_SLA_TARGETS: Dict[str, SlaTarget] = {
    "urgent": SlaTarget(priority="urgent", first_response_minutes=15, resolution_minutes=120),       # 2 hours
    "high": SlaTarget(priority="high", first_response_minutes=60, resolution_minutes=480),          # 8 hours
    "normal": SlaTarget(priority="normal", first_response_minutes=240, resolution_minutes=1440),     # 24 hours
    "low": SlaTarget(priority="low", first_response_minutes=480, resolution_minutes=2880)           # 48 hours
}

# Example enterprise holidays
ORGANIZATION_HOLIDAYS = {
    "2026-01-01",  # New Year's Day
    "2026-12-25",  # Christmas
    "2026-10-31"   # Corporate Maintenance Holiday
}

def is_business_day(date_obj: datetime.date) -> bool:
    """Checks if a given date is Monday-Friday and not a configured corporate holiday."""
    if date_obj.weekday() >= 5:  # 5=Saturday, 6=Sunday
        return False
    if date_obj.isoformat() in ORGANIZATION_HOLIDAYS:
        return False
    return True

def calculate_sla_deadline(
    created_at: datetime.datetime, 
    priority: str, 
    use_business_hours: bool = True,
    business_start_hour: int = 8,
    business_end_hour: int = 17
) -> Tuple[datetime.datetime, datetime.datetime]:
    """
    Calculates first_response_due_at and resolution_due_at.
    If use_business_hours is enabled, advances deadlines only during 8 AM - 5 PM on business days.
    """
    target = DEFAULT_SLA_TARGETS.get(priority.lower(), DEFAULT_SLA_TARGETS["normal"])
    
    if not use_business_hours or priority.lower() == "urgent":
        # 24/7 round-the-clock for P1 Urgent incidents or non-business hour policies
        first_resp_due = created_at + datetime.timedelta(minutes=target.first_response_minutes)
        resolution_due = created_at + datetime.timedelta(minutes=target.resolution_minutes)
        return first_resp_due, resolution_due

    # Business hours calculation for standard tickets
    def add_business_minutes(start_dt: datetime.datetime, minutes_to_add: int) -> datetime.datetime:
        current = start_dt
        remaining_minutes = minutes_to_add
        
        while remaining_minutes > 0:
            # Advance to next day if outside business hours or weekend/holiday
            if not is_business_day(current.date()):
                current = (current + datetime.timedelta(days=1)).replace(hour=business_start_hour, minute=0, second=0, microsecond=0)
                continue
                
            if current.hour < business_start_hour:
                current = current.replace(hour=business_start_hour, minute=0, second=0, microsecond=0)
            elif current.hour >= business_end_hour:
                current = (current + datetime.timedelta(days=1)).replace(hour=business_start_hour, minute=0, second=0, microsecond=0)
                continue
                
            # Minutes available today
            day_end = current.replace(hour=business_end_hour, minute=0, second=0, microsecond=0)
            available_today = int((day_end - current).total_seconds() / 60)
            
            if remaining_minutes <= available_today:
                current = current + datetime.timedelta(minutes=remaining_minutes)
                remaining_minutes = 0
            else:
                remaining_minutes -= available_today
                current = (current + datetime.timedelta(days=1)).replace(hour=business_start_hour, minute=0, second=0, microsecond=0)
                
        return current

    first_resp_due = add_business_minutes(created_at, target.first_response_minutes)
    resolution_due = add_business_minutes(created_at, target.resolution_minutes)
    return first_resp_due, resolution_due

def evaluate_ticket_sla_status(
    created_at_iso: str,
    priority: str,
    status: str,
    total_paused_minutes: int = 0
) -> Dict[str, Any]:
    """
    Evaluates real-time SLA window metrics for an active ticket.
    """
    try:
        created_at = datetime.datetime.fromisoformat(created_at_iso.replace("Z", "+00:00"))
    except Exception:
        created_at = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=30)
        
    target = DEFAULT_SLA_TARGETS.get(priority.lower(), DEFAULT_SLA_TARGETS["normal"])
    total_target_minutes = target.resolution_minutes
    
    now = datetime.datetime.now(datetime.timezone.utc)
    raw_elapsed_minutes = max(0, int((now - created_at).total_seconds() / 60))
    effective_elapsed_minutes = max(0, raw_elapsed_minutes - total_paused_minutes)
    
    minutes_remaining = max(0, total_target_minutes - effective_elapsed_minutes)
    percent_consumed = min(100.0, round((effective_elapsed_minutes / total_target_minutes) * 100, 1))
    
    is_breached = (effective_elapsed_minutes > total_target_minutes) and (status not in ["resolved", "closed"])
    is_warning = (percent_consumed >= target.warning_threshold_percent) and not is_breached
    
    hours = minutes_remaining // 60
    mins = minutes_remaining % 60
    due_label = f"{hours}h {mins}m left" if hours > 0 else f"{mins}m left"
    if is_breached:
        due_label = "SLA Breached"
        
    return {
        "priority": priority,
        "status": status,
        "total_target_minutes": total_target_minutes,
        "elapsed_minutes": effective_elapsed_minutes,
        "minutes_remaining": minutes_remaining,
        "percent_consumed": percent_consumed,
        "is_warning": is_warning,
        "is_breached": is_breached,
        "is_paused": (status == "pending_client"),
        "due_label": due_label
    }
