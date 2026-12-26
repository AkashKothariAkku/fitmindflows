import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };
/** Branded 1200x630 Open Graph card rendered with next/og. */
export function ogCard({ eyebrow, title, sub }: { eyebrow?: string; title: string; sub?: string }) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "linear-gradient(135deg,#0b0b0c 40%,#3a2500)", color: "#fff", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 30, fontWeight: 700, letterSpacing: 4, color: "#f99c00" }}>
          <div style={{ width: 14, height: 14, borderRadius: 14, background: "#f99c00" }} />FITMINDFLOWS
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {eyebrow && <div style={{ fontSize: 28, color: "#f99c00", textTransform: "uppercase", letterSpacing: 4 }}>{eyebrow}</div>}
          <div style={{ fontSize: title.length > 40 ? 64 : 84, fontWeight: 800, lineHeight: 1.05, textTransform: "uppercase" }}>{title.slice(0, 90)}</div>
          {sub && <div style={{ fontSize: 30, color: "#c7c7cc" }}>{sub.slice(0, 120)}</div>}
        </div>
        <div style={{ fontSize: 26, color: "#86868b" }}>Gym · Personal Training · Wellness · Jaipur</div>
      </div>
    ),
    OG_SIZE,
  );
}
