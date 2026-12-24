from __future__ import annotations
import uuid
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class ProjectCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=20)
    name: str = Field(..., min_length=2, max_length=140)
    space_type: str = Field("external", pattern="^(internal|external)$")
    client_org_name: Optional[str] = None
    description: Optional[str] = None
    health_summary: Optional[str] = None
    project_flag: Optional[int] = Field(None, ge=1, le=999999)
    team_ids: List[uuid.UUID] = Field(default_factory=list)
    initial_modules: List[str] = Field(default_factory=list)
    initial_categories: List[str] = Field(default_factory=list)
    sla_minutes: Optional[Dict[str, Optional[int]]] = None


class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    client_org_name: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = Field(None, pattern="^(active|at_risk|on_hold|completed|archived)$")
    health_summary: Optional[str] = None
    project_flag: Optional[int] = Field(None, ge=1, le=999999)
    custom_settings: Optional[Dict[str, Any]] = None
    sla_minutes: Optional[Dict[str, Optional[int]]] = None


class AssignMemberPayload(BaseModel):
    user_id: uuid.UUID
    project_role_id: Optional[uuid.UUID] = None


class AssignTeamPayload(BaseModel):
    team_id: uuid.UUID


class ModuleCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: Optional[str] = None
    visibility: str = Field("all", pattern="^(all|internal_only)$")
    default_team_id: Optional[uuid.UUID] = None
    default_assignee_id: Optional[uuid.UUID] = None
    sort_order: int = 1


class ModuleUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    visibility: Optional[str] = Field(None, pattern="^(all|internal_only)$")
    default_team_id: Optional[uuid.UUID] = None
    default_assignee_id: Optional[uuid.UUID] = None
    sort_order: Optional[int] = None
    status: Optional[str] = Field(None, pattern="^(active|archived)$")


class CategoryCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: Optional[str] = None
    visibility: str = Field("all", pattern="^(all|internal_only)$")
    default_severity: str = Field("medium", pattern="^(critical|high|medium|low)$")
    sort_order: int = 1


class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    visibility: Optional[str] = Field(None, pattern="^(all|internal_only)$")
    default_severity: Optional[str] = Field(None, pattern="^(critical|high|medium|low)$")
    sort_order: Optional[int] = None
    status: Optional[str] = Field(None, pattern="^(active|archived)$")


class StatusCreate(BaseModel):
    project_id: Optional[uuid.UUID] = None
    name: str = Field(..., min_length=2, max_length=80)
    description: Optional[str] = None
    client_label: str = "In Progress"
    is_closed: bool = False
    is_aging: bool = True
    requires_deadline: bool = False
    requires_remarks: bool = False
    applies_to_feedback: bool = True
    auto_close_hours: Optional[int] = Field(None, ge=1, le=720)
    auto_target_status_name: Optional[str] = None
    sort_order: int = 10


class StatusUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    client_label: Optional[str] = None
    is_closed: Optional[bool] = None
    is_aging: Optional[bool] = None
    requires_deadline: Optional[bool] = None
    requires_remarks: Optional[bool] = None
    applies_to_feedback: Optional[bool] = None
    auto_close_hours: Optional[int] = None
    auto_target_status_name: Optional[str] = None
    sort_order: Optional[int] = None
    status: Optional[str] = Field(None, pattern="^(active|archived)$")
