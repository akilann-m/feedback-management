"""add user username column

Revision ID: a8d3c9f12b40
Revises: 16f3f2f04733
Create Date: 2026-12-18 11:35:00.000000

"""
from typing import Sequence, Union
import re

from alembic import op
import sqlalchemy as sa


revision: str = "a8d3c9f12b40"
down_revision: Union[str, Sequence[str], None] = "16f3f2f04733"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("username", sa.String(length=64), nullable=True))
    op.create_index(op.f("ix_users_username"), "users", ["username"], unique=True)

    # Backfill unique usernames for any existing accounts from email local-part
    bind = op.get_bind()
    rows = bind.execute(sa.text("SELECT id, email FROM users WHERE username IS NULL ORDER BY created_at ASC")).fetchall()
    used: set[str] = set()
    for uid, email in rows:
        base = re.sub(r"[^a-z0-9._-]", "", (email or "user").split("@")[0].lower())
        if len(base) < 3:
            base = f"user_{base}" if base else "user"
        candidate = base[:56]
        idx = 2
        while candidate in used:
            candidate = f"{base[:50]}_{idx}"
            idx += 1
        used.add(candidate)
        bind.execute(sa.text("UPDATE users SET username = :u WHERE id = :id"), {"u": candidate, "id": uid})


def downgrade() -> None:
    op.drop_index(op.f("ix_users_username"), table_name="users")
    op.drop_column("users", "username")
