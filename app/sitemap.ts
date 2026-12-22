import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${SITE.url}/`,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${SITE.url}/scan`,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${SITE.url}/pharmacy`,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${SITE.url}/alerts`,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${SITE.url}/radar`,
      changeFrequency: "hourly",
      priority: 0.8,
    },
  ];
}
