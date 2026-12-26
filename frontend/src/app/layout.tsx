import type { Metadata, Viewport } from "next";
import { Outfit, Plus_Jakarta_Sans } from "next/font/google";
import { ToastProvider } from "@/components/ui/Toast";
import { SITE_URL } from "@/lib/api";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-display", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "FitMindFlows | Gym, Personal Training & Wellness in Jaipur", template: "%s | FitMindFlows" },
  description: "FitMindFlows is a Jaipur fitness studio for personal training, small-group classes, nutrition and mental wellness.",
  applicationName: "FitMindFlows",
  formatDetection: { telephone: true },
};
export const viewport: Viewport = { themeColor: "#0b0b0c", width: "device-width", initialScale: 1 };

/** Runs before first paint: applies the saved theme (cookie, then localStorage) to <html>. Default is dark. Skipped on /admin (own theme). */
const THEME_INIT = `(function(){try{var d=document.documentElement;if(location.pathname.indexOf('/admin')===0)return;var m=document.cookie.match(/(?:^|; )fmf_theme=(light|dark)/);var t=m?m[1]:localStorage.getItem('fmf_theme');d.setAttribute('data-site-theme',t==='dark'?'dark':'light')}catch(e){document.documentElement.setAttribute('data-site-theme','light')}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${jakarta.variable} ${outfit.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className="font-sans">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
