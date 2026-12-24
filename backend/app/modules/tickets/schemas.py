from __future__ import annotations
import datetime
import uuid
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class TicketCreate(BaseModel):
    project_id: uuid.UUID
    module_id: Optional[uuid.UUID] = None
    category_id: Optional[uuid.UUID] = None
    severity: str = Field("medium", pattern="^(critical|high|medium|low)$")
    subject: str = Field(..., min_length=3, max_length=240)
    original_description: str = Field(..., min_length=3)
    bs_translated_brief: Optional[str] = None
    is_client_visible: bool = True
    deadline_date: Optional[datetime.date] = None
    assigned_team_id: Optional[uuid.UUID] = None
    action_owner_id: Optional[uuid.UUID] = None
    source: Optional[str] = None
    sla_enabled: bool = False
    sla_minutes: Optional[int] = Field(None, ge=1, le=525600)
    custom_fields: Dict[str, Any] = Field(default_factory=dict)


class TicketUpdate(BaseModel):
    module_id: Optional[uuid.UUID] = None
    category_id: Optional[uuid.UUID] = None
    status_id: Optional[uuid.UUID] = None
    severity: Optional[str] = Field(None, pattern="^(critical|high|medium|low)$")
    subject: Optional[str] = None
    bs_translated_brief: Optional[str] = None
    remarks: Optional[str] = None
    client_status_note: Optional[str] = None
    is_client_visible: Optional[bool] = None
    is_blocked: Optional[bool] = None
    blocker_reason: Optional[str] = None
    deadline_date: Optional[datetime.date] = None
    assigned_team_id: Optional[uuid.UUID] = None
    action_owner_id: Optional[uuid.UUID] = None
    sla_enabled: Optional[bool] = None
    sla_minutes: Optional[int] = Field(None, ge=1, le=525600)


class BulkTicketUpdate(BaseModel):
    ticket_ids: List[uuid.UUID] = Field(..., min_length=1)
    status_id: Optional[uuid.UUID] = None
    action_owner_id: Optional[uuid.UUID] = None
    assigned_team_id: Optional[uuid.UUID] = None
    deadline_date: Optional[datetime.date] = None
    remarks: Optional[str] = None


class CommentCreate(BaseModel):
    content: str = Field(..., min_length=1)
    visibility: str = Field("client_public", pattern="^(client_public|bs_internal|dev_internal)$")
    is_clarification_request: bool = False


class MeetingNoteCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    meeting_date: Optional[datetime.datetime] = None
    attendees: List[str] = Field(default_factory=list)
    summary: str = Field(..., min_length=3)
    action_items: List[Dict[str, Any]] = Field(default_factory=list)
    ticket_ids: List[uuid.UUID] = Field(default_factory=list)
