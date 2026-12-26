"""Full gym platform: exercises, daily compliance, expenses, lockers, loyalty, payroll, automations, biometric devices, member_code/shift/payer_id/total_fee

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-26 00:30:00
"""
import json
import uuid

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

SEED_EXERCISES = [
    ("Bench Press", "chest", "Barbell", 4, "8-10", "Flat barbell bench press with controlled eccentric."),
    ("Incline 45° Press", "chest", "Dumbbell / Smith", 3, "10-12", "45-degree incline press targeting upper chest."),
    ("Pec Deck Fly", "chest", "Machine", 3, "12-15", "Squeeze at peak contraction."),
    ("Cable Decline Fly", "chest", "Cable", 3, "12-15", "Lower chest cable fly."),
    ("Lat Pulldown", "back", "Cable", 4, "10-12", "Wide/supine grip pulldown."),
    ("Seated Rowing (Supine Grip)", "back", "Cable", 3, "10-12", "Pull elbows to hips, squeeze lats."),
    ("Back Extension", "back", "Hyperextension Bench", 3, "15", "Lower back & posterior chain."),
    ("Barbell Shrugs", "back", "Barbell / Smith", 3, "12-15", "Upper traps contraction."),
    ("Smith Squats", "legs", "Smith Machine", 4, "8-10", "Controlled depth squats."),
    ("Leg Press", "legs", "Leg Press Machine", 4, "10-12", "Full range without locking knees."),
    ("Leg Extension", "legs", "Machine", 3, "12-15", "Quad isolation."),
    ("Leg Curl", "legs", "Machine", 3, "12-15", "Hamstring isolation."),
    ("Hip Adductor / Abductor", "legs", "Machine", 3, "15", "Hip stability & glute medius."),
    ("Standing Calf Raises", "legs", "Machine / Bodyweight", 4, "15-20", "Full stretch at bottom."),
    ("Shoulder Machine Press", "shoulders", "Machine", 4, "10-12", "Overhead press."),
    ("Dumbbell Lateral Raises", "shoulders", "Dumbbell", 4, "12-15", "Side delts isolation."),
    ("Rear Delt Fly + Face Pull", "shoulders", "Cable / Rope", 3, "15", "Rear delts & rotator cuff."),
    ("Barbell / EZ-Bar Curl", "arms", "Barbell", 3, "10-12", "Strict biceps curl."),
    ("Dumbbell Hammer Curl", "arms", "Dumbbell", 3, "10-12", "Brachialis & forearm."),
    ("Preacher Curl", "arms", "Preacher Bench", 3, "10-12", "Strict peak biceps."),
    ("Triceps Rope Pushdown", "arms", "Cable", 3, "12-15", "Lock elbows at sides."),
    ("Overhead Triceps Extension", "arms", "Dumbbell / Cable", 3, "12", "Long head triceps."),
    ("Plank Hold", "core", "Bodyweight", 3, "45-60s", "Brace core and glutes."),
    ("Russian Twist", "core", "Bodyweight / Plate", 3, "20", "Obliques rotation."),
    ("Cross Trainer / Incline Walk", "cardio", "Cardio Machine", 1, "15-20 min", "Steady-state fat burn."),
]

SEED_AUTOMATIONS = [
    ("7-Day Expiry Reminder", "expiry_7d", "whatsapp"),
    ("1-Day Expiry Reminder", "expiry_1d", "whatsapp"),
    ("Expired Win-Back (30d)", "expired_winback", "whatsapp"),
    ("Missed Daily Workout Alert", "missed_workout", "in_app"),
    ("Missed Daily Diet Alert", "missed_diet", "in_app"),
    ("Absent Member Alert", "absent_today", "in_app"),
]


def upgrade() -> None:
    op.add_column("users", sa.Column("member_code", sa.String(length=30), nullable=True))
    op.add_column("users", sa.Column("shift", sa.String(length=20), nullable=True))
    op.add_column("users", sa.Column("loyalty_points", sa.Integer(), server_default="0", nullable=False))
    op.add_column("users", sa.Column("payer_id", sa.UUID(), nullable=True))
    op.create_unique_constraint(op.f("uq_users_member_code"), "users", ["member_code"])
    op.create_foreign_key(op.f("fk_users_payer_id_users"), "users", "users", ["payer_id"], ["id"])

    op.add_column("subscriptions", sa.Column("total_fee", sa.Numeric(10, 2), nullable=True))

    op.create_table(
        "exercises",
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("muscle_group", sa.String(length=60), nullable=False),
        sa.Column("equipment", sa.String(length=80), nullable=True),
        sa.Column("video_url", sa.Text(), nullable=True),
        sa.Column("default_sets", sa.Integer(), server_default="3", nullable=False),
        sa.Column("default_reps", sa.String(length=40), server_default="10-12", nullable=False),
        sa.Column("instructions", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_exercises")),
        sa.UniqueConstraint("name", name=op.f("uq_exercises_name")),
    )
    op.create_index(op.f("ix_exercises_muscle_group"), "exercises", ["muscle_group"], unique=False)

    op.create_table(
        "daily_compliance_logs",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("log_date", sa.Date(), nullable=False),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("slot", sa.String(length=30), nullable=False),
        sa.Column("item_title", sa.String(length=200), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("marked_by", sa.UUID(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["marked_by"], ["users.id"], name=op.f("fk_daily_compliance_logs_marked_by_users")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_daily_compliance_logs_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_daily_compliance_logs")),
    )
    op.create_index(op.f("ix_daily_compliance_logs_kind"), "daily_compliance_logs", ["kind"], unique=False)
    op.create_index(op.f("ix_daily_compliance_logs_log_date"), "daily_compliance_logs", ["log_date"], unique=False)
    op.create_index(op.f("ix_daily_compliance_logs_status"), "daily_compliance_logs", ["status"], unique=False)
    op.create_index(op.f("ix_daily_compliance_logs_user_id"), "daily_compliance_logs", ["user_id"], unique=False)

    op.create_table(
        "expenses",
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("category", sa.String(length=60), nullable=False),
        sa.Column("amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("payment_method", sa.String(length=20), nullable=False),
        sa.Column("expense_date", sa.Date(), nullable=False),
        sa.Column("branch_id", sa.UUID(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("recorded_by", sa.UUID(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], name=op.f("fk_expenses_branch_id_branches")),
        sa.ForeignKeyConstraint(["recorded_by"], ["users.id"], name=op.f("fk_expenses_recorded_by_users")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_expenses")),
    )
    op.create_index(op.f("ix_expenses_category"), "expenses", ["category"], unique=False)
    op.create_index(op.f("ix_expenses_expense_date"), "expenses", ["expense_date"], unique=False)

    op.create_table(
        "lockers",
        sa.Column("number", sa.String(length=30), nullable=False),
        sa.Column("size", sa.String(length=30), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("branch_id", sa.UUID(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], name=op.f("fk_lockers_branch_id_branches")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lockers")),
        sa.UniqueConstraint("number", name=op.f("uq_lockers_number")),
    )
    op.create_index(op.f("ix_lockers_status"), "lockers", ["status"], unique=False)

    op.create_table(
        "locker_rentals",
        sa.Column("locker_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("starts_on", sa.Date(), nullable=False),
        sa.Column("ends_on", sa.Date(), nullable=False),
        sa.Column("fee", sa.Numeric(10, 2), nullable=False),
        sa.Column("amount_paid", sa.Numeric(10, 2), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["locker_id"], ["lockers.id"], name=op.f("fk_locker_rentals_locker_id_lockers"), ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_locker_rentals_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_locker_rentals")),
    )
    op.create_index(op.f("ix_locker_rentals_locker_id"), "locker_rentals", ["locker_id"], unique=False)
    op.create_index(op.f("ix_locker_rentals_status"), "locker_rentals", ["status"], unique=False)
    op.create_index(op.f("ix_locker_rentals_user_id"), "locker_rentals", ["user_id"], unique=False)

    op.create_table(
        "loyalty_transactions",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("points", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(length=200), nullable=False),
        sa.Column("ref_id", sa.String(length=80), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_loyalty_transactions_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_loyalty_transactions")),
    )
    op.create_index(op.f("ix_loyalty_transactions_user_id"), "loyalty_transactions", ["user_id"], unique=False)

    op.create_table(
        "staff_targets",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("month", sa.String(length=7), nullable=False),
        sa.Column("leads_target", sa.Integer(), nullable=False),
        sa.Column("sales_target", sa.Integer(), nullable=False),
        sa.Column("pt_target", sa.Integer(), nullable=False),
        sa.Column("commission_per_session", sa.Numeric(10, 2), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_staff_targets_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_staff_targets")),
    )
    op.create_index(op.f("ix_staff_targets_month"), "staff_targets", ["month"], unique=False)
    op.create_index(op.f("ix_staff_targets_user_id"), "staff_targets", ["user_id"], unique=False)

    op.create_table(
        "payroll_records",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("month", sa.String(length=7), nullable=False),
        sa.Column("base_salary", sa.Numeric(10, 2), nullable=False),
        sa.Column("commission_amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("deductions", sa.Numeric(10, 2), nullable=False),
        sa.Column("net_pay", sa.Numeric(10, 2), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_payroll_records_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_payroll_records")),
    )
    op.create_index(op.f("ix_payroll_records_month"), "payroll_records", ["month"], unique=False)
    op.create_index(op.f("ix_payroll_records_user_id"), "payroll_records", ["user_id"], unique=False)

    op.create_table(
        "automation_rules",
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("trigger", sa.String(length=50), nullable=False),
        sa.Column("channel", sa.String(length=20), nullable=False),
        sa.Column("template_id", sa.UUID(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("runs_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["template_id"], ["message_templates.id"], name=op.f("fk_automation_rules_template_id_message_templates")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_automation_rules")),
    )
    op.create_index(op.f("ix_automation_rules_trigger"), "automation_rules", ["trigger"], unique=False)

    op.create_table(
        "biometric_devices",
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("brand", sa.String(length=40), nullable=False),
        sa.Column("device_ip", sa.String(length=64), nullable=True),
        sa.Column("serial_no", sa.String(length=120), nullable=True),
        sa.Column("branch_id", sa.UUID(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("last_sync_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], name=op.f("fk_biometric_devices_branch_id_branches")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_biometric_devices")),
        sa.UniqueConstraint("serial_no", name=op.f("uq_biometric_devices_serial_no")),
    )

    conn = op.get_bind()
    for name, mg, eq, sets, reps, instr in SEED_EXERCISES:
        conn.execute(
            sa.text(
                "INSERT INTO exercises (id, name, muscle_group, equipment, default_sets, default_reps, instructions, is_active) "
                "VALUES (:id, :name, :mg, :eq, :sets, :reps, :instr, true) ON CONFLICT (name) DO NOTHING"
            ),
            {"id": str(uuid.uuid4()), "name": name, "mg": mg, "eq": eq, "sets": sets, "reps": reps, "instr": instr},
        )
    for name, trig, ch in SEED_AUTOMATIONS:
        conn.execute(
            sa.text(
                "INSERT INTO automation_rules (id, name, trigger, channel, is_active, runs_count) "
                "VALUES (:id, :name, :trig, :ch, true, 0)"
            ),
            {"id": str(uuid.uuid4()), "name": name, "trig": trig, "ch": ch},
        )
    conn.execute(
        sa.text('INSERT INTO settings (key, value, "group") VALUES (:k, CAST(:v AS jsonb), \'payment\') ON CONFLICT (key) DO NOTHING'),
        {"k": "payment_gateway_enabled", "v": json.dumps(False)},
    )


def downgrade() -> None:
    conn = op.get_bind()
    conn.execute(sa.text("DELETE FROM settings WHERE key = 'payment_gateway_enabled'"))
    op.drop_table("biometric_devices")
    op.drop_table("automation_rules")
    op.drop_table("payroll_records")
    op.drop_table("staff_targets")
    op.drop_table("loyalty_transactions")
    op.drop_table("locker_rentals")
    op.drop_table("lockers")
    op.drop_table("expenses")
    op.drop_table("daily_compliance_logs")
    op.drop_table("exercises")
    op.drop_column("subscriptions", "total_fee")
    op.drop_constraint(op.f("fk_users_payer_id_users"), "users", type_="foreignkey")
    op.drop_constraint(op.f("uq_users_member_code"), "users", type_="unique")
    op.drop_column("users", "payer_id")
    op.drop_column("users", "loyalty_points")
    op.drop_column("users", "shift")
    op.drop_column("users", "member_code")
