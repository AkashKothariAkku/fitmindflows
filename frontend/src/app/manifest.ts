import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FitMindFlows", short_name: "FitMindFlows", description: "Gym, personal training and wellness in Jaipur.", start_url: "/", display: "standalone",
    background_color: "#0b0b0c", theme_color: "#f99c00", lang: "en-IN",
    icons: [{ src: "/images/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" }, { src: "/images/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" }],
  };
}
