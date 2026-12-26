"use client";
import { useState } from "react";
import { Check, Copy, Gift, MessageCircle, Share2, Users } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { SITE_URL } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import type { ReferralMe } from "@/lib/types";
import { Loading, PageTitle, Panel, statusTone, useGet } from "./kit";

const SHARE_TEXT = "I train at FitMindFlows in Jaipur and thought you'd like it too. Sign up with my link and get a discount on your first membership:";

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-center">
      <p className="font-display text-2xl font-bold text-white">{value}</p>
      <p className="mt-0.5 text-xs uppercase tracking-wide text-white/60">{label}</p>
    </div>
  );
}

export function ReferralsView() {
  const ref = useGet<ReferralMe>("/me/referral");
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  if (ref.isLoading) return (<><PageTitle title="Referrals" sub="Invite friends, earn free membership days." /><Loading rows={3} /></>);
  // Graceful degradation: the endpoint isn't live yet (404) or errored — hide the feature instead of a broken page.
  if (ref.isError || !ref.data) return (
    <>
      <PageTitle title="Referrals" />
      <EmptyState title="Referrals aren't available yet" body="Check back soon — we're still setting up the referral program." />
    </>
  );

  const r = ref.data;
  const link = r.link || `${SITE_URL}/signup?ref=${encodeURIComponent(r.code)}`;
  const canShare = typeof navigator !== "undefined" && !!navigator.share;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true); toast("Link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch { toast("Could not copy the link", "error"); }
  }
  async function shareNative() {
    try { await navigator.share({ title: "Join me at FitMindFlows", text: SHARE_TEXT, url: link }); } catch { /* user cancelled */ }
  }
  const waHref = `https://wa.me/?text=${encodeURIComponent(`${SHARE_TEXT} ${link}`)}`;

  return (
    <>
      <PageTitle title="Referrals" sub="Invite friends, earn free membership days." />
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Your invite link" className="lg:col-span-2">
          <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 p-2 pl-4">
            <span className="min-w-0 flex-1 truncate text-sm text-white/80">{link}</span>
            <Button size="sm" variant="outline" onClick={copyLink}>{copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}{copied ? "Copied" : "Copy"}</Button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {canShare && <Button size="sm" onClick={shareNative}><Share2 className="h-4 w-4" aria-hidden />Share</Button>}
            <Button size="sm" variant="outline" href={waHref} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" aria-hidden />Share on WhatsApp</Button>
          </div>
          <p className="mt-4 text-sm text-white/60">Share your code <b className="text-white">{r.code}</b> — everyone who joins with it gets a discount on their first membership, and you earn free days once they do.</p>
        </Panel>
        <Panel title="Your rewards">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Referred" value={r.referred_count ?? 0} />
            <Stat label="Rewarded" value={r.rewarded_count ?? 0} />
            <Stat label="Free days earned" value={r.reward_days_earned ?? 0} />
            <Stat label="Days per referral" value={r.reward_days_per_referral ?? 0} />
          </div>
        </Panel>
      </div>
      <Panel title="Your referrals" className="mt-5">
        {(r.referrals ?? []).length === 0 ? (
          <EmptyState title="No referrals yet" body="Share your link above — invites you send will show up here."><Gift className="h-8 w-8 text-brand" aria-hidden /></EmptyState>
        ) : (
          <div className="overflow-x-auto"><table className="w-full min-w-[28rem] text-left text-sm">
            <thead className="text-white/60"><tr>{["Name", "Joined", "Status"].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-white/10">
              {(r.referrals ?? []).map((it, i) => (
                <tr key={i}>
                  <td className="py-3 pr-4 text-white"><span className="inline-flex items-center gap-2"><Users className="h-4 w-4 text-white/40" aria-hidden />{it.name || "Member"}</span></td>
                  <td className="py-3 pr-4 text-white/70">{it.joined_at ? fmtDate(it.joined_at) : "-"}</td>
                  <td className="py-3 pr-4">{it.status ? <Badge tone={statusTone(it.status)} className="capitalize">{it.status}</Badge> : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Panel>
    </>
  );
}
