"use client";
import { requestError } from "@/lib/query-status";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "@/components/ui/app-link";
import { useRouter } from "next/navigation";
import { Crown, UserMinus, UserPlus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createSubmissionLock } from "@/lib/loading/submission-lock";
import { Input, Label, Textarea } from "@/components/ui/input";

interface TeamMemberItem {
  team_id: string;
  user_id: string;
  member_role: string;
  joined_at: string;
  profile: {
    id: string;
    username: string;
    pubg_player_name: string | null;
    pubg_uid: string | null;
  } | null;
}

interface TeamItem {
  id: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  leader_id: string;
  members: TeamMemberItem[];
  registrations: {
    id: string;
    registration_status: string;
    registered_at: string;
    tournament: { title: string; slug: string; status: string } | null;
  }[];
}

interface InviteItem {
  id: string;
  team_id: string;
  created_at: string;
  teamName: string;
}

export function TeamsManager({
  currentUserId,
  teams,
  incomingInvites,
}: {
  currentUserId: string;
  teams: TeamItem[];
  incomingInvites: InviteItem[];
}) {
  const supabase = createClient();
  const submissionLock = useRef(createSubmissionLock());
  const router = useRouter();

  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoUploadStatus, setLogoUploadStatus] = useState<"idle" | "uploading" | "uploaded" | "failed" | "complete">("idle");
  const [inviteUsernames, setInviteUsernames] = useState<Record<string, string>>({});
  const [editNames, setEditNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      if (newName.trim().length < 3 || newName.trim().length > 48) {
        setError("Enter a team name between 3 and 48 characters.");
        return;
      }
      const { data: { user }, error: sessionError } = await supabase.auth.getUser();
      if (sessionError || user?.id !== currentUserId) {
        setError("Your session changed. Refresh and sign in again before creating a team.");
        return;
      }
      let logoPath: string | undefined;
      if (logoFile) {
        setLogoUploadStatus("uploading");
        const fd = new FormData();
        fd.append("kind", "team-logo");
        fd.append("file", logoFile);
        const up = await fetch("/api/upload", { method: "POST", body: fd });
        const upJson = await up.json();
        if (!up.ok) {
          setLogoUploadStatus("failed");
          setError(upJson.error || "Team logo upload failed.");
          return;
        }
        logoPath = upJson.path;
        setLogoUploadStatus("uploaded");
      }

      const { data: createdId, error: rpcErr } = await supabase.rpc("create_team", {
        p_name: newName.trim(),
        p_description: newDesc.trim() || undefined,
        p_logo_url: logoPath,
      });

      if (rpcErr || !createdId) {
        if (logoFile) setLogoUploadStatus("failed");
        setError(rpcErr ? requestError(rpcErr) : "Creation could not be confirmed. Refresh your teams before retrying.");
        return;
      }

      setNewName("");
      setNewDesc("");
      setLogoFile(null);
      if (logoFile) setLogoUploadStatus("complete");
      setMessage("Team created! Invite teammates using their BEYIM username.");
      router.refresh();
    } catch {
      setLogoUploadStatus((status) => status === "uploading" ? "failed" : status);
      setError("Team request failed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  async function handleRespondInvite(invId: string, accept: boolean) {
    setError("");
    setMessage("");
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("respond_team_invitation", {
        p_invitation_id: invId,
        p_accept: accept,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setMessage(accept ? "Joined team!" : "Invitation declined.");
      router.refresh();
    } catch {
      setError("Team request failed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  async function handleInvite(teamId: string) {
    const username = (inviteUsernames[teamId] ?? "").trim();
    if (!username) return;
    setError("");
    setMessage("");
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("invite_team_member", {
        p_team_id: teamId,
        p_target_username: username,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setInviteUsernames((prev) => ({ ...prev, [teamId]: "" }));
      setMessage(`Invitation sent to @${username.toLowerCase()}.`);
      router.refresh();
    } catch {
      setError("Team request failed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  async function handleRename(team: TeamItem) {
    const updatedName = (editNames[team.id] ?? team.name).trim();
    setError("");
    setMessage("");
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("update_team_details", {
        p_team_id: team.id,
        p_name: updatedName,
        p_description: team.description ?? undefined,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setMessage("Team name updated.");
      router.refresh();
    } catch {
      setError("Team request failed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  async function handleRemoveMember(teamId: string, memberUserId: string) {
    setError("");
    setMessage("");
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("remove_team_member", {
        p_team_id: teamId,
        p_member_user_id: memberUserId,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setMessage("Roster updated.");
      router.refresh();
    } catch {
      setError("Team request failed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  async function handleTransferCaptain(teamId: string, newLeaderId: string) {
    setError("");
    setMessage("");
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("transfer_team_captain", {
        p_team_id: teamId,
        p_new_leader_id: newLeaderId,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setMessage("Captaincy transferred.");
      router.refresh();
    } catch {
      setError("Team request failed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  return (
    <div className="space-y-6">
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

      {/* Pending Invitations */}
      {incomingInvites.length > 0 && (
        <section className="arena-panel rounded p-5">
          <h2 className="font-display text-xl font-bold uppercase text-brand">
            Pending Team Invitations ({incomingInvites.length})
          </h2>
          <div className="mt-3 space-y-2">
            {incomingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded border border-arena-border bg-arena-bg px-4 py-3"
              >
                <div>
                  <p className="font-bold text-arena-text">{inv.teamName}</p>
                  <p className="text-xs text-arena-muted">
                    Invited you to join their active roster
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => handleRespondInvite(inv.id, true)}
                    disabled={loading} loading={loading}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => handleRespondInvite(inv.id, false)}
                    disabled={loading} loading={loading}
                  >
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Create Team */}
      <section className="arena-panel rounded p-5">
        <h2 className="font-display text-xl font-bold uppercase">
          Create New Team
        </h2>
        <form onSubmit={handleCreateTeam} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="team-name">Team Name</Label>
            <Input
              id="team-name"
              required
              minLength={3}
              maxLength={48}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="BEYIM Esports PK"
            />
          </div>
          <div>
            <Label htmlFor="team-logo">Team Logo (Optional, PNG/JPG/WEBP)</Label>
            {logoUploadStatus !== "idle" && <p role={logoUploadStatus === "failed" ? "alert" : "status"} className="mb-1 text-xs text-arena-muted">{logoUploadStatus === "uploading" ? "Uploading team logo…" : logoUploadStatus === "uploaded" ? "Logo uploaded; saving team…" : logoUploadStatus === "failed" ? "Team setup failed. The selected file is retained; retry when ready." : "Team and logo saved."}</p>}
            <Input
              id="team-logo"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => { setLogoFile(e.target.files?.[0] ?? null); setLogoUploadStatus("idle"); }}
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="team-desc">Team Bio / Tagline</Label>
            <Textarea
              id="team-desc"
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Competitive Erangel squad from Islamabad"
            />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" variant="primary" disabled={loading} loading={loading}>
              {loading ? "Creating team..." : "Create Team"}
            </Button>
          </div>
        </form>
      </section>

      {/* My Teams */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold uppercase">
          My Teams ({teams.length})
        </h2>

        {teams.length === 0 ? (
          <div className="arena-panel rounded p-8 text-center text-sm text-arena-muted">
            You are not a member of any team yet. Create a team above or accept an invitation.
          </div>
        ) : (
          teams.map((tm) => {
            const isCaptain = tm.leader_id === currentUserId;
            return (
              <div key={tm.id} className="arena-panel rounded p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-arena-border pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-2xl font-bold uppercase">
                        {tm.logo_url && <Image width={36} height={36} alt="" className="inline-block mr-2 size-9 rounded object-cover" src={supabase.storage.from("team-logos").getPublicUrl(tm.logo_url).data.publicUrl} />}
                        {tm.name}
                      </h3>
                      <Badge tone={tm.members.length === 4 ? "brand" : "neutral"}>
                        {tm.members.length}/4 Players
                      </Badge>
                    </div>
                    {tm.description && (
                      <p className="mt-1 text-xs text-arena-muted">
                        {tm.description}
                      </p>
                    )}
                  </div>

                  {isCaptain && (
                    <div className="flex items-center gap-2">
                      <Input
                        value={editNames[tm.id] ?? tm.name}
                        onChange={(e) =>
                          setEditNames((prev) => ({
                            ...prev,
                            [tm.id]: e.target.value,
                          }))
                        }
                        aria-label="Rename team"
                        className="w-44"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleRename(tm)}
                        disabled={loading} loading={loading}
                      >
                        Rename
                      </Button>
                    </div>
                  )}
                </div>

                {/* Roster */}
                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-arena-muted">
                    Roster Members
                  </h4>
                  <div className="space-y-2">
                    {tm.members.map((m) => (
                      <div
                        key={m.user_id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded border border-arena-border bg-arena-bg px-3 py-2.5 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-arena-text">
                            {m.profile?.pubg_player_name || m.profile?.username || "Player"}
                            <span className="ml-2 font-mono text-xs text-arena-muted">
                              @{m.profile?.username}
                            </span>
                          </p>
                          <p className="font-mono text-xs text-arena-muted">
                            PUBG UID:{" "}
                            {m.profile?.pubg_uid ? (
                              <span className="text-brand">{m.profile.pubg_uid}</span>
                            ) : (
                              <span className="text-arena-muted">Not set</span>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Badge tone={m.member_role === "leader" ? "brand" : "neutral"}>
                            {m.member_role === "leader" ? "Captain" : "Member"}
                          </Badge>

                          {isCaptain && m.user_id !== currentUserId && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleTransferCaptain(tm.id, m.user_id)}
                                disabled={loading} loading={loading}
                                title="Make Captain"
                              >
                                <Crown className="h-3.5 w-3.5" /> Make Captain
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => handleRemoveMember(tm.id, m.user_id)}
                                disabled={loading} loading={loading}
                              >
                                <UserMinus className="h-3.5 w-3.5" /> Remove
                              </Button>
                            </>
                          )}

                          {!isCaptain && m.user_id === currentUserId && (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => handleRemoveMember(tm.id, currentUserId)}
                              disabled={loading} loading={loading}
                            >
                              Leave Team
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Invite Teammate */}
                {isCaptain && tm.members.length < 4 && (
                  <div className="flex flex-wrap items-end gap-2 border-t border-arena-border pt-4">
                    <div className="flex-1 min-w-[200px]">
                      <Label htmlFor={`invite-${tm.id}`}>
                        Invite Teammate by Username
                      </Label>
                      <Input
                        id={`invite-${tm.id}`}
                        value={inviteUsernames[tm.id] ?? ""}
                        onChange={(e) =>
                          setInviteUsernames((prev) => ({
                            ...prev,
                            [tm.id]: e.target.value,
                          }))
                        }
                        placeholder="teammate_username"
                      />
                    </div>
                    <Button
                      variant="primary"
                      onClick={() => handleInvite(tm.id)}
                      disabled={loading} loading={loading}
                    >
                      <UserPlus className="h-4 w-4" /> Send Invite
                    </Button>
                  </div>
                )}

                {/* Team History */}
                {tm.registrations.length > 0 && (
                  <div className="border-t border-arena-border pt-4">
                    <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-arena-muted">
                      Team Tournament History
                    </h4>
                    <div className="space-y-1.5 text-xs">
                      {tm.registrations.map((reg) => (
                        <div
                          key={reg.id}
                          className="flex items-center justify-between rounded border border-arena-border bg-arena-bg px-3 py-2"
                        >
                          {reg.tournament ? (
                            <Link
                              href={`/tournaments/${reg.tournament.slug}`}
                              className="font-semibold hover:text-brand"
                            >
                              {reg.tournament.title}
                            </Link>
                          ) : (
                            <span>Tournament</span>
                          )}
                          <Badge tone={statusToTone(reg.registration_status)}>
                            {reg.registration_status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
