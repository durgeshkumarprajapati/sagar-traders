import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Sagar Traders", short_name: "Sagar Traders", description: "Building material rates from Raipur suppliers, delivered to your site.",
    start_url: "/", scope: "/", display: "standalone", orientation: "portrait", background_color: "#0b3d2e", theme_color: "#062a1f", lang: "en-IN", categories: ["shopping", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
