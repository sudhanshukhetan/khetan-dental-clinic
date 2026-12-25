import type { MetadataRoute } from "next";

/* Domain already present in base code (app/page.tsx status link). */
const SITE_URL = "https://khetan-dental-care.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/status", "/api/"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
