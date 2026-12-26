"""Site menus for 100% admin-managed Header, More dropdown, and Footer links + header CTA settings

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-26 12:00:00
"""
import json
import uuid

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

DEFAULT_MENUS = [
    ("header", "Memberships", "/memberships", None, 1),
    ("header", "Classes", "/classes", None, 2),
    ("header", "Trainers", "/trainers", None, 3),
    ("header", "Blog", "/blog", None, 4),
    ("header_more", "About us", "/about", None, 1),
    ("header_more", "Corporate wellness", "/corporate", None, 2),
    ("header_more", "Franchise", "/franchise", None, 3),
    ("header_more", "Careers", "/careers", None, 4),
    ("header_more", "Gallery", "/gallery", None, 5),
    ("header_more", "FAQ", "/faq", None, 6),
    ("header_more", "Contact", "/contact", None, 7),
    ("footer_company", "Memberships", "/memberships", None, 1),
    ("footer_company", "Classes", "/classes", None, 2),
    ("footer_company", "Trainers", "/trainers", None, 3),
    ("footer_company", "Blog", "/blog", None, 4),
    ("footer_company", "About us", "/about", None, 5),
    ("footer_company", "Corporate wellness", "/corporate", None, 6),
    ("footer_company", "Franchise", "/franchise", None, 7),
    ("footer_company", "Careers", "/careers", None, 8),
    ("footer_company", "Gallery", "/gallery", None, 9),
    ("footer_company", "FAQ", "/faq", None, 10),
    ("footer_company", "Contact", "/contact", None, 11),
    ("footer_resources", "Free tools", "/tools", None, 1),
    ("footer_resources", "BMI calculator", "/tools/bmi-calculator", None, 2),
    ("footer_resources", "Calorie calculator", "/tools/calorie-calculator", None, 3),
    ("footer_resources", "Free trial pass", "/free-trial", None, 4),
    ("footer_resources", "Privacy policy", "/privacy", None, 5),
    ("footer_resources", "Terms & conditions", "/terms", None, 6),
    ("footer_resources", "Refund policy", "/refund-policy", None, 7),
]


def upgrade() -> None:
    op.create_table(
        "site_menus",
        sa.Column("location", sa.String(length=40), nullable=False),
        sa.Column("label", sa.String(length=80), nullable=False),
        sa.Column("href", sa.String(length=300), nullable=False),
        sa.Column("badge_text", sa.String(length=30), nullable=True),
        sa.Column("sort_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("is_visible", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("open_in_new_tab", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_site_menus")),
    )
    op.create_index(op.f("ix_site_menus_location"), "site_menus", ["location"], unique=False)

    conn = op.get_bind()
    for loc, lbl, href, badge, sort_ord in DEFAULT_MENUS:
        conn.execute(
            sa.text(
                "INSERT INTO site_menus (id, location, label, href, badge_text, sort_order, is_visible, open_in_new_tab) "
                "VALUES (:id, :loc, :lbl, :href, :badge, :ord, true, false)"
            ),
            {"id": str(uuid.uuid4()), "loc": loc, "lbl": lbl, "href": href, "badge": badge, "ord": sort_ord},
        )
    for k, v in (("header_cta_label", "Free trial"), ("header_cta_href", "/free-trial")):
        conn.execute(
            sa.text('INSERT INTO settings (key, value, "group") VALUES (:k, CAST(:v AS jsonb), \'brand\') ON CONFLICT (key) DO NOTHING'),
            {"k": k, "v": json.dumps(v)},
        )


def downgrade() -> None:
    op.drop_index(op.f("ix_site_menus_location"), table_name="site_menus")
    op.drop_table("site_menus")
