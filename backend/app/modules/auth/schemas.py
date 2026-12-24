from __future__ import annotations
from typing import Dict, List, Optional

from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    identifier: Optional[str] = None
    email: Optional[str] = None
    password: str


class InitialSetupRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    username: Optional[str] = Field(None, min_length=3, max_length=64)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    username: Optional[str] = Field(None, min_length=3, max_length=64)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    account_type: str = Field("client", pattern="^(client|developer|business_support)$")


class PreferencesUpdate(BaseModel):
    theme: Optional[str] = None
    column_filters: Optional[Dict[str, List[str]]] = None
    availability: Optional[str] = None


class ProfileUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    username: Optional[str] = Field(None, min_length=3, max_length=64)
    email: Optional[EmailStr] = None
    initials: Optional[str] = Field(None, min_length=1, max_length=4)
    shift: Optional[str] = Field(None, min_length=1, max_length=80)
    availability: Optional[str] = Field(None, pattern="^(available|on_break|offline|on_leave)$")
    backup_assignee_id: Optional[str] = None
    job_title: Optional[str] = Field(None, max_length=120)
    phone: Optional[str] = Field(None, max_length=40)
    timezone: Optional[str] = Field(None, max_length=64)
    status_note: Optional[str] = Field(None, max_length=160)
    theme: Optional[str] = Field(None, pattern="^(light|dark)$")
    notify_on_assign: Optional[bool] = None
    notify_on_status_change: Optional[bool] = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=6, max_length=128)
