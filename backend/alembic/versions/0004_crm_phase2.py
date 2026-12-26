"""Phase 2 CRM: message_templates, pos_products, pos_orders

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-12 18:40:00
"""
import uuid

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

DEFAULT_TEMPLATES = [
    ("Renewal Reminder (7d)", "whatsapp", "renewal", "Hi {name}, your FitMindFlows {plan} membership expires on {expiry_date}. Reply to renew and keep your streak going!"),
    ("Win-Back Offer", "whatsapp", "winback", "Hey {name}! We miss you at FitMindFlows. Come back this week and ask the front desk for our returning member offer!"),
    ("Missed Workout Nudge", "whatsapp", "missed_workout", "Hey {name}, haven't seen you in the gym lately! Everything okay with your training? Let's get a session in this week."),
    ("Welcome Onboarding", "whatsapp", "welcome", "Welcome to FitMindFlows, {name}! Your {plan} is active. Book your BCA & goal assessment at the front desk."),
]


def upgrade() -> None:
    op.create_table(
        "message_templates",
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("channel", sa.String(length=20), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_message_templates")),
    )

    op.create_table(
        "pos_products",
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("sku", sa.String(length=60), nullable=True),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("price", sa.Numeric(10, 2), nullable=False),
        sa.Column("stock_qty", sa.Integer(), server_default="0", nullable=False),
        sa.Column("branch_id", sa.UUID(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], name=op.f("fk_pos_products_branch_id_branches")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_pos_products")),
    )
    op.create_index(op.f("ix_pos_products_sku"), "pos_products", ["sku"], unique=False)

    op.create_table(
        "pos_orders",
        sa.Column("user_id", sa.UUID(), nullable=True),
        sa.Column("branch_id", sa.UUID(), nullable=True),
        sa.Column("actor_id", sa.UUID(), nullable=True),
        sa.Column("items", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("total", sa.Numeric(10, 2), nullable=False),
        sa.Column("payment_method", sa.String(length=20), nullable=False),
        sa.Column("invoice_no", sa.String(length=60), nullable=False),
        sa.Column("reference", sa.String(length=120), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], name=op.f("fk_pos_orders_actor_id_users")),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], name=op.f("fk_pos_orders_branch_id_branches")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_pos_orders_user_id_users"), ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_pos_orders")),
        sa.UniqueConstraint("invoice_no", name=op.f("uq_pos_orders_invoice_no")),
    )
    op.create_index(op.f("ix_pos_orders_user_id"), "pos_orders", ["user_id"], unique=False)

    conn = op.get_bind()
    for name, channel, category, body in DEFAULT_TEMPLATES:
        conn.execute(
            sa.text(
                "INSERT INTO message_templates (id, name, channel, category, body, is_active) "
                "VALUES (:id, :name, :channel, :category, :body, true)"
            ),
            {"id": str(uuid.uuid4()), "name": name, "channel": channel, "category": category, "body": body},
        )


def downgrade() -> None:
    op.drop_index(op.f("ix_pos_orders_user_id"), table_name="pos_orders")
    op.drop_table("pos_orders")
    op.drop_index(op.f("ix_pos_products_sku"), table_name="pos_products")
    op.drop_table("pos_products")
    op.drop_table("message_templates")
