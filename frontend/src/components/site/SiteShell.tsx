import { JsonLd } from "@/components/seo/JsonLd";
import { AnnouncementBar } from "@/components/site/AnnouncementBar";
import { CookieConsentLazy } from "@/components/site/CookieConsentLazy";
import { FloatingActions } from "@/components/site/FloatingActions";
import { Footer } from "@/components/site/Footer";
import { Header } from "@/components/site/Header";
import { organizationLd, websiteLd } from "@/lib/seo";
import { getBranches, getMenus, getOffers, getPrograms, getSettings } from "@/lib/site";

/** Public-site chrome (announcement bar, header, footer, floating actions, cookie banner) shared by the (site) layout and global-not-found. */
export async function SiteShell({ children, jsonLd = true }: { children: React.ReactNode; jsonLd?: boolean }) {
  const [settings, offers, branches, programs, menus] = await Promise.all([getSettings(), getOffers(), getBranches(), getPrograms(), getMenus()]);
  const top = offers.find((o) => o.kind === "top_bar") ?? offers[0];
  return (
    <div className="surface-dark min-h-screen pb-16 lg:pb-0">
      <a href="#main" className="skip-link">Skip to main content</a>
      {jsonLd && <JsonLd data={[organizationLd(settings), websiteLd(settings)]} />}
      <AnnouncementBar offer={top} text={settings.topBar} />
      <Header settings={settings} programs={programs} branches={branches} menus={menus} />
      <main id="main">{children}</main>
      <Footer settings={settings} programs={programs} branches={branches} menus={menus} />
      <FloatingActions phone={settings.phone} whatsapp={settings.whatsapp} />
      <CookieConsentLazy gaId={settings.gaId} gtmId={settings.gtmId} metaPixel={settings.metaPixel} />
    </div>
  );
}
