"use client";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Form";
import { api, errMsg, isApiError } from "@/lib/auth";
import { waLink } from "@/lib/format";

export type LeadType = "free_trial" | "contact" | "enquiry" | "franchise" | "corporate" | "callback" | "career";
export interface Opt { id: string; label: string }

/* Plain controlled-by-DOM form (no form library): keeps ~35KB of react-hook-form + zod off every page that shows a lead form. */
const PHONE_RE = /^(\+?91[\s-]?)?[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Values = Record<"name" | "phone" | "email" | "branch_id" | "program_id" | "message" | "company" | "city" | "website", string>;
type Errors = Partial<Record<"name" | "phone" | "email" | "message", string>>;
function validate(v: Values): Errors {
  const e: Errors = {};
  if (v.name.trim().length < 2) e.name = "Please enter your name";
  if (!PHONE_RE.test(v.phone.trim())) e.phone = "Enter a valid 10-digit mobile number";
  if (v.email.trim() && !EMAIL_RE.test(v.email.trim())) e.email = "Enter a valid email";
  if (v.message.length > 2000) e.message = "Message is too long (max 2000 characters)";
  return e;
}

const RESUME_MAX = 5 * 1024 * 1024;

export function LeadForm({ type, branches = [], programs = [], submitLabel = "Book my free trial", showMessage, extra, requireEmail, whatsapp, defaultBranch, defaultProgram, success, className, dense }: {
  type: LeadType; branches?: Opt[]; programs?: Opt[]; submitLabel?: string; showMessage?: boolean; extra?: "company" | "franchise"; requireEmail?: boolean
  whatsapp?: string; defaultBranch?: string; defaultProgram?: string; success?: string; className?: string; dense?: boolean
}) {
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [resumeLink, setResumeLink] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [isSubmitting, setSubmitting] = useState(false);
  const [firstName, setFirstName] = useState("");

  async function onSubmit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setErr("");
    const fd = new FormData(ev.currentTarget);
    const g = (k: keyof Values) => String(fd.get(k) ?? "");
    const v: Values = { name: g("name"), phone: g("phone"), email: g("email"), branch_id: g("branch_id"), program_id: g("program_id"), message: g("message"), company: g("company"), city: g("city"), website: g("website") };
    if (v.website) { setDone(true); return; } // honeypot
    const found = validate(v);
    if (requireEmail && !v.email.trim() && !found.email) found.email = "Email is required";
    setErrors(found);
    if (Object.keys(found).length) { (ev.currentTarget.querySelector("[aria-invalid=true]") as HTMLElement | null)?.focus(); return; }
    setFirstName(v.name.trim().split(" ")[0]);
    setSubmitting(true);
    try { await submit(v); } finally { setSubmitting(false); }
  }

  async function submit(v: Values) {
    const sp = new URLSearchParams(window.location.search);
    const source: Record<string, string> = { page: window.location.pathname, referrer: document.referrer };
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid"].forEach((k) => { const x = sp.get(k); if (x) source[k] = x; });
    let resumeUrl: string | undefined;
    if (type === "career") {
      if (file) {
        if (file.size > RESUME_MAX) { setErr("Resume is too large (max 5 MB)."); return; }
        try {
          const fd = new FormData(); fd.append("file", file);
          resumeUrl = (await api<{ url?: string }>("/public/uploads/resume", { auth: false, formData: fd }))?.url;
        } catch (e) {
          // Endpoint missing (older API) or unreachable: degrade to the link field instead of losing the application.
          if (isApiError(e) && (e.status === 404 || e.status === 405)) setErr("Resume upload is not available right now. Please paste a link to your resume below and submit again.");
          else setErr(errMsg(e, "Could not upload your resume."));
          if (isApiError(e) && (e.status === 404 || e.status === 405)) setFile(null);
          return;
        }
      } else if (resumeLink.trim()) {
        if (!/^https?:\/\//i.test(resumeLink.trim())) { setErr("Resume link must start with http:// or https://"); return; }
        resumeUrl = resumeLink.trim();
      }
    }
    try {
      await api("/public/leads", { auth: false, body: {
        type, name: v.name.trim(), phone: v.phone.trim(), email: v.email.trim() || undefined, branch_id: v.branch_id || undefined, program_id: v.program_id || undefined,
        message: v.message || undefined, source, meta: { company: v.company || undefined, city: v.city || undefined, resume_url: resumeUrl }, website: v.website || "",
      } });
      setDone(true);
    } catch (e) { setErr(errMsg(e)); }
  }

  if (done) {
    return (
      <div role="status" className={`rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center ${className ?? ""}`}>
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" aria-hidden />
        <p className="mt-3 font-display text-xl font-bold text-white">Thank you, {firstName || "friend"}!</p>
        <p className="mt-1 text-sm text-white/70">{success ?? "Our team will call you shortly to confirm."}</p>
        {whatsapp && <Button href={waLink(whatsapp, "Hi, I just submitted the form on your website.")} variant="outline" size="sm" className="mt-4">Chat on WhatsApp</Button>}
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className={`grid gap-4 ${className ?? ""}`}>
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <div className={`grid gap-4 ${dense ? "" : "sm:grid-cols-2"}`}>
        <Input label="Full name" autoComplete="name" placeholder="Your name" error={errors.name} name="name" />
        <Input label="Mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" error={errors.phone} name="phone" />
      </div>
      {(requireEmail || type !== "free_trial") && <Input label={requireEmail ? "Email" : "Email (optional)"} type="email" autoComplete="email" placeholder="you@example.com" error={errors.email} name="email" />}
      {extra === "company" && <Input label="Company" placeholder="Company name" name="company" />}
      {extra === "franchise" && <Input label="City you want to open in" placeholder="City" name="city" />}
      {(branches.length > 0 || programs.length > 0) && (
        <div className={`grid gap-4 ${dense || branches.length === 0 || programs.length === 0 ? "" : "sm:grid-cols-2"}`}>
          {branches.length > 0 && <Select label="Preferred branch" name="branch_id" defaultValue={defaultBranch ?? ""}><option value="">Any branch</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</Select>}
          {programs.length > 0 && <Select label="Interested in" name="program_id" defaultValue={defaultProgram ?? ""}><option value="">Not sure yet</option>{programs.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</Select>}
        </div>
      )}
      {type === "career" && (
        <div className="grid gap-3">
          <div>
            <label htmlFor="resume-file" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/70">Resume (PDF, DOC or DOCX, max 5 MB)</label>
            <input id="resume-file" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="field cursor-pointer py-2.5 file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-brand file:px-4 file:py-1.5 file:text-sm file:font-semibold file:text-ink" />
          </div>
          <Input label="Or link to your resume (optional)" type="url" inputMode="url" placeholder="https://" value={resumeLink} onChange={(e) => setResumeLink(e.target.value)} />
        </div>
      )}
      {showMessage && <Textarea label="Message" placeholder="Tell us a little more" error={errors.message} name="message" />}
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      <Button type="submit" size="lg" loading={isSubmitting} full>{submitLabel}</Button>
      <p className="text-center text-xs text-white/60">By submitting you agree to be contacted by FitMindFlows. No spam, ever.</p>
    </form>
  );
}
