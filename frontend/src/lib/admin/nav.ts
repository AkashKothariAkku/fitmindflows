export interface NavItem { href: string; label: string; icon: string; perm: string | string[]; keywords?: string; onlyRoles?: string[] }
export interface NavGroup { label: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  { label: "Overview", items: [
    { href: "/admin", label: "Dashboard", icon: "LayoutDashboard", perm: "dashboard:read" },
    { href: "/admin/easy", label: "Easy Mode", icon: "Smartphone", perm: "dashboard:read", keywords: "mobile reception trainer quick" },
    { href: "/admin/my-classes", label: "My classes & clients", icon: "CalendarCheck", perm: "classes:read", onlyRoles: ["trainer"], keywords: "my day trainer schedule clients" },
  ] },
  { label: "Front desk", items: [
    { href: "/admin/crm", label: "Customer CRM", icon: "HeartHandshake", perm: "crm:read", keywords: "retention churn renewal pt checkins" },
    { href: "/admin/operations", label: "Gym Operations", icon: "Dumbbell", perm: "crm:read", keywords: "compliance exercises expenses lockers payroll automations" },
    { href: "/admin/checkin", label: "Check-in", icon: "ScanLine", perm: ["attendance:create", "attendance:read"], keywords: "qr attendance scan" },
    { href: "/admin/members", label: "Members", icon: "UsersRound", perm: "members:read" },
    { href: "/admin/bookings", label: "Bookings", icon: "CalendarCheck", perm: "bookings:read" },
    { href: "/admin/payments", label: "Payments", icon: "CreditCard", perm: "payments:read", keywords: "refund invoice" },
  ] },
  { label: "Sales", items: [
    { href: "/admin/leads", label: "Leads CRM", icon: "Target", perm: "leads:read", keywords: "kanban enquiry" },
    { href: "/admin/coupons", label: "Coupons", icon: "Ticket", perm: "coupons:read" },
    { href: "/admin/offers", label: "Offers & banners", icon: "Megaphone", perm: "offers:read" },
    { href: "/admin/plans", label: "Plans", icon: "BadgeIndianRupee", perm: "plans:read", keywords: "pricing membership" },
    { href: "/admin/referrals", label: "Referrals", icon: "Gift", perm: "referrals:read", keywords: "refer friend reward invite" },
  ] },
  { label: "Classes", items: [
    { href: "/admin/schedule", label: "Class scheduler", icon: "CalendarDays", perm: "classes:read", keywords: "weekly calendar generate" },
    { href: "/admin/class-templates", label: "Class templates", icon: "LayoutTemplate", perm: "classes:read" },
    { href: "/admin/class-sessions", label: "Class sessions", icon: "Clock", perm: "classes:read" },
    { href: "/admin/workout-plans", label: "Workout plans", icon: "Dumbbell", perm: "workout_plans:read" },
    { href: "/admin/diet-plans", label: "Diet plans", icon: "Apple", perm: "diet_plans:read" },
  ] },
  { label: "Gym", items: [
    { href: "/admin/branches", label: "Branches", icon: "MapPin", perm: "branches:read" },
    { href: "/admin/amenities", label: "Amenities", icon: "Sparkles", perm: "branches:read" },
    { href: "/admin/programs", label: "Programs", icon: "Flame", perm: "programs:read" },
    { href: "/admin/trainers", label: "Trainers", icon: "UserCheck", perm: "trainers:read" },
  ] },
  { label: "Content", items: [
    { href: "/admin/site-builder", label: "Site & menu builder", icon: "PanelTop", perm: "settings:read", keywords: "header footer navigation menu" },
    { href: "/admin/pages", label: "Pages (builder)", icon: "PanelsTopLeft", perm: "pages:read", keywords: "cms blocks home about" },
    { href: "/admin/blog-posts", label: "Blog posts", icon: "PenLine", perm: "blog:read" },
    { href: "/admin/blog-categories", label: "Blog categories", icon: "Tags", perm: "blog:read" },
    { href: "/admin/testimonials", label: "Testimonials", icon: "Quote", perm: "testimonials:read" },
    { href: "/admin/faqs", label: "FAQs", icon: "CircleHelp", perm: "faqs:read" },
    { href: "/admin/gallery", label: "Gallery", icon: "Images", perm: "gallery:read" },
    { href: "/admin/media", label: "Media library", icon: "FolderOpen", perm: "media:read" },
    { href: "/admin/jobs", label: "Job postings", icon: "Briefcase", perm: "careers:read" },
    { href: "/admin/redirects", label: "Redirects", icon: "Milestone", perm: "seo:read" },
  ] },
  { label: "Insights", items: [
    { href: "/admin/reports", label: "Reports", icon: "ChartColumn", perm: "reports:read" },
    { href: "/admin/notifications", label: "Notifications", icon: "Bell", perm: "notifications:read" },
  ] },
  { label: "System", items: [
    { href: "/admin/users", label: "Users", icon: "Users", perm: "users:read" },
    { href: "/admin/roles", label: "Roles & permissions", icon: "ShieldCheck", perm: "roles:read" },
    { href: "/admin/settings", label: "Settings", icon: "Settings", perm: "settings:read" },
    { href: "/admin/audit-logs", label: "Audit log", icon: "ScrollText", perm: "audit:read" },
  ] },
];
export const ALL_NAV: NavItem[] = NAV.flatMap((g) => g.items);
