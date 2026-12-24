import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { validateUploadedFile } from "@/lib/upload-validation";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rl = checkRateLimit(`upload:${user.id}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many uploads. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Invalid multipart form data." }, { status: 400 });
  }

  const kind = String(formData.get("kind") ?? "");
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "File is required." }, { status: 400 });
  }

  if (!["avatar", "receipt", "team-logo", "banner"].includes(kind)) {
    return NextResponse.json({ error: "Unsupported upload type." }, { status: 400 });
  }

  const validated = await validateUploadedFile(
    file,
    kind === "receipt" ? "receipt" : "image"
  );
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  if (kind === "banner") {
    const [{ data: roles }, { data: aal }] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", user.id),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);
    const isAdmin = (roles ?? []).some(
      (r) => r.role === "admin" || r.role === "super_admin"
    );
    if (!isAdmin || aal?.currentLevel !== "aal2") {
      return NextResponse.json({ error: "Admin AAL2 clearance required." }, { status: 403 });
    }
  }

  const bucket =
    kind === "avatar"
      ? "profile-images"
      : kind === "receipt"
        ? "payment-receipts"
        : kind === "team-logo"
          ? "team-logos"
          : "tournament-banners";

  const objectPath =
    kind === "banner"
      ? `banners/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${validated.ext}`
      : `${user.id}/${kind}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${validated.ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(bucket)
    .upload(objectPath, validated.buffer, {
      contentType: validated.mime,
      upsert: false,
    });

  if (uploadErr) {
    console.error("Storage upload failed", kind, uploadErr.name);
    return NextResponse.json({ error: "Upload failed. Please retry." }, { status: 400 });
  }

  if (kind === "avatar") {
    const { error: profileErr } = await supabase
      .from("profiles")
      .update({ avatar_url: objectPath })
      .eq("id", user.id).select("id").single();
    if (profileErr) {
      console.error("Avatar update failed", profileErr.code);
      return NextResponse.json({ error: "Could not save avatar." }, { status: 400 });
    }
  }

  return NextResponse.json({
    path: objectPath,
    bucket,
  });
}
