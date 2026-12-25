import type { MetadataRoute } from "next";
import { CLINIC } from "@/lib/clinic";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["", "/teeth", "/xray", "/privacy", "/cancellation"];
  return paths.map((p) => ({
    url: `${CLINIC.siteUrl}${p}`,
    changeFrequency: p === "" ? "weekly" : "monthly",
    priority: p === "" ? 1 : 0.7,
  }));
}
