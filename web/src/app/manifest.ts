import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return { name: "Gramstock", short_name: "Gramstock", start_url: "/", display: "standalone" };
}
