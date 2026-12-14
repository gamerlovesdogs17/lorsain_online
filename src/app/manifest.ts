import type { MetadataRoute } from "next";
import { SITE_BRAND } from "@/lib/siteMetadata";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_BRAND,
    short_name: SITE_BRAND,
    description: "Political simulation in the Republic of Terena.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#0b111c",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/brand/lorsain-mark-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/lorsain-mark-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
