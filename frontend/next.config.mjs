/** Redirects from DB are merged in src/lib/redirects at build/revalidate time by the site agent. */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  /** Block on generateMetadata for every client (not just crawlers) so a notFound() in a dynamic route renders the real 404 shell (with <html lang>) instead of the streaming error shell. */
  htmlLimitedBots: /.*/,
  /** Set NEXT_SKIP_TYPECHECK=1 only when another build dir holds stale generated types; run `tsc --noEmit` separately. */
  typescript: { ignoreBuildErrors: process.env.NEXT_SKIP_TYPECHECK === "1" },
  compress: true,
  experimental: { globalNotFound: true },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "http", hostname: "localhost" },
      { protocol: "https", hostname: "**" },
    ],
  },
  /** DB-managed redirects (GET /public/redirects), fetched when the server boots/builds. Failure => no redirects. */
  async redirects() {
    const api = (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");
    try {
      const res = await fetch(`${api}/public/redirects`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) return [];
      const data = await res.json();
      const rows = Array.isArray(data) ? data : data.items ?? [];
      return rows
        .filter((r) => r.from_path && r.to_path && r.from_path !== r.to_path && r.from_path.startsWith("/"))
        .map((r) => ({ source: r.from_path.replace(/[:()*+?{}]/g, "\$&"), destination: r.to_path, permanent: Number(r.code) !== 302 }));
    } catch {
      return [];
    }
  },
  async headers() {
    return [{
      source: "/fonts/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    }, {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=()" },
      ],
    }];
  },
};
export default nextConfig;
