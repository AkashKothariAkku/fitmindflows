"""referral programme: users.referral_code (+backfill), users.pending_bonus_days, referrals table, settings, permissions

Revision ID: 0002
Revises: 0001
Create Date: 2026-09-21 18:00:00
"""
import json
import secrets

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(8))


def upgrade() -> None:
    op.add_column("users", sa.Column("referral_code", sa.String(length=12), nullable=True))
    op.add_column("users", sa.Column("pending_bonus_days", sa.Integer(), server_default="0", nullable=False))
    op.create_unique_constraint(op.f("uq_users_referral_code"), "users", ["referral_code"])
    op.create_table(
        "referrals",
        sa.Column("referrer_id", sa.UUID(), nullable=False),
        sa.Column("referee_id", sa.UUID(), nullable=False),
        sa.Column("code_used", sa.String(length=12), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="pending", nullable=False),
        sa.Column("reward_days", sa.Integer(), server_default="0", nullable=False),
        sa.Column("rewarded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["referee_id"], ["users.id"], name=op.f("fk_referrals_referee_id_users"), ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["referrer_id"], ["users.id"], name=op.f("fk_referrals_referrer_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_referrals")),
        sa.UniqueConstraint("referee_id", name=op.f("uq_referrals_referee_id")),
    )
    op.create_index(op.f("ix_referrals_referrer_id"), "referrals", ["referrer_id"], unique=False)

    conn = op.get_bind()
    # backfill: every existing user gets a code
    ids = [r[0] for r in conn.execute(sa.text("SELECT id FROM users WHERE referral_code IS NULL"))]
    used: set[str] = set()
    for uid in ids:
        c = _code()
        while c in used:
            c = _code()
        used.add(c)
        conn.execute(sa.text("UPDATE users SET referral_code = :c WHERE id = :i"), {"c": c, "i": uid})
    # default programme settings (do not overwrite anything an admin already set)
    for key, val in (("referral_reward_days", 7), ("referral_welcome_discount_percent", 10)):
        conn.execute(
            sa.text('INSERT INTO settings (key, value, "group") VALUES (:k, CAST(:v AS jsonb), \'referral\') ON CONFLICT (key) DO NOTHING'),
            {"k": key, "v": json.dumps(val)},
        )
    # new permission resource for the seeded roles that get it by default
    for role, perm in (("admin", "referrals:manage"), ("branch_manager", "referrals:read"), ("sales", "referrals:read")):
        row = conn.execute(sa.text("SELECT id, permissions FROM roles WHERE name = :n"), {"n": role}).first()
        if row:
            perms = list(row[1] or [])
            if perm not in perms and "*" not in perms:
                conn.execute(sa.text("UPDATE roles SET permissions = CAST(:p AS jsonb) WHERE id = :i"), {"p": json.dumps(perms + [perm]), "i": row[0]})


def downgrade() -> None:
    conn = op.get_bind()
    for role, perm in (("admin", "referrals:manage"), ("branch_manager", "referrals:read"), ("sales", "referrals:read")):
        row = conn.execute(sa.text("SELECT id, permissions FROM roles WHERE name = :n"), {"n": role}).first()
        if row and perm in (row[1] or []):
            conn.execute(sa.text("UPDATE roles SET permissions = CAST(:p AS jsonb) WHERE id = :i"), {"p": json.dumps([p for p in row[1] if p != perm]), "i": row[0]})
    conn.execute(sa.text("DELETE FROM settings WHERE key IN ('referral_reward_days','referral_welcome_discount_percent')"))
    op.drop_index(op.f("ix_referrals_referrer_id"), table_name="referrals")
    op.drop_table("referrals")
    op.drop_constraint(op.f("uq_users_referral_code"), "users", type_="unique")
    op.drop_column("users", "pending_bonus_days")
    op.drop_column("users", "referral_code")
