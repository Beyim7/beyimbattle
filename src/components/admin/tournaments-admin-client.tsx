"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  formatDatePkt,
  formatPkr,
  isValidTournamentEventOrder,
  isoToPktInputValue,
  pktInputToIso,
  getTournamentStatusLabel,
  MATCH_PERSPECTIVES,
  PUBG_MAPS,
  slugify,
  TOURNAMENT_TYPES,
} from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { LocalDateTimeInput } from "@/components/ui/local-date-time-input";
import type { Tables } from "@/types/database";
import { TournamentSlotAdminPanel } from "@/components/admin/tournament-slot-admin-panel";
import { ManualTournamentCoins, type ManualCoinCreditHistory, type ManualCoinPlayer, type ManualCoinRegistration } from "@/components/admin/manual-tournament-coins";

function toPktInputValue(iso?: string, offsetHours = 0) {
  return isoToPktInputValue(iso ? iso : new Date(Date.now() + offsetHours * 3600_000));
}

export function TournamentsAdminClient({
  tournaments,
  confirmedByTournament,
  slotRegistrationsByTournament,
  registrationsByTournament,
  playersByTournament,
  manualCreditsByTournament,
  walletBalancesByUser,
}: {
  tournaments: Tables<"tournaments">[];
  confirmedByTournament: Record<string, { userId: string; label: string }[]>;
  slotRegistrationsByTournament: Record<string, { registrationId: string; label: string; registrationStatus: string; slotNumber: number | null }[]>;
  registrationsByTournament: Record<string, ManualCoinRegistration[]>;
  playersByTournament: Record<string, ManualCoinPlayer[]>;
  manualCreditsByTournament: Record<string, ManualCoinCreditHistory[]>;
  walletBalancesByUser: Record<string, number>;
}) {
  const supabase = createClient();
  const router = useRouter();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [tournamentType, setTournamentType] = useState<"solo" | "duo" | "squad">("squad");
  const [entryFee, setEntryFee] = useState("0");
  const [prizePool, setPrizePool] = useState("10000");
  const [totalSlots, setTotalSlots] = useState("64");
  const [mapName, setMapName] = useState("Erangel");
  const [matchType, setMatchType] = useState<"TPP" | "FPP">("TPP");
  const [season, setSeason] = useState("Season 1");
  const [status, setStatus] = useState("registration_open");
  const [regStatus, setRegStatus] = useState("open");
  const [manualReview, setManualReview] = useState(false);
  const [isFeatured, setIsFeatured] = useState(true);
  const [regOpensAt, setRegOpensAt] = useState(toPktInputValue(undefined, 0));
  const [regClosesAt, setRegClosesAt] = useState(toPktInputValue(undefined, 24));
  const [startsAt, setStartsAt] = useState(toPktInputValue(undefined, 26));
  const [rules, setRules] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerUploadStatus, setBannerUploadStatus] = useState<"idle" | "uploading" | "uploaded" | "failed" | "complete">("idle");
  const [prizeText, setPrizeText] = useState("1st Place:5000\n2nd Place:3000\n3rd Place:2000");

  // Prize payout modal state
  const [payoutTournamentId, setPayoutTournamentId] = useState<string | null>(null);
  const [payoutUserId, setPayoutUserId] = useState("");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutRank, setPayoutRank] = useState("1st Place");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function loadForEdit(t: Tables<"tournaments">) {
    setEditingId(t.id);
    setTitle(t.title);
    setSlug(t.slug);
    setDescription(t.description);
    setTournamentType(t.tournament_type as "solo" | "duo" | "squad");
    setEntryFee(String(t.entry_fee));
    setPrizePool(String(t.prize_pool));
    setTotalSlots(String(t.total_slots));
    setMapName(t.map_name);
    setMatchType(t.match_type as "TPP" | "FPP");
    setSeason(t.season);
    setStatus(t.status);
    setRegStatus(t.registration_status);
    setManualReview(t.manual_review);
    setIsFeatured(t.is_featured);
    setRegOpensAt(toPktInputValue(t.registration_opens_at));
    setRegClosesAt(toPktInputValue(t.registration_closes_at));
    setStartsAt(toPktInputValue(t.tournament_starts_at));
    setRules(t.rules);
    setBannerUrl(t.banner_url ?? "");
    const pd = Array.isArray(t.prize_distribution)
      ? (t.prize_distribution as { rank: string; amount: number }[])
      : [];
    setPrizeText(pd.map((x) => `${x.rank}:${x.amount}`).join("\n"));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setSlug("");
    setDescription("");
    setBannerUrl("");
    setBannerFile(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (!isValidTournamentEventOrder(regOpensAt, regClosesAt, startsAt)) {
      setError("Enter valid PKT dates and times in this order: registration opens, registration closes, then tournament starts. Registration may close at the start time.");
      return;
    }
    setLoading(true);
    try {
      let uploadedBanner = bannerUrl.trim();
      if (bannerFile) {
        setBannerUploadStatus("uploading");
        const fd = new FormData();
        fd.append("kind", "banner");
        fd.append("file", bannerFile);
        const up = await fetch("/api/upload", { method: "POST", body: fd });
        const upJson = await up.json();
        if (!up.ok) {
          setBannerUploadStatus("failed");
          setError(upJson.error || "Banner upload failed.");
          return;
        }
        uploadedBanner = upJson.path;
        setBannerUploadStatus("uploaded");
      }

      const prizeDist = prizeText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [rank, amt] = line.split(":");
          return {
            rank: (rank ?? "Winner").trim(),
            amount: Math.max(0, Math.trunc(Number(amt ?? 0) || 0)),
          };
        });

      const computedSlug = (slug.trim() || slugify(title)).toLowerCase();

      const { error: rpcErr } = await supabase.rpc("admin_save_tournament", {
        p_id: editingId as unknown as string,
        p_data: {
          title: title.trim(),
          slug: computedSlug,
          description: description.trim(),
          tournament_type: tournamentType,
          entry_fee: Math.trunc(Number(entryFee) || 0),
          prize_pool: Math.trunc(Number(prizePool) || 0),
          total_slots: Math.trunc(Number(totalSlots) || 64),
          map_name: mapName,
          match_type: matchType,
          season: season.trim() || "Season 1",
          status,
          registration_status: regStatus,
          manual_review: manualReview,
          is_featured: isFeatured,
          registration_opens_at: pktInputToIso(regOpensAt),
          registration_closes_at: pktInputToIso(regClosesAt),
          tournament_starts_at: pktInputToIso(startsAt),
          banner_url: uploadedBanner,
          rules: rules.trim(),
          prize_distribution: prizeDist,
        },
      });

      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }

      setMessage(editingId ? "Tournament updated." : "Tournament created.");
      if (bannerFile) setBannerUploadStatus("complete");
      resetForm();
      router.refresh();
    } catch {
      setBannerUploadStatus((status) => status === "uploading" ? "failed" : status);
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCancelTournament(id: string) {
    if (!confirm("Cancel this tournament and automatically refund all paid registrations?")) {
      return;
    }
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_cancel_tournament", {
        p_id: id,
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setMessage("Tournament cancelled and paid entries refunded.");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDistributePrize(e: React.FormEvent) {
    e.preventDefault();
    if (!payoutTournamentId || !payoutUserId) return;
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_distribute_prizes", {
        p_tournament_id: payoutTournamentId,
        p_payouts: [
          {
            user_id: payoutUserId,
            amount: Math.trunc(Number(payoutAmount)),
            rank_label: payoutRank.trim() || "Winner",
          },
        ],
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setMessage("Prize credited to winner's wallet and notification sent.");
      setPayoutAmount("");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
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

      {/* Create / Edit Form */}
      <form onSubmit={handleSave} className="arena-panel space-y-4 rounded p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold uppercase">
            {editingId ? "Edit Tournament" : "Create Tournament"}
          </h2>
          {editingId && (
            <Button type="button" variant="ghost" size="sm" onClick={resetForm}>
              Cancel Edit
            </Button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="t-title">Title *</Label>
            <Input
              id="t-title"
              required
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (!editingId) setSlug(slugify(e.target.value));
              }}
              placeholder="Pakistan Champions Cup S1"
            />
          </div>
          <div>
            <Label htmlFor="t-slug">URL Slug *</Label>
            <Input
              id="t-slug"
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="pakistan-champions-cup-s1"
            />
          </div>
        </div>

        <div>
          <Label htmlFor="t-desc">Description *</Label>
          <Textarea
            id="t-desc"
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Official 4-match Erangel + Miramar squad tournament..."
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <Label htmlFor="t-type">Format</Label>
            <Select
              id="t-type"
              value={tournamentType}
              onChange={(e) => setTournamentType(e.target.value as "solo" | "duo" | "squad")}
            >
              {TOURNAMENT_TYPES.map((tp) => (
                <option key={tp} value={tp}>
                  {tp.toUpperCase()}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="t-map">Map</Label>
            <Select id="t-map" value={mapName} onChange={(e) => setMapName(e.target.value)}>
              {PUBG_MAPS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="t-persp">Mode</Label>
            <Select
              id="t-persp"
              value={matchType}
              onChange={(e) => setMatchType(e.target.value as "TPP" | "FPP")}
            >
              {MATCH_PERSPECTIVES.map((mp) => (
                <option key={mp} value={mp}>
                  {mp}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="t-fee">Entry (PKR)</Label>
            <Input
              id="t-fee"
              type="number"
              min={0}
              value={entryFee}
              onChange={(e) => setEntryFee(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="t-prize">Prize Pool (PKR)</Label>
            <Input
              id="t-prize"
              type="number"
              min={0}
              value={prizePool}
              onChange={(e) => setPrizePool(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="t-slots">Total Player Slots</Label>
            <Input
              id="t-slots"
              type="number"
              min={1}
              value={totalSlots}
              onChange={(e) => setTotalSlots(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <LocalDateTimeInput id="t-ropen" label="Registration Opens (PKT)" value={regOpensAt} onChange={setRegOpensAt} />
          <LocalDateTimeInput id="t-rclose" label="Registration Closes (PKT)" value={regClosesAt} onChange={setRegClosesAt} />
          <LocalDateTimeInput id="t-start" label="Tournament Start Time (PKT)" value={startsAt} onChange={setStartsAt} />
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <Label htmlFor="t-status">Status</Label>
            <Select id="t-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="draft">Draft</option>
              <option value="published">Upcoming</option>
              <option value="registration_open">Registration Open</option>
              <option value="registration_closed">Registration Closed</option>
              <option value="ongoing">Live</option>
              <option value="completed">Completed</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="t-regst">Reg Switch</Label>
            <Select id="t-regst" value={regStatus} onChange={(e) => setRegStatus(e.target.value)}>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="t-season">Season</Label>
            <Input
              id="t-season"
              value={season}
              onChange={(e) => setSeason(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="t-banner">Banner Image (Optional)</Label>
            {bannerUploadStatus !== "idle" && <p role={bannerUploadStatus === "failed" ? "alert" : "status"} className="mb-1 text-xs text-arena-muted">{bannerUploadStatus === "uploading" ? "Uploading tournament banner…" : bannerUploadStatus === "uploaded" ? "Banner uploaded; saving tournament…" : bannerUploadStatus === "failed" ? "Banner upload failed. The selected file is retained; retry when ready." : "Tournament and banner saved."}</p>}
            <Input
              id="t-banner"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => { setBannerFile(e.target.files?.[0] ?? null); setBannerUploadStatus("idle"); }}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="t-rules">Tournament Rules</Label>
            <Textarea
              id="t-rules"
              rows={3}
              value={rules}
              onChange={(e) => setRules(e.target.value)}
              placeholder="No emulators. Screen recording mandatory for top 3..."
            />
          </div>
          <div>
            <Label htmlFor="t-prizedist">Prize Distribution (Rank:PKR per line)</Label>
            <Textarea
              id="t-prizedist"
              rows={3}
              value={prizeText}
              onChange={(e) => setPrizeText(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 text-xs">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={isFeatured}
              onChange={(e) => setIsFeatured(e.target.checked)}
            />
            Featured on Homepage
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={manualReview}
              onChange={(e) => setManualReview(e.target.checked)}
            />
            Require Manual Registration Approval
          </label>
        </div>

        <Button type="submit" variant="primary" size="lg" disabled={loading} loading={loading}>
          {loading ? "Saving..." : editingId ? "Update Tournament" : "Save Tournament"}
        </Button>
      </form>

      {/* Prize Distribution Form (when opened) */}
      {payoutTournamentId && (
        <form onSubmit={handleDistributePrize} className="arena-panel space-y-4 rounded border-brand/50 p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold uppercase text-brand">
              Distribute Prize Payout
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setPayoutTournamentId(null)}
            >
              Close
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="pw-user">Confirmed Winner / Captain</Label>
              <Select
                id="pw-user"
                required
                value={payoutUserId}
                onChange={(e) => setPayoutUserId(e.target.value)}
              >
                <option value="">Select participant...</option>
                {(confirmedByTournament[payoutTournamentId] ?? []).map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="pw-rank">Rank Label</Label>
              <Input
                id="pw-rank"
                required
                value={payoutRank}
                onChange={(e) => setPayoutRank(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="pw-amt">Prize Amount (PKR)</Label>
              <Input
                id="pw-amt"
                type="number"
                min={1}
                required
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
              />
            </div>
          </div>
          <Button type="submit" variant="primary" disabled={loading} loading={loading}>
            Credit Prize to Wallet
          </Button>
        </form>
      )}

      {/* Tournaments List */}
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-bold uppercase">
          All Tournaments ({tournaments.length})
        </h2>
        {tournaments.map((t) => (
          <div
            key={t.id}
            className="arena-panel flex flex-wrap items-center justify-between gap-4 rounded p-4"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={statusToTone(t.status)}>
                  {getTournamentStatusLabel(t.status)}
                </Badge>
                <span className="font-mono text-xs text-brand">
                  {t.tournament_type.toUpperCase()} · {t.map_name}
                </span>
                <span className="font-mono text-xs text-arena-muted">
                  {t.registered_slots}/{t.total_slots} slots
                </span>
              </div>
              <h3 className="mt-1 font-display text-xl font-bold uppercase">
                <Link href={`/tournaments/${t.slug}`} className="hover:text-brand">
                  {t.title}
                </Link>
              </h3>
              <p className="text-xs text-arena-muted">
                Entry: {formatPkr(t.entry_fee)} · Prize: {formatPkr(t.prize_pool)}
              </p>
              <p className="mt-1 text-xs text-arena-muted">
                Registration opens {formatDatePkt(t.registration_opens_at)} · closes{" "}
                {formatDatePkt(t.registration_closes_at)}
              </p>
              <p className="text-xs text-arena-muted">
                Tournament starts {formatDatePkt(t.tournament_starts_at)}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => loadForEdit(t)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setPayoutTournamentId(t.id);
                  setPayoutUserId(confirmedByTournament[t.id]?.[0]?.userId ?? "");
                }}
              >
                Distribute Prize
              </Button>
              <ManualTournamentCoins
                tournamentId={t.id}
                tournamentTitle={t.title}
                registrations={registrationsByTournament[t.id] ?? []}
                players={playersByTournament[t.id] ?? []}
                credits={manualCreditsByTournament[t.id] ?? []}
                walletBalances={walletBalancesByUser}
              />
              {t.status !== "cancelled" && (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => handleCancelTournament(t.id)}
                  disabled={loading} loading={loading}
                >
                  Cancel &amp; Refund
                </Button>
              )}
            </div>
            <TournamentSlotAdminPanel tournamentId={t.id} tournamentType={t.tournament_type} totalSlots={t.total_slots} registrations={slotRegistrationsByTournament[t.id] ?? []} />
          </div>
        ))}
      </section>
    </div>
  );
}
