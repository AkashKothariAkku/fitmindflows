/* Config-driven CRUD: one entry per admin resource. Field schema drives the generated form. */

export type Opt = string | { value: string; label: string };
export type FieldType =
  | "text" | "email" | "password" | "number" | "textarea" | "richtext" | "select" | "multiselect" | "relation" | "multirelation"
  | "image" | "gallery" | "jsonlist" | "stringlist" | "timings" | "datetime" | "date" | "time" | "toggle" | "seo" | "permissions" | "json" | "slug" | "tags" | "link" | "color";

export interface Field {
  name: string; label?: string; type: FieldType; required?: boolean; help?: string; placeholder?: string;
  options?: Opt[]; relation?: { resource: string; label: string; filter?: Record<string, string> }; altKey?: string;
  itemFields?: Field[]; slugFrom?: string; default?: unknown; section?: string; half?: boolean; onlyCreate?: boolean;
  min?: number; step?: number; altRequiredFor?: string;
}
export type ColKind = "text" | "weekday" | "badge" | "bool" | "image" | "date" | "datetime" | "money" | "count" | "time";
/** `optional`: relation-name column, only rendered when the API returns that field (degrades gracefully on older backends). */
export interface Column { key: string; label: string; kind?: ColKind; sortable?: boolean; hidden?: boolean; sortKey?: string; optional?: boolean }
export interface ResourceConfig {
  key: string; label: string; singular: string; perm: string; titleKey: string;
  columns: Column[]; fields: Field[]; filters?: { key: string; label: string; options: Opt[] }[];
  defaultSort?: string; noCreate?: boolean; noDelete?: boolean; noEdit?: boolean; hasActive?: boolean; group?: string;
  editRoute?: boolean; // full-page editor (pages, blog posts)
}

const o = (...a: string[]) => a;
const active = { key: "is_active", label: "Active", options: [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }] };
const seo: Field = { name: "seo", label: "SEO", type: "seo", section: "SEO" };
const branchRel: Field = { name: "branch_id", label: "Branch", type: "relation", relation: { resource: "branches", label: "name" }, half: true, help: "Leave empty for all branches" };
export const PROGRAM_CATEGORIES = o("strength", "cardio", "hiit", "yoga", "zumba", "mma", "pilates", "crossfit", "nutrition", "corporate", "online", "kids", "women", "mind");
export const PLAN_TYPES = o("gym", "pt", "group", "online", "corporate", "day_pass");
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((l, i) => ({ value: String(i), label: l }));
export const LEAD_STATUSES = o("new", "contacted", "trial_booked", "converted", "lost");
export const LEAD_TYPES = o("free_trial", "contact", "enquiry", "franchise", "corporate", "callback", "career");

const R: ResourceConfig[] = [
  {
    key: "users", label: "Users", singular: "User", perm: "users", titleKey: "full_name", group: "People", defaultSort: "-created_at", hasActive: true,
    columns: [
      { key: "full_name", label: "Name", sortable: true }, { key: "email", label: "Email", sortable: true }, { key: "phone", label: "Phone" },
      { key: "role_label|role_name", label: "Role", kind: "badge" }, { key: "branch_name", label: "Branch", optional: true },
      { key: "is_active", label: "Active", kind: "bool" }, { key: "last_login_at", label: "Last login", kind: "datetime", hidden: true }, { key: "created_at", label: "Created", kind: "date", sortable: true, hidden: true },
    ],
    filters: [{ key: "is_verified", label: "Verified", options: [{ value: "true", label: "Verified" }, { value: "false", label: "Unverified" }] }, active],
    fields: [
      { name: "full_name", label: "Full name", type: "text", required: true, half: true }, { name: "email", type: "email", required: true, half: true },
      { name: "phone", type: "text", half: true }, { name: "password", label: "Password", type: "password", half: true, help: "Leave blank to keep unchanged when editing" },
      { name: "role_id", label: "Role", type: "relation", relation: { resource: "roles", label: "label" }, required: true, half: true }, { ...branchRel, help: "Branch-scoped staff only see their branch" },
      { name: "plan_id", label: "Membership Plan (optional)", type: "relation", relation: { resource: "plans", label: "name" }, half: true, help: "Assign & activate a plan when creating a member" },
      { name: "payment_method", label: "Payment Method", type: "select", options: o("cash", "upi", "card", "pos"), default: "cash", half: true },
      { name: "avatar_url", label: "Avatar", type: "image" }, { name: "dob", label: "Date of birth", type: "date", half: true },
      { name: "gender", type: "select", options: o("male", "female", "other"), half: true }, { name: "address", type: "textarea" }, { name: "emergency_contact", type: "text" },
      { name: "is_active", label: "Active", type: "toggle", default: true, half: true }, { name: "is_verified", label: "Verified", type: "toggle", half: true },
    ],
  },
  {
    key: "roles", label: "Roles & permissions", singular: "Role", perm: "roles", titleKey: "label", group: "People",
    columns: [{ key: "label", label: "Label", sortable: true }, { key: "name", label: "Key" }, { key: "permissions", label: "Permissions", kind: "count" }, { key: "is_system", label: "System", kind: "bool" }],
    fields: [
      { name: "name", label: "Key (snake_case)", type: "text", required: true, half: true, help: "e.g. front_desk" }, { name: "label", type: "text", required: true, half: true },
      { name: "permissions", label: "Permission matrix", type: "permissions", default: [] },
    ],
  },
  {
    key: "branches", label: "Branches", singular: "Branch", perm: "branches", titleKey: "name", group: "Gym", hasActive: true, defaultSort: "sort",
    columns: [{ key: "name", label: "Name", sortable: true }, { key: "city", label: "City" }, { key: "phone", label: "Phone" }, { key: "rating", label: "Rating" }, { key: "is_active", label: "Active", kind: "bool" }, { key: "sort", label: "Sort", sortable: true, hidden: true }],
    filters: [active],
    fields: [
      { name: "name", type: "text", required: true, half: true }, { name: "slug", type: "slug", slugFrom: "name", required: true, half: true },
      { name: "description", type: "richtext" }, { name: "hero_image", label: "Hero image", type: "image" },
      { name: "address", type: "textarea", section: "Location" }, { name: "city", type: "text", half: true }, { name: "state", type: "text", half: true }, { name: "pincode", type: "text", half: true },
      { name: "lat", label: "Latitude", type: "number", step: 0.000001, half: true }, { name: "lng", label: "Longitude", type: "number", step: 0.000001, half: true }, { name: "google_place_id", label: "Google Place ID", type: "text", half: true },
      { name: "phone", type: "text", half: true, section: "Contact" }, { name: "whatsapp", type: "text", half: true }, { name: "email", type: "email", half: true },
      { name: "timings", label: "Opening hours", type: "timings", section: "Hours & amenities" },
      { name: "amenity_ids", label: "Amenities", type: "multirelation", altKey: "amenities", relation: { resource: "amenities", label: "name" } },
      { name: "gallery", type: "gallery", section: "Media" },
      { name: "rating", type: "number", step: 0.1, half: true }, { name: "review_count", type: "number", half: true }, { name: "sort", type: "number", half: true }, { name: "is_active", label: "Active", type: "toggle", default: true, half: true },
      seo,
    ],
  },
  {
    key: "amenities", label: "Amenities", singular: "Amenity", perm: "branches", titleKey: "name", group: "Gym",
    columns: [{ key: "name", label: "Name", sortable: true }, { key: "icon", label: "Icon" }, { key: "description", label: "Description" }],
    fields: [{ name: "name", type: "text", required: true, half: true }, { name: "icon", type: "text", half: true, help: "lucide icon name, e.g. dumbbell" }, { name: "description", type: "textarea" }],
  },
  {
    key: "programs", label: "Programs", singular: "Program", perm: "programs", titleKey: "title", group: "Gym", hasActive: true, defaultSort: "sort",
    columns: [{ key: "image", label: "", kind: "image" }, { key: "title", label: "Title", sortable: true }, { key: "category", label: "Category", kind: "badge" }, { key: "level", label: "Level" }, { key: "is_featured", label: "Featured", kind: "bool" }, { key: "is_active", label: "Active", kind: "bool" }],
    filters: [{ key: "category", label: "Category", options: PROGRAM_CATEGORIES }, active],
    fields: [
      { name: "title", type: "text", required: true, half: true }, { name: "slug", type: "slug", slugFrom: "title", required: true, half: true },
      { name: "tagline", type: "text" }, { name: "category", type: "select", options: PROGRAM_CATEGORIES, required: true, half: true }, { name: "level", type: "text", half: true, placeholder: "Beginner / All levels" },
      { name: "duration", type: "text", half: true, placeholder: "60 min" }, { name: "icon", type: "text", half: true },
      { name: "image", type: "image" }, { name: "description_html", label: "Description", type: "richtext" },
      { name: "benefits", type: "jsonlist", itemFields: [{ name: "title", type: "text", required: true }, { name: "description", type: "text" }, { name: "icon", type: "text" }] },
      { name: "branch_ids", label: "Available at branches", type: "multirelation", altKey: "branches", relation: { resource: "branches", label: "name" } },
      { name: "sort", type: "number", half: true }, { name: "is_featured", label: "Featured", type: "toggle", half: true }, { name: "is_active", label: "Active", type: "toggle", default: true, half: true }, seo,
    ],
  },
  {
    key: "plans", label: "Plans", singular: "Plan", perm: "plans", titleKey: "name", group: "Gym", hasActive: true, defaultSort: "sort",
    columns: [{ key: "name", label: "Name", sortable: true }, { key: "plan_type", label: "Type", kind: "badge" }, { key: "branch_name", label: "Branch", optional: true }, { key: "price", label: "Price", kind: "money", sortable: true }, { key: "mrp", label: "MRP", kind: "money", hidden: true }, { key: "duration_days", label: "Days", sortable: true }, { key: "is_popular", label: "Popular", kind: "bool" }, { key: "is_active", label: "Active", kind: "bool" }],
    filters: [{ key: "plan_type", label: "Type", options: PLAN_TYPES }, active],
    fields: [
      { name: "name", type: "text", required: true, half: true }, { name: "slug", type: "slug", slugFrom: "name", required: true, half: true },
      { name: "description", type: "textarea" }, { name: "plan_type", type: "select", options: PLAN_TYPES, required: true, half: true }, { ...branchRel },
      { name: "price", label: "Price (₹)", type: "number", required: true, half: true, min: 0 }, { name: "mrp", label: "MRP (₹)", type: "number", half: true, min: 0 },
      { name: "duration_days", label: "Duration (days)", type: "number", required: true, half: true, min: 1 }, { name: "sessions_included", label: "Sessions included", type: "number", half: true, help: "Empty = unlimited" },
      { name: "gst_percent", label: "GST %", type: "number", half: true, default: 18 }, { name: "sort", type: "number", half: true },
      { name: "features", type: "stringlist", help: "Bullet points shown on the pricing card" },
      { name: "is_popular", label: "Popular", type: "toggle", half: true }, { name: "is_active", label: "Active", type: "toggle", default: true, half: true },
    ],
  },
  {
    key: "coupons", label: "Coupons", singular: "Coupon", perm: "coupons", titleKey: "code", group: "Sales", hasActive: true, defaultSort: "-created_at",
    columns: [{ key: "code", label: "Code", sortable: true }, { key: "type", label: "Type", kind: "badge" }, { key: "value", label: "Value" }, { key: "used_count", label: "Used" }, { key: "usage_limit", label: "Limit" }, { key: "valid_to", label: "Expires", kind: "date" }, { key: "is_active", label: "Active", kind: "bool" }],
    filters: [active],
    fields: [
      { name: "code", type: "text", required: true, half: true, help: "Uppercase, no spaces" }, { name: "type", type: "select", options: o("percent", "flat"), required: true, half: true, default: "percent" },
      { name: "value", type: "number", required: true, half: true }, { name: "max_discount", label: "Max discount (₹)", type: "number", half: true }, { name: "min_amount", label: "Min order (₹)", type: "number", half: true }, { name: "usage_limit", type: "number", half: true },
      { name: "valid_from", type: "datetime", half: true }, { name: "valid_to", type: "datetime", half: true },
      { name: "plan_ids", label: "Applicable plans", type: "multirelation", relation: { resource: "plans", label: "name" }, help: "Empty = all plans" }, { name: "is_active", label: "Active", type: "toggle", default: true },
    ],
  },
  {
    key: "trainers", label: "Trainers", singular: "Trainer", perm: "trainers", titleKey: "name", group: "Gym", hasActive: true, defaultSort: "sort",
    columns: [{ key: "photo", label: "", kind: "image" }, { key: "name", label: "Name", sortable: true }, { key: "specialties", label: "Specialties", kind: "count" }, { key: "experience_years", label: "Exp (yrs)", sortable: true }, { key: "rating", label: "Rating" }, { key: "is_featured", label: "Featured", kind: "bool" }, { key: "is_active", label: "Active", kind: "bool" }],
    filters: [active],
    fields: [
      { name: "name", type: "text", required: true, half: true }, { name: "slug", type: "slug", slugFrom: "name", required: true, half: true },
      { name: "user_id", label: "Linked user account", type: "relation", relation: { resource: "users", label: "full_name", filter: { role: "trainer" } }, help: "Lets the trainer log in and see own classes/clients" },
      { name: "photo", type: "image" }, { name: "bio_html", label: "Bio", type: "richtext" },
      { name: "specialties", type: "tags" }, { name: "certifications", type: "stringlist" },
      { name: "experience_years", label: "Experience (years)", type: "number", half: true }, { name: "rating", type: "number", step: 0.1, half: true }, { name: "instagram", type: "text", half: true }, { name: "sort", type: "number", half: true },
      { name: "branch_ids", label: "Branches", type: "multirelation", altKey: "branches", relation: { resource: "branches", label: "name" } },
      { name: "is_featured", label: "Featured", type: "toggle", half: true }, { name: "is_active", label: "Active", type: "toggle", default: true, half: true },
    ],
  },
  {
    key: "class-templates", label: "Class templates", singular: "Class template", perm: "classes", titleKey: "title", group: "Classes", hasActive: true,
    columns: [{ key: "title", label: "Title", sortable: true }, { key: "program_title|program_name", label: "Program", optional: true }, { key: "branch_name", label: "Branch", optional: true }, { key: "trainer_name", label: "Trainer", optional: true }, { key: "weekday", label: "Day", kind: "weekday" }, { key: "start_time", label: "Start", kind: "time" }, { key: "end_time", label: "End", kind: "time" }, { key: "capacity", label: "Cap." }, { key: "room", label: "Room" }, { key: "is_active", label: "Active", kind: "bool" }],
    filters: [active],
    fields: [
      { name: "title", type: "text", required: true }, { name: "program_id", label: "Program", type: "relation", relation: { resource: "programs", label: "title" }, half: true }, { name: "branch_id", label: "Branch", type: "relation", relation: { resource: "branches", label: "name" }, required: true, half: true },
      { name: "trainer_id", label: "Trainer", type: "relation", relation: { resource: "trainers", label: "name" }, half: true }, { name: "weekday", type: "select", options: WEEKDAYS, required: true, half: true },
      { name: "start_time", type: "time", required: true, half: true }, { name: "end_time", type: "time", required: true, half: true }, { name: "capacity", type: "number", required: true, half: true, default: 20 }, { name: "room", type: "text", half: true },
      { name: "is_active", label: "Active", type: "toggle", default: true },
    ],
  },
  {
    key: "class-sessions", label: "Class sessions", singular: "Session", perm: "classes", titleKey: "id", group: "Classes", defaultSort: "starts_at",
    columns: [{ key: "title", label: "Class" }, { key: "program_title|program_name", label: "Program", optional: true, hidden: true }, { key: "branch_name", label: "Branch", optional: true }, { key: "trainer_name", label: "Trainer", optional: true }, { key: "room", label: "Room", hidden: true }, { key: "starts_at", label: "Starts", kind: "datetime", sortable: true }, { key: "ends_at", label: "Ends", kind: "datetime", hidden: true }, { key: "booked_count", label: "Booked" }, { key: "capacity", label: "Cap." }, { key: "status", label: "Status", kind: "badge" }],
    filters: [{ key: "status", label: "Status", options: o("scheduled", "cancelled", "done") }],
    fields: [
      { name: "template_id", label: "Template", type: "relation", relation: { resource: "class-templates", label: "title" }, half: true }, { name: "branch_id", label: "Branch", type: "relation", relation: { resource: "branches", label: "name" }, required: true, half: true },
      { name: "trainer_id", label: "Trainer", type: "relation", relation: { resource: "trainers", label: "name" }, half: true }, { name: "capacity", type: "number", half: true },
      { name: "starts_at", type: "datetime", required: true, half: true }, { name: "ends_at", type: "datetime", required: true, half: true }, { name: "status", type: "select", options: o("scheduled", "cancelled", "done"), default: "scheduled" },
    ],
  },
  {
    key: "testimonials", label: "Testimonials", singular: "Testimonial", perm: "testimonials", titleKey: "name", group: "Content", hasActive: true,
    columns: [{ key: "photo", label: "", kind: "image" }, { key: "name", label: "Name", sortable: true }, { key: "rating", label: "Rating" }, { key: "branch_name", label: "Branch", optional: true }, { key: "program_title|program_name", label: "Program", optional: true }, { key: "source", label: "Source", kind: "badge" }, { key: "is_featured", label: "Featured", kind: "bool" }, { key: "is_active", label: "Active", kind: "bool" }],
    filters: [active],
    fields: [
      { name: "name", type: "text", required: true, half: true }, { name: "role", type: "text", half: true, placeholder: "Member since 2023" }, { name: "photo", type: "image" }, { name: "rating", type: "number", min: 1, half: true, default: 5 }, { name: "source", type: "select", options: o("google", "manual"), half: true, default: "manual" },
      { name: "body", label: "Review", type: "textarea", required: true }, { ...branchRel }, { name: "program_id", label: "Program", type: "relation", relation: { resource: "programs", label: "title" }, half: true },
      { name: "is_featured", label: "Featured", type: "toggle", half: true }, { name: "is_active", label: "Active", type: "toggle", default: true, half: true },
    ],
  },
  {
    key: "faqs", label: "FAQs", singular: "FAQ", perm: "faqs", titleKey: "question", group: "Content", hasActive: true, defaultSort: "sort",
    columns: [{ key: "question", label: "Question", sortable: true }, { key: "category", label: "Category" }, { key: "page", label: "Page", kind: "badge" }, { key: "sort", label: "Sort", sortable: true }, { key: "is_active", label: "Active", kind: "bool" }],
    filters: [{ key: "page", label: "Page", options: o("home", "pricing", "franchise", "corporate", "general") }, active],
    fields: [
      { name: "question", type: "text", required: true }, { name: "answer_html", label: "Answer", type: "richtext", required: true },
      { name: "category", type: "text", half: true }, { name: "page", type: "select", options: o("home", "pricing", "franchise", "corporate", "general"), half: true }, { name: "sort", type: "number", half: true }, { name: "is_active", label: "Active", type: "toggle", default: true, half: true },
    ],
  },
  {
    key: "gallery", label: "Gallery", singular: "Gallery item", perm: "gallery", titleKey: "caption", group: "Content", defaultSort: "sort",
    columns: [{ key: "url", label: "", kind: "image" }, { key: "caption", label: "Caption" }, { key: "branch_name", label: "Branch", optional: true }, { key: "kind", label: "Kind", kind: "badge" }, { key: "category", label: "Category" }, { key: "sort", label: "Sort", sortable: true }],
    filters: [{ key: "kind", label: "Kind", options: o("image", "video") }],
    fields: [
      { name: "url", label: "Image / video URL", type: "image", required: true }, { name: "kind", type: "select", options: o("image", "video"), half: true, default: "image" }, { name: "caption", type: "text", half: true },
      { name: "alt", label: "Alt text", type: "text", required: true, help: "Required for accessibility & SEO" }, { ...branchRel }, { name: "category", type: "text", half: true }, { name: "sort", type: "number", half: true },
    ],
  },
  {
    key: "blog-posts", label: "Blog posts", singular: "Post", perm: "blog", titleKey: "title", group: "Content", editRoute: true, defaultSort: "-created_at",
    columns: [{ key: "cover_image", label: "", kind: "image" }, { key: "title", label: "Title", sortable: true }, { key: "slug", label: "Slug" }, { key: "category_name", label: "Category", optional: true }, { key: "status", label: "Status", kind: "badge", sortable: true }, { key: "published_at", label: "Published", kind: "date", sortable: true }, { key: "is_featured", label: "Featured", kind: "bool", hidden: true }],
    filters: [{ key: "status", label: "Status", options: o("draft", "scheduled", "published") }],
    fields: [], // bespoke editor
  },
  {
    key: "blog-categories", label: "Blog categories", singular: "Category", perm: "blog", titleKey: "name", group: "Content",
    columns: [{ key: "name", label: "Name", sortable: true }, { key: "slug", label: "Slug" }, { key: "description", label: "Description" }],
    fields: [{ name: "name", type: "text", required: true, half: true }, { name: "slug", type: "slug", slugFrom: "name", required: true, half: true }, { name: "description", type: "textarea" }],
  },
  {
    key: "pages", label: "Pages (CMS)", singular: "Page", perm: "pages", titleKey: "title", group: "Content", editRoute: true,
    columns: [{ key: "title", label: "Title", sortable: true }, { key: "slug", label: "Slug", sortable: true }, { key: "status", label: "Status", kind: "badge" }, { key: "blocks", label: "Blocks", kind: "count" }, { key: "updated_at", label: "Updated", kind: "datetime", sortable: true }],
    filters: [{ key: "status", label: "Status", options: o("draft", "published") }],
    fields: [],
  },
  {
    key: "offers", label: "Offers & banners", singular: "Offer", perm: "offers", titleKey: "title", group: "Sales", hasActive: true,
    columns: [{ key: "image", label: "", kind: "image" }, { key: "title", label: "Title", sortable: true }, { key: "kind", label: "Kind", kind: "badge" }, { key: "starts_at", label: "Starts", kind: "date" }, { key: "ends_at", label: "Ends", kind: "date" }, { key: "is_active", label: "Active", kind: "bool" }],
    filters: [{ key: "kind", label: "Kind", options: o("top_bar", "popup", "hero") }, active],
    fields: [
      { name: "title", type: "text", required: true }, { name: "subtitle", type: "text" }, { name: "kind", type: "select", options: o("top_bar", "popup", "hero"), required: true, half: true, default: "top_bar" }, { name: "image", type: "image" },
      { name: "cta_label", label: "CTA label", type: "text", half: true }, { name: "cta_url", label: "CTA URL", type: "text", half: true }, { name: "starts_at", type: "datetime", half: true }, { name: "ends_at", type: "datetime", half: true }, { name: "is_active", label: "Active", type: "toggle", default: true },
    ],
  },
  {
    key: "jobs", label: "Job postings", singular: "Job", perm: "careers", titleKey: "title", group: "Content", hasActive: true,
    columns: [{ key: "title", label: "Title", sortable: true }, { key: "dept", label: "Dept" }, { key: "location", label: "Location" }, { key: "type", label: "Type", kind: "badge" }, { key: "is_active", label: "Active", kind: "bool" }],
    filters: [active],
    fields: [
      { name: "title", type: "text", required: true, half: true }, { name: "slug", type: "slug", slugFrom: "title", required: true, half: true }, { name: "dept", label: "Department", type: "text", half: true }, { name: "location", type: "text", half: true },
      { name: "type", type: "select", options: o("full_time", "part_time", "contract", "internship"), half: true }, { name: "is_active", label: "Active", type: "toggle", default: true, half: true }, { name: "description_html", label: "Description", type: "richtext" },
    ],
  },
  {
    key: "redirects", label: "Redirects", singular: "Redirect", perm: "seo", titleKey: "from_path", group: "SEO",
    columns: [{ key: "from_path", label: "From", sortable: true }, { key: "to_path", label: "To" }, { key: "code", label: "Code", kind: "badge" }, { key: "created_at", label: "Created", kind: "date", hidden: true }],
    fields: [{ name: "from_path", label: "From path", type: "text", required: true, placeholder: "/old-url" }, { name: "to_path", label: "To path", type: "text", required: true, placeholder: "/new-url" }, { name: "code", type: "select", options: ["301", "302"], default: "301" }],
  },
  {
    key: "workout-plans", label: "Workout plans", singular: "Workout plan", perm: "workout_plans", titleKey: "title", group: "Training",
    columns: [{ key: "title", label: "Title", sortable: true }, { key: "assigned_to_name", label: "Assigned to", optional: true }, { key: "is_template", label: "Template", kind: "bool" }, { key: "created_at", label: "Created", kind: "date", sortable: true }],
    filters: [{ key: "is_template", label: "Template", options: [{ value: "true", label: "Templates" }, { value: "false", label: "Assigned" }] }],
    fields: [
      { name: "title", type: "text", required: true }, { name: "description", type: "textarea" }, { name: "is_template", label: "Reusable template", type: "toggle", half: true },
      { name: "assigned_to", label: "Assign to member", type: "relation", relation: { resource: "users", label: "full_name", filter: { role: "member" } }, half: true },
      { name: "days", label: "Days (JSON)", type: "json", help: 'e.g. [{"day":"Day 1","exercises":[{"name":"Squat","sets":4,"reps":"8-10"}]}]', default: [] },
    ],
  },
  {
    key: "diet-plans", label: "Diet plans", singular: "Diet plan", perm: "diet_plans", titleKey: "title", group: "Training",
    columns: [{ key: "title", label: "Title", sortable: true }, { key: "assigned_to_name", label: "Assigned to", optional: true }, { key: "is_template", label: "Template", kind: "bool" }, { key: "created_at", label: "Created", kind: "date", sortable: true }],
    filters: [{ key: "is_template", label: "Template", options: [{ value: "true", label: "Templates" }, { value: "false", label: "Assigned" }] }],
    fields: [
      { name: "title", type: "text", required: true }, { name: "description", type: "textarea" }, { name: "is_template", label: "Reusable template", type: "toggle", half: true },
      { name: "assigned_to", label: "Assign to member", type: "relation", relation: { resource: "users", label: "full_name", filter: { role: "member" } }, half: true },
      { name: "days", label: "Days (JSON)", type: "json", help: 'e.g. [{"day":"Day 1","meals":[{"name":"Breakfast","items":"Oats, eggs","kcal":400}]}]', default: [] },
    ],
  },
  {
    key: "notifications", label: "Notifications", singular: "Notification", perm: "notifications", titleKey: "title", group: "Engage", defaultSort: "-created_at",
    columns: [{ key: "title", label: "Title", sortable: true }, { key: "kind", label: "Kind", kind: "badge" }, { key: "user_name", label: "To user", optional: true }, { key: "user_id", label: "To user id", hidden: true }, { key: "created_at", label: "Sent", kind: "datetime", sortable: true }],
    fields: [
      { name: "title", type: "text", required: true }, { name: "body", type: "textarea", required: true }, { name: "kind", type: "select", options: o("info", "offer", "reminder", "system"), half: true, default: "info" },
      { name: "user_id", label: "Recipient", type: "relation", relation: { resource: "users", label: "full_name" }, half: true, help: "Empty = broadcast to everyone" }, { name: "link", type: "text" },
    ],
  },
];

export const RESOURCES: Record<string, ResourceConfig> = Object.fromEntries(R.map((r) => [r.key, r]));
export const RESOURCE_LIST = R;

/* ---- CMS page builder block schemas (keys match the seeded `pages.blocks[].data` shape) ---- */
const heading: Field = { name: "heading", type: "text" };
const sub: Field = { name: "subheading", type: "text" };
const limit: Field = { name: "limit", type: "number", half: true, default: 6 };
export const BLOCK_TYPES: Record<string, { label: string; fields: Field[] }> = {
  hero: { label: "Hero", fields: [{ name: "eyebrow", type: "text", half: true }, { ...heading, required: true, half: true }, { ...sub }, { name: "primary_cta", label: "Primary button", type: "link" }, { name: "secondary_cta", label: "Secondary button", type: "link" }, { name: "image", type: "image" }, { name: "image_alt", label: "Image alt text", type: "text", help: "Describe the image for accessibility & SEO" }, { name: "video_url", label: "Video URL", type: "text" }, { name: "show_trial_form", label: "Show free-trial form", type: "toggle" }] },
  marquee: { label: "Marquee strip", fields: [{ name: "items", label: "Words", type: "stringlist", help: "Empty = program names" }] },
  stats: { label: "Stats", fields: [heading, { name: "items", type: "jsonlist", itemFields: [{ name: "value", type: "number", half: true }, { name: "label", type: "text", half: true }, { name: "suffix", type: "text", half: true }] }] },
  feature_grid: { label: "Feature grid", fields: [heading, sub, { name: "items", type: "jsonlist", itemFields: [{ name: "icon", type: "text", half: true, help: "lucide icon name" }, { name: "title", type: "text", half: true }, { name: "text", label: "Description", type: "textarea" }] }] },
  programs: { label: "Programs", fields: [heading, sub, limit, { name: "category", type: "select", options: PROGRAM_CATEGORIES, half: true }, { name: "featured_only", label: "Featured programs only", type: "toggle" }] },
  branches: { label: "Branches", fields: [heading, sub, limit] },
  plans: { label: "Plans", fields: [heading, sub, limit, { name: "plan_types", label: "Plan types", type: "multiselect", options: PLAN_TYPES }] },
  trainers: { label: "Trainers", fields: [heading, sub, limit] },
  classes: { label: "Class schedule teaser", fields: [heading] },
  transformations: { label: "Transformations", fields: [heading] },
  testimonials: { label: "Testimonials", fields: [heading, sub, limit, { name: "show_google_rating", label: "Show Google rating", type: "toggle" }] },
  blog: { label: "Blog teaser", fields: [heading] },
  faq: { label: "FAQ", fields: [heading, { name: "page", type: "select", options: ["home", "pricing", "franchise", "corporate", "general"], half: true }, limit] },
  cta: { label: "Call to action", fields: [heading, { name: "text", type: "textarea" }, { name: "cta", label: "Button", type: "link" }, { name: "image", type: "image" }] },
  gallery: { label: "Gallery", fields: [heading, limit] },
  richtext: { label: "Rich text", fields: [heading, { name: "html", label: "Content", type: "richtext" }] },
  video: { label: "Video", fields: [heading, { name: "url", label: "Video URL", type: "text" }, { name: "poster", type: "image" }] },
  app_download: { label: "App download", fields: [heading, { name: "text", type: "textarea" }, { name: "ios_url", label: "App Store URL", type: "text", half: true }, { name: "android_url", label: "Play Store URL", type: "text", half: true }, { name: "image", type: "image" }] },
};

/* ---- Settings groups (key/value store). A field name "contact/phone" edits path `phone` inside the JSON value of setting `contact`. ---- */
export const SETTINGS_GROUPS: { id: string; label: string; fields: Field[] }[] = [
  { id: "branding", label: "Branding", fields: [{ name: "site_name", label: "Site name", type: "text", half: true }, { name: "tagline", label: "Tagline", type: "text", half: true }, { name: "site_description", label: "Site description", type: "textarea" }, { name: "top_bar_text", label: "Top-bar text", type: "text" }, { name: "logo/light", label: "Logo (for light backgrounds)", type: "image", half: true }, { name: "logo/dark", label: "Logo (for dark backgrounds)", type: "image", half: true }, { name: "brand/accent", label: "Accent colour", type: "color", half: true }, { name: "brand/ink", label: "Ink colour", type: "color", half: true }, { name: "brand/surface", label: "Surface colour", type: "color", half: true }, { name: "gst_no", label: "GST number", type: "text", half: true }, { name: "invoice_footer", label: "Invoice footer", type: "textarea" }] },
  { id: "contact", label: "Contact", fields: [{ name: "contact/phone", label: "Phone", type: "text", half: true }, { name: "contact/whatsapp", label: "WhatsApp number (contact)", type: "text", half: true }, { name: "whatsapp_number", label: "WhatsApp number (floating button)", type: "text", half: true }, { name: "contact/email", label: "Email", type: "email", half: true }, { name: "contact/city", label: "City", type: "text", half: true }, { name: "contact/address", label: "Address", type: "textarea" }, { name: "opening_hours", label: "Opening hours", type: "timings" }] },
  { id: "socials", label: "Socials", fields: [{ name: "socials/instagram", label: "Instagram URL", type: "text", half: true }, { name: "socials/facebook", label: "Facebook URL", type: "text", half: true }, { name: "socials/youtube", label: "YouTube URL", type: "text", half: true }, { name: "socials/linkedin", label: "LinkedIn URL", type: "text", half: true }, { name: "socials/twitter", label: "X / Twitter URL", type: "text", half: true }] },
  { id: "analytics", label: "Analytics", fields: [{ name: "analytics/ga_id", label: "GA4 measurement ID", type: "text", half: true, placeholder: "G-XXXXXXX" }, { name: "analytics/gtm_id", label: "GTM container ID", type: "text", half: true }, { name: "analytics/meta_pixel_id", label: "Meta Pixel ID", type: "text", half: true }] },
  { id: "seo", label: "SEO defaults", fields: [{ name: "seo.defaults", label: "Default SEO", type: "seo" }, { name: "home.sections_order", label: "Home sections order", type: "stringlist", help: "Block types in display order" }, { name: "google_rating/rating", label: "Google rating", type: "number", step: 0.1, half: true }, { name: "google_rating/review_count", label: "Google review count", type: "number", half: true }, { name: "google_rating/url", label: "Google reviews URL", type: "text" }] },
  { id: "referrals", label: "Referrals", fields: [{ name: "referral_reward_days", label: "Reward days for the referrer", type: "number", half: true, default: 7, min: 0, step: 1, help: "Bonus membership days credited to the referrer when a referral is rewarded. Default 7." }, { name: "referral_welcome_discount_percent", label: "Welcome discount for the referred member (%)", type: "number", half: true, default: 10, min: 0, step: 1, help: "Percent discount offered to a new member who signs up with a referral code. Default 10." }] },
  { id: "integrations", label: "Integrations", fields: [{ name: "integrations/razorpay", label: "Razorpay payments", type: "toggle" }, { name: "integrations/google_login", label: "Google sign-in", type: "toggle" }, { name: "integrations/whatsapp_widget", label: "WhatsApp floating widget", type: "toggle" }] },
];
