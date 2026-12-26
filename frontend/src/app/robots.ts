import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/api";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/api", "/checkout", "/login", "/signup", "/search"] }],
    sitemap: `${SITE_URL}/sitemap.xml`, host: SITE_URL,
  };
}
