from __future__ import annotations
import datetime
import io
import uuid
from typing import Dict, Optional

import openpyxl
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import asc, desc
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import Ticket, User

from .serializers import build_filtered_ticket_stmt, serialize_sla_state

router = APIRouter()


@router.get("/tickets/meta")
async def get_ticket_filter_meta(_: User = Depends(get_current_user)):
    """Canonical severities and intake sources for dynamic filter dropdowns."""
    return {
        "severities": [
            {"value": "critical", "label": "Critical"},
            {"value": "high", "label": "High"},
            {"value": "medium", "label": "Medium"},
            {"value": "low", "label": "Low"},
        ],
        "sources": [
            {"value": "client_portal", "label": "Client Portal"},
            {"value": "business_support_portal", "label": "Business Support"},
            {"value": "developer_portal", "label": "Developer Portal"},
            {"value": "email", "label": "Inbound Email"},
        ],
    }


@router.get("/tickets/sla-alerts")
async def get_sla_breach_alerts(
    project_id: Optional[uuid.UUID] = Query(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Returns active unclosed SLA-breached tickets for developers, business support, and admins."""
    stmt, role = await build_filtered_ticket_stmt(
        db,
        user,
        project_id=project_id,
        sla_breached=True,
    )
    if role.dashboard_archetype == "client":
        return {"total": 0, "alerts": []}

    rows = (await db.execute(stmt.order_by(asc(Ticket.sla_due_at)).limit(30))).all()
    alerts = []
    for t, p, mod, _cat, ws, owner in rows:
        sla = serialize_sla_state(t, ws.is_closed, False)
        alerts.append({
            "id": str(t.id),
            "serial_no": t.serial_no,
            "ticket_number": t.ticket_number,
            "subject": t.subject,
            "severity": t.severity,
            "project": {"id": str(p.id), "code": p.code, "slug": p.slug, "name": p.name},
            "module_name": mod.name if mod else None,
            "status_name": ws.name,
            "action_owner_name": owner.name if owner else None,
            "sla": sla,
        })
    return {"total": len(alerts), "alerts": alerts}


@router.get("/tickets/survey-charts")
async def get_survey_charts(
    project_id: Optional[uuid.UUID] = Query(None),
    space_type: Optional[str] = Query(None),
    module_id: Optional[uuid.UUID] = Query(None),
    severity: Optional[str] = Query(None),
    status_id: Optional[uuid.UUID] = Query(None),
    raised_by: Optional[str] = Query(None),
    date_from: Optional[datetime.date] = Query(None),
    date_to: Optional[datetime.date] = Query(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Live Survey Charts computed directly from the active filter selection."""
    stmt, _ = await build_filtered_ticket_stmt(
        db,
        user,
        project_id=project_id,
        space_type=space_type,
        module_id=module_id,
        severity=severity,
        status_id=status_id,
        raised_by=raised_by,
        date_from=date_from,
        date_to=date_to,
    )
    rows = (await db.execute(stmt)).all()

    by_module: Dict[str, int] = {}
    by_severity: Dict[str, int] = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    by_status: Dict[str, int] = {}
    by_date: Dict[str, int] = {}

    for t, _p, mod, _cat, ws, _owner in rows:
        m_name = mod.name if mod else "Unassigned Module"
        by_module[m_name] = by_module.get(m_name, 0) + 1
        by_severity[t.severity] = by_severity.get(t.severity, 0) + 1
        by_status[ws.name] = by_status.get(ws.name, 0) + 1
        d_key = t.created_at.date().isoformat()
        by_date[d_key] = by_date.get(d_key, 0) + 1

    return {
        "total": len(rows),
        "by_module": [{"name": k, "count": v} for k, v in sorted(by_module.items(), key=lambda x: -x[1])],
        "by_severity": [{"name": k, "count": v} for k, v in by_severity.items()],
        "by_status": [{"name": k, "count": v} for k, v in by_status.items()],
        "by_date": [{"date": k, "count": v} for k, v in sorted(by_date.items())],
    }


@router.get("/tickets/export.xlsx")
async def export_tickets_excel(
    project_id: Optional[uuid.UUID] = Query(None),
    space_type: Optional[str] = Query(None),
    module_id: Optional[uuid.UUID] = Query(None),
    severity: Optional[str] = Query(None),
    status_id: Optional[uuid.UUID] = Query(None),
    search: Optional[str] = Query(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt, role = await build_filtered_ticket_stmt(
        db,
        user,
        project_id=project_id,
        space_type=space_type,
        module_id=module_id,
        severity=severity,
        status_id=status_id,
        search=search,
    )
    rows = (await db.execute(stmt.order_by(desc(Ticket.serial_no)).limit(2000))).all()
    is_client = role.dashboard_archetype == "client"

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Feedback Export"

    headers = [
        "Sl No", "Ticket #", "Project", "Module", "Category", "Severity",
        "Status", "Raised By", "Created At", "Deadline", "Description",
    ]
    if not is_client:
        headers.extend(["Action Owner", "BS Translated Brief", "Remarks", "Blocked"])
    ws.append(headers)

    for t, p, mod, cat, st, owner in rows:
        row_vals = [
            t.serial_no,
            t.ticket_number,
            p.name,
            mod.name if mod else "-",
            cat.name if cat else "-",
            t.severity.upper(),
            st.client_label if is_client else st.name,
            t.raised_by_name,
            t.created_at.strftime("%Y-%m-%d %H:%M"),
            t.deadline_date.isoformat() if t.deadline_date else "-",
            t.original_description,
        ]
        if not is_client:
            row_vals.extend([
                owner.name if owner else "Unassigned",
                t.bs_translated_brief or "",
                t.remarks or "",
                "Yes" if t.is_blocked else "No",
            ])
        ws.append(row_vals)

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=opsdesk_feedback_export.xlsx"},
    )
