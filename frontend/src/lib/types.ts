/* Types for API shapes. Fields are optional where the SPEC leaves them open. */
export interface Seo { title?: string; description?: string; canonical?: string; og_image?: string; noindex?: boolean; keywords?: string[] }
export interface Paginated<T> { items: T[]; total: number; page: number; page_size: number }
export interface Amenity { id?: string; name: string; icon?: string; description?: string }
export type Timings = Partial<Record<"mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun", { open: string; close: string }[]>>
export interface GalleryImg { url: string; alt?: string; caption?: string; kind?: string }
export interface Branch {
  id: string; slug: string; name: string; description?: string; address?: string; city?: string; state?: string; pincode?: string
  lat?: number | null; lng?: number | null; phone?: string; whatsapp?: string; email?: string; timings?: Timings
  amenities?: (Amenity | string)[]; gallery?: (GalleryImg | string)[]; hero_image?: string; google_place_id?: string
  rating?: number | null; review_count?: number | null; seo?: Seo; updated_at?: string
}
export interface Program {
  id: string; slug: string; title: string; tagline?: string; description_html?: string; category?: string; image?: string; icon?: string
  benefits?: (string | { title: string; description?: string })[]; duration?: string; level?: string; is_featured?: boolean; seo?: Seo
  branches?: Branch[]; updated_at?: string
}
export interface Plan {
  id: string; slug: string; name: string; description?: string; price: number; mrp?: number | null; duration_days: number
  plan_type: string; features?: string[]; is_popular?: boolean; branch_id?: string | null; sessions_included?: number | null; gst_percent?: number
}
export interface Trainer {
  id: string; slug: string; name: string; photo?: string; bio_html?: string; specialties?: string[]; certifications?: string[]
  experience_years?: number; instagram?: string; branch_ids?: string[]; rating?: number; is_featured?: boolean; seo?: Seo
}
export interface ClassSession {
  id: string; title?: string; program_id?: string; program?: { slug?: string; title?: string } | null; trainer_id?: string
  trainer?: { name?: string; slug?: string } | null; trainer_name?: string; branch_id?: string; branch?: { slug?: string; name?: string } | null
  starts_at: string; ends_at: string; capacity: number; booked_count: number; status?: string; room?: string
}
export interface Testimonial { id: string; name: string; photo?: string; role?: string; rating?: number; body: string; branch_id?: string; program_id?: string; source?: string }
export interface Faq { id: string; question: string; answer_html: string; category?: string; page?: string }
export interface GalleryItem { id?: string; url: string; kind?: string; caption?: string; alt?: string; branch_id?: string; category?: string }
export interface BlogCategory { id?: string; slug: string; name: string; description?: string }
export interface BlogPost {
  id: string; slug: string; title: string; excerpt?: string; content_html?: string; cover_image?: string; cover_alt?: string
  category?: BlogCategory | null; category_id?: string; tags?: string[]; author?: { name?: string; avatar_url?: string } | string | null
  published_at?: string; updated_at?: string; reading_minutes?: number; seo?: Seo; is_featured?: boolean
}
export interface Offer { id: string; title: string; subtitle?: string; cta_label?: string; cta_url?: string; image?: string; kind?: string; ends_at?: string }
export interface Job { id: string; slug: string; title: string; dept?: string; location?: string; type?: string; description_html?: string; created_at?: string; updated_at?: string }
export interface Block { type: string; data?: Record<string, any>; [k: string]: any }
export interface PageDoc { slug: string; title?: string; blocks?: Block[]; content_html?: string; seo?: Seo; updated_at?: string }
export interface SitemapEntry { url?: string; path?: string; loc?: string; lastmod?: string; updated_at?: string; changefreq?: string; priority?: number }
export interface Redirect { from_path: string; to_path: string; code?: number }
export interface User {
  id: string; email: string; phone?: string | null; full_name: string; avatar_url?: string | null; role?: string | { name: string }
  permissions?: string[]; branch?: Branch | null; branch_id?: string | null; dob?: string | null; gender?: string | null; address?: string | null
  emergency_contact?: string | null; is_verified?: boolean
}
export interface Subscription {
  id: string; plan?: Plan | null; plan_id?: string; plan_name?: string; branch?: Branch | null; branch_id?: string; start_date: string; end_date: string
  status: string; freeze_days_used?: number; amount_paid?: number
}
export interface Payment { id: string; amount: number; currency?: string; gateway?: string; status: string; invoice_no?: string; created_at: string; plan_name?: string }
export interface Booking { id: string; status: string; booked_at?: string; session?: ClassSession | null; session_id?: string }
export interface AttendanceRow { id: string; branch?: { name?: string } | null; checked_in_at: string; checked_out_at?: string | null; method?: string }
export interface ProgressLog { id?: string; date: string; weight_kg?: number | null; body_fat?: number | null; chest?: number | null; waist?: number | null; hips?: number | null; arms?: number | null; thighs?: number | null; notes?: string }
export interface PlanDay { day?: string; title?: string; items?: (string | { name?: string; sets?: number | string; reps?: number | string; notes?: string; meal?: string; food?: string })[] }
export interface WorkoutPlan { id: string; title: string; description?: string; days?: PlanDay[] | Record<string, any> }
export interface NotificationItem { id: string; title: string; body?: string; kind?: string; is_read?: boolean; link?: string; created_at?: string }
/** GET /public/referral/{code}: whether a signup referral code is live and what it is worth to the new member. */
export interface ReferralPublic { valid: boolean; referrer_first_name?: string | null; referee_discount_percent?: number }
export interface ReferralItem { name?: string; joined_at?: string; status?: string }
/** GET /me/referral: the signed-in member's own referral program (as the referrer). */
export interface ReferralMe {
  code: string; link?: string; referred_count?: number; rewarded_count?: number
  reward_days_earned?: number; reward_days_per_referral?: number; referrals?: ReferralItem[]
}
