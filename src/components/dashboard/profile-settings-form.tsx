"use client";
import { LocalTime } from "@/components/ui/local-time";
import { requestError } from "@/lib/query-status";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { profileUpdateSchema } from "@/lib/validations";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import type { Tables } from "@/types/database";

export function ProfileSettingsForm({
  userId,
  email,
  role,
  profile,
  avatarSignedUrl,
  tickets,
}: {
  userId: string;
  email: string;
  role: string;
  profile: Pick<Tables<"profiles">, "username" | "pubg_player_name" | "pubg_uid" | "bio" | "full_name">;
  avatarSignedUrl: string | null;
  tickets: Pick<Tables<"support_tickets">, "id" | "subject" | "created_at" | "status">[];
}) {
  const supabase = createClient();
  const router = useRouter();

  const [fullName, setFullName] = useState(profile.full_name ?? "");
  const [support, setSupport] = useState(false);
  const [ign, setIgn] = useState(profile.pubg_player_name ?? "");
  const [uid, setUid] = useState(profile.pubg_uid ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarUploadStatus, setAvatarUploadStatus] = useState<"idle" | "uploading" | "uploaded" | "failed" | "complete">("idle");

  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketDesc, setTicketDesc] = useState("");
  const [ticketPriority, setTicketPriority] = useState<"low" | "normal" | "high">("normal");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");

    const parsed = profileUpdateSchema.safeParse({
      full_name: fullName,
      pubg_player_name: ign,
      pubg_uid: uid,
      bio,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid profile values.");
      return;
    }

    setLoading(true);
    try {
      if (avatarFile) {
        setAvatarUploadStatus("uploading");
        const fd = new FormData();
        fd.append("kind", "avatar");
        fd.append("file", avatarFile);
        const up = await fetch("/api/upload", { method: "POST", body: fd });
        const upJson = await up.json();
        if (!up.ok) {
          setAvatarUploadStatus("failed");
          setError(upJson.error || "Avatar upload failed.");
          return;
        }
        setAvatarUploadStatus("uploaded");
      }

      const { error: updErr } = await supabase
        .from("profiles")
        .update({
          full_name: parsed.data.full_name || null,
          pubg_player_name: parsed.data.pubg_player_name,
          pubg_uid: parsed.data.pubg_uid,
          bio: parsed.data.bio || null,
        })
        .eq("id", userId).select("id").single();

      if (updErr) {
        if (avatarFile) setAvatarUploadStatus("failed");
        setError(requestError(updErr));
        return;
      }

      setAvatarFile(null);
      if (avatarFile) setAvatarUploadStatus("complete");
      setMessage("Profile updated successfully.");
      router.refresh();
    } catch {
      setAvatarUploadStatus((status) => status === "uploading" ? "failed" : status);
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function handleTicketSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: insErr } = await supabase.from("support_tickets").insert({
        user_id: userId,
        subject: ticketSubject.trim(),
        description: ticketDesc.trim(),
        priority: ticketPriority,
      });
      if (insErr) {
        setError(requestError(insErr));
        return;
      }
      setTicketSubject("");
      setTicketDesc("");
      setMessage("Support ticket submitted.");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="profile-screen space-y-6" data-panel={support ? "support" : "profile"}>
      <div role="group" aria-label="Account sections" className="mobile-switch md:hidden">
        <button type="button" disabled={loading} aria-pressed={!support} onClick={() => setSupport(false)}>My profile</button>
        <button type="button" disabled={loading} aria-pressed={support} onClick={() => setSupport(true)}>Support tickets</button>
      </div>
      {error && (
        <div role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-4 py-3 text-xs text-arena-text">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="rounded border border-brand/40 bg-brand/10 px-4 py-3 text-xs text-brand">
          {message}
        </div>
      )}

      {/* Protected Account Metadata */}
      <section className="profile-meta arena-panel grid gap-4 rounded p-5 sm:grid-cols-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-arena-muted">
            Username (Locked)
          </p>
          <p className="mt-1 font-mono text-sm font-bold text-arena-text">
            @{profile.username}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-arena-muted">
            Email
          </p>
          <p className="mt-1 font-mono text-sm text-arena-text">{email}</p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-arena-muted">
            Account Role
          </p>
          <Badge tone={role === "player" ? "neutral" : "brand"} className="mt-1">
            {role}
          </Badge>
        </div>
      </section>

      {/* Editable Profile Form */}
      <section className="profile-edit arena-panel rounded p-6">
        <h2 className="font-display text-2xl font-bold uppercase">
          Esports Identity &amp; Avatar
        </h2>

        <form onSubmit={handleProfileSave} className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            {avatarSignedUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarSignedUrl}
                alt={profile.username}
                className="h-16 w-16 rounded border border-brand object-cover"
              />
            ) : (
              <div className="grid h-16 w-16 place-items-center rounded border border-arena-border bg-arena-bg font-display text-2xl font-black text-brand">
                {profile.username.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="flex-1 min-w-[220px]">
              <Label htmlFor="avatar-file">Upload Profile Avatar (PNG/JPG/WEBP, max 5MB)</Label>
              {avatarUploadStatus !== "idle" && <p role={avatarUploadStatus === "failed" ? "alert" : "status"} className="mb-1 text-xs text-arena-muted">{avatarUploadStatus === "uploading" ? "Uploading avatar…" : avatarUploadStatus === "uploaded" ? "Avatar uploaded; saving profile…" : avatarUploadStatus === "failed" ? "Avatar upload failed. The selected file is retained; retry when ready." : "Profile saved."}</p>}
              <Input
                id="avatar-file"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => { setAvatarFile(e.target.files?.[0] ?? null); setAvatarUploadStatus("idle"); }}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="p-ign">PUBG Mobile In-Game Name *</Label>
              <Input
                id="p-ign"
                required
                minLength={2}
                maxLength={32}
                value={ign}
                onChange={(e) => setIgn(e.target.value)}
                placeholder="B!SniperPK"
              />
            </div>
            <div>
              <Label htmlFor="p-uid">PUBG Mobile Character ID (UID) *</Label>
              <Input
                id="p-uid"
                required
                minLength={5}
                maxLength={24}
                value={uid}
                onChange={(e) => setUid(e.target.value)}
                placeholder="5123456789"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="p-fullname">Full Name (Optional)</Label>
            <Input
              id="p-fullname"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Hamza Khan"
            />
          </div>

          <div>
            <Label htmlFor="p-bio">Bio</Label>
            <Textarea
              id="p-bio"
              rows={3}
              maxLength={300}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="IGL / Assaulter · Islamabad"
            />
          </div>

          <Button type="submit" variant="primary" disabled={loading} loading={loading}>
            {loading ? "Saving..." : "Save Profile"}
          </Button>
        </form>
      </section>

      {/* Support Tickets */}
      <section className="profile-support arena-panel rounded p-6 space-y-5">
        <div>
          <h2 className="font-display text-2xl font-bold uppercase">
            Support Tickets
          </h2>
          <p className="text-xs text-arena-muted">
            Submit a ticket for match disputes, payment inquiries, or account issues.
          </p>
        </div>

        <form onSubmit={handleTicketSubmit} className="space-y-3 border-b border-arena-border pb-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label htmlFor="t-subj">Subject</Label>
              <Input
                id="t-subj"
                required
                minLength={4}
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                placeholder="Match #2 kill count review"
              />
            </div>
            <div>
              <Label htmlFor="t-prio">Priority</Label>
              <Select
                id="t-prio"
                value={ticketPriority}
                onChange={(e) =>
                  setTicketPriority(e.target.value as "low" | "normal" | "high")
                }
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="t-desc">Description</Label>
            <Textarea
              id="t-desc"
              rows={3}
              required
              minLength={10}
              value={ticketDesc}
              onChange={(e) => setTicketDesc(e.target.value)}
              placeholder="Describe the issue clearly..."
            />
          </div>
          <Button type="submit" variant="secondary" disabled={loading} loading={loading}>
            Open Support Ticket
          </Button>
        </form>

        {tickets.length > 0 && (
          <div className="space-y-2">
            {tickets.map((tk) => (
              <div
                key={tk.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-arena-border bg-arena-bg px-3 py-2.5 text-xs"
              >
                <div>
                  <p className="font-bold text-arena-text">{tk.subject}</p>
                  <p className="text-arena-muted"><LocalTime value={tk.created_at} /></p>
                </div>
                <Badge tone={statusToTone(tk.status)}>{tk.status}</Badge>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
