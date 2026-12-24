import { createClient } from "@/lib/supabase/server";

export function getPublicStorageUrl(bucket: "tournament-banners" | "team-logos", path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("/")) {
    return path;
  }
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  return `${base}/storage/v1/object/public/${bucket}/${path}`;
}

// Only public bucket images use the optimizer. Keep legacy URLs direct,
// including local test fixtures; signed private media never use this path.
export function isStorageBanner(url: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return Boolean(base && /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base) &&
    url.startsWith(base + "/storage/v1/object/public/tournament-banners/"));
}

export async function getSignedStorageUrl(
  bucket: "profile-images" | "payment-receipts",
  path: string | null | undefined,
  expiresInSeconds = 300
): Promise<string | null> {
  if (!path) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresInSeconds);

  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}
