"""Permission catalog + default role permission sets."""

RESOURCES = [
    "dashboard", "users", "roles", "branches", "plans", "memberships", "members", "classes", "bookings",
    "trainers", "programs", "leads", "payments", "coupons", "blog", "pages", "media", "testimonials",
    "faqs", "gallery", "offers", "careers", "franchise", "corporate", "settings", "seo", "notifications",
    "attendance", "reports", "audit", "workout_plans", "diet_plans", "referrals", "crm", "pt_packages",
]
ACTIONS = ["read", "create", "update", "delete", "manage"]
CATALOG = [f"{r}:{a}" for r in RESOURCES for a in ACTIONS]


def has_permission(perms: list[str] | set[str], required: str) -> bool:
    if "*" in perms or required in perms:
        return True
    res = required.split(":")[0]
    return f"{res}:manage" in perms


def _manage(*resources: str) -> list[str]:
    return [f"{r}:manage" for r in resources]


CONTENT = ["blog", "pages", "media", "testimonials", "faqs", "gallery", "offers", "seo", "programs", "trainers", "careers"]

ROLE_DEFS: dict[str, dict] = {
    "super_admin": {"label": "Super Admin", "permissions": ["*"]},
    "admin": {
        "label": "Admin",
        "permissions": _manage(*[r for r in RESOURCES if r not in ("roles", "audit")]) + ["roles:read", "audit:read"],
    },
    "branch_manager": {
        "label": "Branch Manager",
        "permissions": ["dashboard:read", "branches:read", "branches:update", "members:manage", "memberships:manage",
                        "classes:manage", "bookings:manage", "trainers:read", "programs:read", "plans:read",
                        "leads:manage", "payments:read", "payments:create", "attendance:manage", "reports:read",
                        "testimonials:read", "notifications:manage", "coupons:read", "users:read", "gallery:read", "referrals:read", "crm:manage", "pt_packages:manage"],
    },
    "sales": {
        "label": "Sales / CRM",
        "permissions": ["dashboard:read", "leads:manage", "members:read", "plans:read", "coupons:read",
                        "branches:read", "programs:read", "corporate:manage", "franchise:manage", "reports:read", "referrals:read", "crm:manage"],
    },
    "front_desk": {
        "label": "Front Desk",
        "permissions": ["dashboard:read", "members:manage", "memberships:manage", "attendance:manage",
                        "payments:read", "payments:create", "plans:read", "classes:read", "bookings:manage",
                        "leads:create", "leads:read", "branches:read", "crm:read", "crm:create", "crm:update", "pt_packages:read"],
    },
    "trainer": {
        "label": "Trainer",
        "permissions": ["dashboard:read", "classes:read", "classes:update", "bookings:read", "members:read",
                        "workout_plans:manage", "diet_plans:manage", "attendance:read", "programs:read",
                        "trainers:read", "branches:read", "crm:read", "crm:update", "pt_packages:read", "pt_packages:update"],
    },
    "content_editor": {
        "label": "Content Editor",
        "permissions": ["dashboard:read"] + _manage(*CONTENT) + ["branches:read", "plans:read"],
    },
    "accountant": {
        "label": "Accountant",
        "permissions": ["dashboard:read", "payments:manage", "reports:read", "memberships:read", "members:read",
                        "plans:read", "coupons:read", "branches:read"],
    },
    "member": {"label": "Member", "permissions": []},
}
