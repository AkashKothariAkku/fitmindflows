"""bodybuilding CRM: extended progress_logs, member_crm_profiles, member_activities, pt_packages, coach_checkins, strength_prs

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-12 18:15:00
"""
import json

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

ROLE_PERMS = {
    "admin": ["crm:manage", "pt_packages:manage"],
    "branch_manager": ["crm:manage", "pt_packages:manage"],
    "sales": ["crm:manage"],
    "front_desk": ["crm:read", "crm:create", "crm:update", "pt_packages:read"],
    "trainer": ["crm:read", "crm:update", "pt_packages:read", "pt_packages:update"],
}


def upgrade() -> None:
    # Extend progress_logs with bodybuilding BCA & anthropometric fields
    for col, typ in (
        ("muscle_mass_kg", sa.Numeric(5, 2)),
        ("bmr_kcal", sa.Integer()),
        ("visceral_fat", sa.Numeric(4, 1)),
        ("shoulders", sa.Numeric(5, 1)),
        ("arms_left", sa.Numeric(5, 1)),
        ("arms_right", sa.Numeric(5, 1)),
        ("forearms", sa.Numeric(5, 1)),
        ("thighs_left", sa.Numeric(5, 1)),
        ("thighs_right", sa.Numeric(5, 1)),
        ("calves", sa.Numeric(5, 1)),
    ):
        op.add_column("progress_logs", sa.Column(col, typ, nullable=True))

    op.create_table(
        "member_crm_profiles",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("goal", sa.String(length=40), nullable=True),
        sa.Column("experience_level", sa.String(length=30), nullable=True),
        sa.Column("training_split", sa.String(length=80), nullable=True),
        sa.Column("height_cm", sa.Numeric(5, 1), nullable=True),
        sa.Column("target_weight_kg", sa.Numeric(5, 2), nullable=True),
        sa.Column("target_body_fat", sa.Numeric(4, 1), nullable=True),
        sa.Column("assigned_trainer_id", sa.UUID(), nullable=True),
        sa.Column("tags", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("parq_completed", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("waiver_signed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("injuries", sa.Text(), nullable=True),
        sa.Column("medical_conditions", sa.Text(), nullable=True),
        sa.Column("supplement_stack", sa.Text(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["assigned_trainer_id"], ["trainers.id"], name=op.f("fk_member_crm_profiles_assigned_trainer_id_trainers")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_member_crm_profiles_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_member_crm_profiles")),
        sa.UniqueConstraint("user_id", name=op.f("uq_member_crm_profiles_user_id")),
    )
    op.create_index(op.f("ix_member_crm_profiles_assigned_trainer_id"), "member_crm_profiles", ["assigned_trainer_id"], unique=False)
    op.create_index(op.f("ix_member_crm_profiles_user_id"), "member_crm_profiles", ["user_id"], unique=True)

    op.create_table(
        "member_activities",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("actor_id", sa.UUID(), nullable=True),
        sa.Column("kind", sa.String(length=30), nullable=False),
        sa.Column("summary", sa.String(length=300), nullable=False),
        sa.Column("details", sa.Text(), nullable=True),
        sa.Column("meta", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], name=op.f("fk_member_activities_actor_id_users")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_member_activities_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_member_activities")),
    )
    op.create_index(op.f("ix_member_activities_kind"), "member_activities", ["kind"], unique=False)
    op.create_index(op.f("ix_member_activities_user_id"), "member_activities", ["user_id"], unique=False)

    op.create_table(
        "pt_packages",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("trainer_id", sa.UUID(), nullable=True),
        sa.Column("branch_id", sa.UUID(), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("sessions_total", sa.Integer(), nullable=False),
        sa.Column("sessions_used", sa.Integer(), server_default="0", nullable=False),
        sa.Column("price", sa.Numeric(10, 2), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("starts_on", sa.Date(), nullable=True),
        sa.Column("expires_on", sa.Date(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], name=op.f("fk_pt_packages_branch_id_branches")),
        sa.ForeignKeyConstraint(["trainer_id"], ["trainers.id"], name=op.f("fk_pt_packages_trainer_id_trainers")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_pt_packages_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_pt_packages")),
    )
    op.create_index(op.f("ix_pt_packages_status"), "pt_packages", ["status"], unique=False)
    op.create_index(op.f("ix_pt_packages_trainer_id"), "pt_packages", ["trainer_id"], unique=False)
    op.create_index(op.f("ix_pt_packages_user_id"), "pt_packages", ["user_id"], unique=False)

    op.create_table(
        "coach_checkins",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("trainer_id", sa.UUID(), nullable=True),
        sa.Column("checkin_date", sa.Date(), nullable=False),
        sa.Column("weight_kg", sa.Numeric(5, 2), nullable=True),
        sa.Column("adherence_diet", sa.Integer(), nullable=True),
        sa.Column("adherence_training", sa.Integer(), nullable=True),
        sa.Column("sleep_hours", sa.Numeric(3, 1), nullable=True),
        sa.Column("energy_level", sa.Integer(), nullable=True),
        sa.Column("soreness_level", sa.Integer(), nullable=True),
        sa.Column("client_notes", sa.Text(), nullable=True),
        sa.Column("coach_feedback", sa.Text(), nullable=True),
        sa.Column("macro_adjustments", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["trainer_id"], ["trainers.id"], name=op.f("fk_coach_checkins_trainer_id_trainers")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_coach_checkins_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_coach_checkins")),
    )
    op.create_index(op.f("ix_coach_checkins_checkin_date"), "coach_checkins", ["checkin_date"], unique=False)
    op.create_index(op.f("ix_coach_checkins_status"), "coach_checkins", ["status"], unique=False)
    op.create_index(op.f("ix_coach_checkins_trainer_id"), "coach_checkins", ["trainer_id"], unique=False)
    op.create_index(op.f("ix_coach_checkins_user_id"), "coach_checkins", ["user_id"], unique=False)

    op.create_table(
        "strength_prs",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("exercise", sa.String(length=120), nullable=False),
        sa.Column("weight_kg", sa.Numeric(6, 2), nullable=False),
        sa.Column("reps", sa.Integer(), nullable=False),
        sa.Column("estimated_1rm", sa.Numeric(6, 2), nullable=True),
        sa.Column("recorded_at", sa.Date(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_strength_prs_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_strength_prs")),
    )
    op.create_index(op.f("ix_strength_prs_exercise"), "strength_prs", ["exercise"], unique=False)
    op.create_index(op.f("ix_strength_prs_recorded_at"), "strength_prs", ["recorded_at"], unique=False)
    op.create_index(op.f("ix_strength_prs_user_id"), "strength_prs", ["user_id"], unique=False)

    conn = op.get_bind()
    for role, add_perms in ROLE_PERMS.items():
        row = conn.execute(sa.text("SELECT id, permissions FROM roles WHERE name = :n"), {"n": role}).first()
        if row:
            perms = list(row[1] or [])
            if "*" not in perms:
                updated = perms + [p for p in add_perms if p not in perms]
                conn.execute(sa.text("UPDATE roles SET permissions = CAST(:p AS jsonb) WHERE id = :i"), {"p": json.dumps(updated), "i": row[0]})


def downgrade() -> None:
    conn = op.get_bind()
    for role, rem_perms in ROLE_PERMS.items():
        row = conn.execute(sa.text("SELECT id, permissions FROM roles WHERE name = :n"), {"n": role}).first()
        if row and row[1]:
            updated = [p for p in row[1] if p not in rem_perms]
            conn.execute(sa.text("UPDATE roles SET permissions = CAST(:p AS jsonb) WHERE id = :i"), {"p": json.dumps(updated), "i": row[0]})

    op.drop_table("strength_prs")
    op.drop_table("coach_checkins")
    op.drop_table("pt_packages")
    op.drop_table("member_activities")
    op.drop_table("member_crm_profiles")
    for col in ("muscle_mass_kg", "bmr_kcal", "visceral_fat", "shoulders", "arms_left", "arms_right", "forearms", "thighs_left", "thighs_right", "calves"):
        op.drop_column("progress_logs", col)
