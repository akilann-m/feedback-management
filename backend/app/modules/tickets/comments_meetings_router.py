from __future__ import annotations
import datetime
import uuid
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import check_project_permission, get_current_user
from app.db.session import get_db
from app.models import (
    MeetingNote,
    MeetingNoteTicket,
    Project,
    Ticket,
    TicketComment,
    User,
)
from app.services.audit_service import record_audit

from .schemas import CommentCreate, MeetingNoteCreate

router = APIRouter()


@router.post("/tickets/{ticket_id}/comments", status_code=status.HTTP_201_CREATED)
async def add_ticket_comment(
    ticket_id: uuid.UUID,
    payload: CommentCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ticket = (await db.execute(select(Ticket).where(Ticket.id == ticket_id, Ticket.is_deleted.is_(False)))).scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    proj = (await db.execute(select(Project).where(Project.id == ticket.project_id))).scalar_one()
    role, _ = await check_project_permission(db, user, proj)

    vis = "client_public" if role.dashboard_archetype == "client" else payload.visibility
    comment = TicketComment(
        ticket_id=ticket.id,
        author_id=user.id,
        author_name=user.name,
        author_role_label=role.name,
        visibility=vis,
        content=payload.content.strip(),
        is_clarification_request=payload.is_clarification_request,
    )
    db.add(comment)

    await record_audit(
        db,
        actor=user,
        action="ticket.comment_added",
        entity_type="ticket",
        entity_id=str(ticket.id),
        project_id=proj.id,
        ticket_id=ticket.id,
        ticket_serial_no=ticket.serial_no,
        what_changed=f"Added {vis} comment on #{ticket.ticket_number}",
    )
    await db.commit()
    return {"status": "success", "comment_id": str(comment.id)}


@router.delete("/tickets/{ticket_id}/comments/{comment_id}")
async def delete_ticket_comment(
    ticket_id: uuid.UUID,
    comment_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ticket = (await db.execute(select(Ticket).where(Ticket.id == ticket_id, Ticket.is_deleted.is_(False)))).scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    proj = (await db.execute(select(Project).where(Project.id == ticket.project_id))).scalar_one()
    _, perms = await check_project_permission(db, user, proj)

    comment = (
        await db.execute(
            select(TicketComment).where(TicketComment.id == comment_id, TicketComment.ticket_id == ticket.id)
        )
    ).scalar_one_or_none()
    if not comment:
        raise HTTPException(status_code=404, detail="Comment not found")

    if comment.author_id != user.id and "ticket:triage" not in perms and "ticket:delete" not in perms:
        raise HTTPException(status_code=403, detail="Not permitted to delete this comment")

    await db.delete(comment)
    await record_audit(
        db,
        actor=user,
        action="ticket.comment_deleted",
        entity_type="ticket",
        entity_id=str(ticket.id),
        project_id=proj.id,
        ticket_id=ticket.id,
        ticket_serial_no=ticket.serial_no,
        what_changed=f"Deleted comment {comment_id} on #{ticket.ticket_number}",
    )
    await db.commit()
    return {"status": "success"}


@router.get("/projects/{project_id}/meeting-notes")
async def list_meeting_notes(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = (await db.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    role, _ = await check_project_permission(db, user, proj)
    if role.dashboard_archetype == "client":
        raise HTTPException(status_code=403, detail="Meeting notes are internal")

    notes = (
        await db.execute(
            select(MeetingNote).where(MeetingNote.project_id == proj.id).order_by(desc(MeetingNote.meeting_date))
        )
    ).scalars().all()
    links = (
        await db.execute(
            select(MeetingNoteTicket.meeting_note_id, Ticket.id, Ticket.ticket_number, Ticket.serial_no)
            .join(Ticket, Ticket.id == MeetingNoteTicket.ticket_id)
            .where(Ticket.project_id == proj.id)
        )
    ).all()
    link_map: Dict[uuid.UUID, List[Dict[str, Any]]] = {}
    for mid, tid, tnum, sno in links:
        link_map.setdefault(mid, []).append({"id": str(tid), "ticket_number": tnum, "serial_no": sno})

    return {
        "data": [
            {
                "id": str(n.id),
                "title": n.title,
                "meeting_date": n.meeting_date.isoformat(),
                "attendees": n.attendees,
                "summary": n.summary,
                "action_items": n.action_items,
                "linked_tickets": link_map.get(n.id, []),
            }
            for n in notes
        ]
    }


@router.post("/projects/{project_id}/meeting-notes", status_code=status.HTTP_201_CREATED)
async def create_meeting_note(
    project_id: uuid.UUID,
    payload: MeetingNoteCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = (await db.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    await check_project_permission(db, user, proj, "meeting:manage")

    mn = MeetingNote(
        project_id=proj.id,
        title=payload.title.strip(),
        meeting_date=payload.meeting_date or datetime.datetime.now(datetime.timezone.utc),
        attendees=payload.attendees,
        summary=payload.summary.strip(),
        action_items=payload.action_items,
        created_by_id=user.id,
    )
    db.add(mn)
    await db.flush()
    for tid in payload.ticket_ids:
        db.add(MeetingNoteTicket(meeting_note_id=mn.id, ticket_id=tid))

    await record_audit(
        db,
        actor=user,
        action="meeting_note.created",
        entity_type="meeting_note",
        entity_id=str(mn.id),
        project_id=proj.id,
        what_changed=f"Logged meeting note '{mn.title}' linked to {len(payload.ticket_ids)} tickets",
    )
    await db.commit()
    return {"status": "success", "meeting_note_id": str(mn.id)}


@router.delete("/projects/{project_id}/meeting-notes/{note_id}")
async def delete_meeting_note(
    project_id: uuid.UUID,
    note_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    proj = (await db.execute(select(Project).where(Project.id == project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    await check_project_permission(db, user, proj, "meeting:manage")

    mn = (
        await db.execute(select(MeetingNote).where(MeetingNote.id == note_id, MeetingNote.project_id == proj.id))
    ).scalar_one_or_none()
    if not mn:
        raise HTTPException(status_code=404, detail="Meeting note not found")

    mtitle = mn.title
    await db.delete(mn)
    await record_audit(
        db,
        actor=user,
        action="meeting_note.deleted",
        entity_type="meeting_note",
        entity_id=str(note_id),
        project_id=proj.id,
        what_changed=f"Deleted meeting note '{mtitle}'",
    )
    await db.commit()
    return {"status": "success"}
