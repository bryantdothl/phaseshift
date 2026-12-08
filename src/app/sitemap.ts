import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/siteUrl";
import { publishedIds } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = ["", "/radar", "/cases", "/mcp", "/blink", "/judges"].map((p) => ({ url: `${SITE_URL}${p}` }));
  const cases = (await publishedIds()).map((id) => ({ url: `${SITE_URL}/case/${id}` }));
  return [...pages, ...cases];
}
