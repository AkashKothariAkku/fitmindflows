"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff } from "lucide-react";
import { Button, Modal } from "./ui";

/** Pull the check-in token out of whatever a QR code holds: a bare token, a URL with ?token=/?t=, or JSON {token}. */
export function extractToken(raw: string): string {
  const t = raw.trim();
  try { const u = new URL(t); const p = u.searchParams.get("token") ?? u.searchParams.get("t") ?? u.searchParams.get("qr"); if (p) return p; const last = u.pathname.split("/").filter(Boolean).pop(); if (last && last.length >= 20) return last; } catch { /* not a URL */ }
  if (t.startsWith("{")) { try { const j = JSON.parse(t) as Record<string, unknown>; const v = j.token ?? j.qr ?? j.t; if (typeof v === "string") return v; } catch { /* not JSON */ } }
  return t;
}

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
declare global { interface Window { BarcodeDetector?: new (o?: { formats: string[] }) => Detector } }

function ScannerBody({ onScan, onError }: { onScan: (text: string) => void; onError: (m: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "scanning" | "error">("starting");
  const [msg, setMsg] = useState("");
  const [engine, setEngine] = useState("");
  const done = useRef(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0, timer: ReturnType<typeof setTimeout> | undefined, stopped = false;
    const fail = (m: string) => { setState("error"); setMsg(m); onError(m); };
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return fail(window.isSecureContext ? "This browser does not support camera access." : "Camera access needs HTTPS (or localhost). Type or paste the QR code instead.");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch (e) {
        const n = (e as DOMException).name;
        return fail(n === "NotAllowedError" ? "Camera permission was denied. Allow camera access in the browser, or type/paste the code." : n === "NotFoundError" ? "No camera found on this device." : `Could not start the camera (${n}).`);
      }
      if (stopped || !video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      const v = video.current;
      v.srcObject = stream;
      try { await v.play(); } catch { /* autoplay quirks; frames still decode */ }
      let detector: Detector | null = null;
      try { if (window.BarcodeDetector) detector = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch { detector = null; }
      let jsQR: typeof import("jsqr").default | null = null;
      if (!detector) jsQR = (await import("jsqr")).default;
      setEngine(detector ? "BarcodeDetector" : "jsQR"); setState("scanning");
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const finish = (text: string) => { if (done.current || !text) return; done.current = true; onScan(text); };
      const tick = async () => {
        if (stopped || done.current) return;
        if (v.readyState >= 2 && v.videoWidth) {
          try {
            if (detector) { const r = await detector.detect(v); if (r[0]?.rawValue) return finish(r[0].rawValue); }
            else if (ctx && jsQR) {
              const w = Math.min(v.videoWidth, 640), h = Math.round(w * v.videoHeight / v.videoWidth);
              canvas.width = w; canvas.height = h; ctx.drawImage(v, 0, 0, w, h);
              const img = ctx.getImageData(0, 0, w, h);
              const r = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
              if (r?.data) return finish(r.data);
            }
          } catch { /* transient decode error: keep scanning */ }
        }
        timer = setTimeout(() => { raf = requestAnimationFrame(tick); }, 120);
      };
      void tick();
    })();
    return () => { stopped = true; cancelAnimationFrame(raf); if (timer) clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [onScan, onError]);

  if (state === "error") return <div className="flex flex-col items-center gap-2 py-8 text-center" role="alert"><CameraOff size={36} className="a-muted" aria-hidden="true" /><p>{msg}</p></div>;
  return (
    <div>
      <div className="relative overflow-hidden rounded-xl bg-black">
        <video ref={video} muted playsInline aria-label="Camera preview" className="aspect-[4/3] w-full object-cover" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-2xl border-2 border-[var(--accent)]" />
      </div>
      <p className="a-muted mt-2 text-center text-[12px]" role="status">{state === "starting" ? "Starting camera..." : `Point the camera at the member's QR code${engine ? ` (${engine})` : ""}`}</p>
    </div>
  );
}

export function QrScannerButton({ onScan, disabled }: { onScan: (token: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const cb = useRef(onScan); cb.current = onScan;
  const [stable] = useState(() => ({ scan: (t: string) => { setOpen(false); cb.current(extractToken(t)); }, err: () => { /* shown inline */ } }));
  return (
    <>
      <Button disabled={disabled} onClick={() => setOpen(true)}><Camera size={14} />Scan with camera</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Scan member QR" footer={<Button onClick={() => setOpen(false)}>Close</Button>}>
        {open && <ScannerBody onScan={stable.scan} onError={stable.err} />}
      </Modal>
    </>
  );
}
