"use client";
import { InboxTarget } from "./inbox-provider";
import { defaultInstant } from "@/lib/timezone";
import { LocalTime } from "@/components/ui/local-time";
import { parseTournamentAmounts } from "@/lib/validations";

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import Link from "@/components/ui/app-link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  formatPkr,
  isValidTournamentEventOrder,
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
import type { ManualCoinCreditHistory, ManualCoinPlayer, ManualCoinRegistration } from "@/components/admin/manual-tournament-coins";

const TournamentRooms = lazy(() => import("./room-management").then(m => ({ default: m.TournamentRooms })));
const TournamentSlotAdminPanel = lazy(() => import("./tournament-slot-admin-panel").then(m => ({ default: m.TournamentSlotAdminPanel })));
const ManualTournamentCoins = lazy(() => import("./manual-tournament-coins").then(m => ({ default: m.ManualTournamentCoins })));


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
  confirmedByTournament: Record<string, { userId: string; label: string; uid: string; username: string; name: string }[]>;
  slotRegistrationsByTournament: Record<string, { registrationId: string; label: string; registrationStatus: string; slotNumber: number | null }[]>;
  registrationsByTournament: Record<string, ManualCoinRegistration[]>;
  playersByTournament: Record<string, ManualCoinPlayer[]>;
  manualCreditsByTournament: Record<string, ManualCoinCreditHistory[]>;
  walletBalancesByUser: Record<string, number>;
}) {
  const supabase = createClient();
  const router = useRouter();

  const [editor, setEditor] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [panel, setPanel] = useState("");
  function canLeave() {
    return !loading && (!dirty || window.confirm("Discard unsaved tournament changes?"));
  }
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const link = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("a[href]") && !window.confirm("Discard unsaved tournament changes?")) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", link, true);
    return () => { window.removeEventListener("beforeunload", warn); document.removeEventListener("click", link, true); };
  }, [dirty]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [tournamentType, setTournamentType] = useState<"solo" | "duo" | "squad">("squad");
  const [entryFee, setEntryFee] = useState("0");
  const [prizePool, setPrizePool] = useState("0");
  const [totalSlots, setTotalSlots] = useState("64");
  const [mapName, setMapName] = useState("Erangel");
  const [matchType, setMatchType] = useState<"TPP" | "FPP">("TPP");
  const [season, setSeason] = useState("Season 1");
  const [status, setStatus] = useState("registration_open");
  const [regStatus, setRegStatus] = useState("open");
  const [manualReview, setManualReview] = useState(false);
  const [isFeatured, setIsFeatured] = useState(true);
  const [regOpensAt, setRegOpensAt] = useState(defaultInstant(0));
  const [regClosesAt, setRegClosesAt] = useState(defaultInstant(1440));
  const [startsAt, setStartsAt] = useState(defaultInstant(1560));
  const [rules, setRules] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerUploadStatus, setBannerUploadStatus] = useState<"idle" | "uploading" | "uploaded" | "failed" | "complete">("idle");
  const [manualSetup, setManualSetup] = useState(true);
  const [prizeText, setPrizeText] = useState("");

  // Prize payout modal state
  const [payoutTournamentId, setPayoutTournamentId] = useState<string | null>(null);
  const [payoutUserId, setPayoutUserId] = useState("");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutRank, setPayoutRank] = useState("1st Place");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const paying = useRef(false);
  const [fileKey, resetFile] = useState(0);
  function openPrize(id: string | null) {
    if (paying.current) return;
    setPayoutTournamentId(id);
    setPayoutUserId("");
    setPayoutAmount("");
    setPayoutRank("1st Place");
    setError("");
    setMessage("");
  }

  function loadForEdit(t: Tables<"tournaments">) {
    if (!canLeave()) return;
    resetForm();
    openPrize(null);
    setEditor(true);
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
    setRegOpensAt(t.registration_opens_at);
    setRegClosesAt(t.registration_closes_at);
    setStartsAt(t.tournament_starts_at);
    setRules(t.rules);
    setBannerUrl(t.banner_url ?? "");
    const pd = Array.isArray(t.prize_distribution)
      ? (t.prize_distribution as { rank: string; amount: number }[])
      : [];
    // A manual tournament uses the existing public rules and no ranked awards.
    setManualSetup(pd.length === 0);
    setPrizeText(pd.map((x) => `${x.rank}:${x.amount}`).join("\n"));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    setDirty(false);
    setEditor(false);
    resetFile(k => k + 1);
    setEditingId(null);
    setTitle("");
    setSlug("");
    setDescription("");
    setTournamentType("squad");
    setEntryFee("0");
    setPrizePool("0");
    setTotalSlots("64");
    setMapName("Erangel");
    setMatchType("TPP");
    setSeason("Season 1");
    setStatus("registration_open");
    setRegStatus("open");
    setManualReview(false);
    setIsFeatured(true);
    setRegOpensAt(defaultInstant(0));
    setRegClosesAt(defaultInstant(1440));
    setStartsAt(defaultInstant(1560));
    setRules("");
    setBannerUrl("");
    setBannerFile(null);
    setBannerUploadStatus("idle");
    setManualSetup(true);
    setPrizeText("");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (loading) return;
    if (title.trim().length < 3 || !description.trim()) return setError("Enter a title of at least three characters and a description.");
    const computedSlug = (slug.trim() || slugify(title)).toLowerCase();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(computedSlug)) return setError("Use lowercase letters, numbers and single hyphens for the URL.");
    const amounts = parseTournamentAmounts(entryFee, prizePool, totalSlots, manualSetup ? "" : prizeText);
    if (!amounts) {
      return setError(!manualSetup && parseTournamentAmounts(entryFee, prizePool, totalSlots, "")
        ? "Use one award per line, such as Winner:5000, or choose Manual Tournament Setup for free text."
        : "Enter whole PKR amounts of zero or more and a positive number of slots.");
    }
    if (!isValidTournamentEventOrder(regOpensAt, regClosesAt, startsAt)) {
      setError("Enter valid local dates and times in this order: registration opens, registration closes, then tournament starts. Registration may close at the start time.");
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
        setBannerUrl(uploadedBanner);
        setBannerFile(null);
        resetFile(k => k + 1);
        setBannerUploadStatus("uploaded");
      }

      const { error: rpcErr } = await supabase.rpc("admin_save_tournament", {
        p_id: editingId,
        p_data: {
          title: title.trim(),
          slug: computedSlug,
          description: description.trim(),
          tournament_type: tournamentType,
          ...amounts,
          map_name: mapName,
          match_type: matchType,
          season: season.trim() || "Season 1",
          status,
          registration_status: regStatus,
          manual_review: manualReview,
          is_featured: isFeatured,
          registration_opens_at: regOpensAt,
          registration_closes_at: regClosesAt,
          tournament_starts_at: startsAt,
          banner_url: uploadedBanner,
          rules: rules.trim(),
          scoring_rules: tournaments.find(t => t.id === editingId)?.scoring_rules,
        },
      });

      if (rpcErr) {
        console.error("Admin tournaments request failed", rpcErr.code);
        setError(rpcErr.code === "23505" ? "This URL is already taken. Choose another slug." :
          rpcErr.code === "23514" ? "Check capacity, prizes already paid and registration dates." :
          rpcErr.code === "42501" ? "Administrator verification required. Check your MFA session." :
          "Could not save. Check the current tournament before retrying.");
        return;
      }

      setMessage(editingId ? "Tournament updated." : "Tournament created.");
      if (bannerFile) setBannerUploadStatus("complete");
      resetForm();
      window.scrollTo({top:0}); router.refresh();
    } catch {
      setBannerUploadStatus((status) => status === "uploading" ? "failed" : status);
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCancelTournament(id: string) {
    if (loading || !confirm("Cancel " + tournaments.find(t => t.id === id)?.title + " and automatically refund all paid registrations?")) {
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
        console.error("Admin tournaments request failed", rpcErr.code);
        setError("Request failed. Check the latest records before retrying.");
        return;
      }
      if (editingId === id) resetForm();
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
    if (paying.current || !payoutTournamentId) return;
    const event = tournaments.find(t => t.id === payoutTournamentId);
    const winner = confirmedByTournament[payoutTournamentId]?.find(p => p.userId === payoutUserId);
    const amount = Number(payoutAmount);
    if (!event || !winner || !Number.isSafeInteger(amount) || amount <= 0 || amount > event.prize_pool || !payoutRank.trim()) {
      setError("Choose a confirmed player, enter a rank and a positive whole amount within the prize pool.");
      return;
    }
    if (!window.confirm([event.title, winner.label, payoutRank.trim(), formatPkr(amount)].join(" / "))) return;
    paying.current = true;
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
        console.error("Admin tournaments request failed", rpcErr.code);
        setError("Request failed. Check the latest records before retrying.");
        return;
      }
      setMessage("Prize credited to winner's wallet and notification sent.");
      setPayoutAmount("");
      setPayoutTournamentId(null);
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      paying.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      {!editor && <Button onClick={() => { resetForm(); openPrize(null); setEditor(true); }}>+ Create Tournament</Button>}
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
      {editor && <form onChangeCapture={() => setDirty(true)} onSubmit={handleSave} className="arena-panel space-y-5 rounded p-4 sm:p-6">
        <fieldset disabled={loading} className="min-w-0 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold uppercase">
            {editingId ? "Edit: " + tournaments.find(t => t.id === editingId)?.title : "Create Tournament"}
          </h2>
          {(
            <Button variant="ghost" size="sm" onClick={() => { if(canLeave()){resetForm();setError("");} }}>
              Cancel
            </Button>
          )}
        </div>

        <p className="text-sm text-arena-muted">* Required &middot; PUBG Mobile &middot; Times use your device time zone</p>
        <h3 className="border-t border-arena-border pt-4 font-bold text-brand">01 / Basic Information</h3>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="t-title">Tournament title *</Label>
            <Input
              id="t-title" minLength={3} maxLength={120}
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
            <Label htmlFor="t-slug">{editingId ? "URL slug *" : "URL slug (defaults to title)"}</Label>
            <Input
              id="t-slug" maxLength={140} required={!!editingId}
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="pakistan-champions-cup-s1"
            />
          </div>
        </div>

        <div>
          <Label htmlFor="t-desc">Description *</Label>
          <Textarea
            id="t-desc" maxLength={10000}
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Official 4-match Erangel + Miramar squad tournament..."
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="t-type">Format *</Label>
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
            <Label htmlFor="t-map">Map *</Label>
            <Select id="t-map" value={mapName} onChange={(e) => setMapName(e.target.value)}>
              {PUBG_MAPS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="t-persp">Match type *</Label>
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
            <Label htmlFor="t-fee">Entry fee (PKR) *</Label>
            <Input
              id="t-fee" required
              type="number"
              min={0}
              value={entryFee}
              onChange={(e) => setEntryFee(e.target.value)}
            />
          </div>
        </div>
        <h3 className="border-t border-arena-border pt-4 font-bold text-brand">02 / Prize &amp; Capacity</h3>
        <div>
          <Label htmlFor="t-setup">Tournament setup</Label>
          <Select id="t-setup" value={manualSetup ? "manual" : "ranked"} onChange={e => setManualSetup(e.target.value === "manual")}>
            <option value="manual">Manual Tournament Setup</option>
            <option value="ranked">Ranked prize list</option>
          </Select>
          {manualSetup && (
            <p className="mt-2 text-xs text-arena-muted">
              Use 0 for free entry or no PKR prize pool. Only the numeric fields set the fee and pool.
              Award Coins or pay prizes separately in Prize Distribution.
              {prizeText.trim() && <strong className="block text-brand">Saving in manual mode removes the ranked prize list.</strong>}
            </p>
          )}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="t-prize">Prize pool (PKR) *</Label>
            <Input
              id="t-prize" required
              type="number"
              min={0}
              value={prizePool}
              onChange={(e) => setPrizePool(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="t-slots">Total player slots *</Label>
            <Input
              id="t-slots" required max={10000}
              type="number"
              min={1}
              value={totalSlots}
              onChange={(e) => setTotalSlots(e.target.value)}
            />
          </div>
        </div>

          {!manualSetup && <div>
            <Label htmlFor="t-prizedist">Ranked prizes (one award per line)</Label>
            <Textarea
              id="t-prizedist" placeholder="Winner:5000"
              rows={3}
              value={prizeText}
              onChange={(e) => setPrizeText(e.target.value)}
            />
          </div>}
          <div>
            <Label htmlFor="t-rules">{manualSetup ? "Player instructions, rules and rewards" : "Tournament rules and prize description"}</Label>
            <p id="t-rules-help" className="mb-2 text-xs text-arena-muted">
              Public text only. Explain entry, kill rewards and how winners are paid. Keep room passwords private.
            </p>
            <Textarea
              id="t-rules" maxLength={12000} aria-describedby="t-rules-help"
              rows={manualSetup ? 7 : 3}
              value={rules}
              onChange={e => setRules(e.target.value)}
              placeholder={manualSetup ? "Giveaway Room\nFree Entry\n1 Kill = 50 Coins\n2 Kills = 100 Coins\n3 Kills = 150 Coins\nRewards are issued after results are verified." : "Include any payout conditions here."}
            />
          </div>
        <h3 className="border-t border-arena-border pt-4 font-bold text-brand">03 / Registration &amp; Schedule</h3>
        <div className="grid gap-4 lg:grid-cols-2">
          <LocalDateTimeInput id="t-ropen" label="Registration Opens *" value={regOpensAt} onChange={setRegOpensAt} />
          <LocalDateTimeInput id="t-rclose" label="Registration Closes *" value={regClosesAt} onChange={setRegClosesAt} />
          <LocalDateTimeInput id="t-start" label="Tournament Start Time *" value={startsAt} onChange={setStartsAt} />
        </div>

        <h3 className="border-t border-arena-border pt-4 font-bold text-brand">04 / Tournament Configuration</h3>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="t-status">Status *</Label>
            <Select id="t-status" value={status} onChange={(e) => { setStatus(e.target.value); setRegStatus(e.target.value === "registration_open" ? "open" : "closed"); }}>
              {status === "cancelled" && <option value="cancelled">Cancelled</option>}
              <option value="draft">Draft</option>
              <option value="published">Upcoming</option>
              <option value="registration_open">Registration Open</option>
              <option value="registration_closed">Registration Closed</option>
              <option value="ongoing">Live</option>
              <option value="completed">Completed</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="t-regst">Registration access *</Label>
            <Select id="t-regst" disabled={status !== "registration_open"} value={regStatus} onChange={(e) => setRegStatus(e.target.value)}>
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
            {bannerUrl && !bannerFile && <p className="text-xs text-brand">Saved banner retained unless replaced.</p>}
            {bannerUploadStatus !== "idle" && <p role={bannerUploadStatus === "failed" ? "alert" : "status"} className="mb-1 text-xs text-arena-muted">{bannerUploadStatus === "uploading" ? "Uploading tournament banner…" : bannerUploadStatus === "uploaded" ? "Banner uploaded; saving tournament…" : bannerUploadStatus === "failed" ? "Banner upload failed. The selected file is retained; retry when ready." : "Tournament and banner saved."}</p>}
            <Input
              id="t-banner"
              key={fileKey} type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => { setBannerFile(e.target.files?.[0] ?? null); setBannerUploadStatus("idle"); }}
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

        </fieldset>
        {error && <p className="text-sm text-red-300">{error}</p>}
        <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="primary" size="lg" disabled={loading} loading={loading}>
          {loading ? "Saving..." : editingId ? "Save Changes" : "Create Tournament"}
        </Button>
        <Button variant="secondary" onClick={() => { if(canLeave()){resetForm();setError("");} }}>Cancel</Button>
        </div>
      </form>}

      {/* Prize Distribution Form (when opened) */}
      {payoutTournamentId && (
        <form id="prize-form" onSubmit={handleDistributePrize} className="arena-panel space-y-4 rounded border-brand/50 p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold uppercase text-brand">
              Prize payout / {tournaments.find(t=>t.id===payoutTournamentId)?.title}
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => openPrize(null)}
            >
              Close
            </Button>
          </div>
          <fieldset disabled={loading} className="min-w-0">
            <legend className="mb-2 font-semibold">Confirmed player or team captain</legend>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {(confirmedByTournament[payoutTournamentId] ?? []).map((p) => (
                <label key={p.userId} className="flex cursor-pointer items-center gap-3 rounded border border-arena-border p-3 has-[:checked]:border-brand has-[:checked]:bg-brand/10">
                  <input type="radio" required name="winner" className="accent-brand" value={p.userId}
                    checked={payoutUserId === p.userId} onChange={() => setPayoutUserId(p.userId)} />
                  <span className="min-w-0 break-words">
                    <strong>{p.name}</strong> {p.username && <span className="text-brand">@{p.username}</span>}
                    <span className="block text-sm text-arena-muted">UID {p.uid} | {p.label}</span>
                  </span>
                </label>
              ))}
              {!confirmedByTournament[payoutTournamentId]?.length && <p>No confirmed participants yet.</p>}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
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
          <Button type="submit" variant="primary" disabled={loading || !payoutUserId} loading={loading}>
            Credit Prize to Wallet
          </Button>
        </form>
      )}

      {/* Tournaments List */}
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-bold uppercase">
          All Tournaments ({tournaments.length})
        </h2>
        {!tournaments.length && <p>No tournaments yet. Create your first tournament above.</p>}
        {tournaments.map((t) => (
          <div
            key={t.id}
            className="arena-panel min-w-0 space-y-4 rounded p-4 [overflow-wrap:anywhere] sm:p-5"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <InboxTarget kind="tournament" id={t.id} />
                <Badge tone={statusToTone(t.status)}>
                  {getTournamentStatusLabel(t.status)}
                </Badge>
                <span className="font-mono text-xs text-brand">
                  {t.tournament_type.toUpperCase()} · {t.map_name} / {t.match_type}
                </span>
                <span className="font-mono text-xs text-arena-muted">
                  {t.registered_slots}/{t.total_slots} player slots / {slotRegistrationsByTournament[t.id]?.length ?? 0} active registrations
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
                Registration opens <LocalTime value={t.registration_opens_at} /> · closes{" "}
                <LocalTime value={t.registration_closes_at} />
              </p>
              <p className="text-xs text-arena-muted">
                Tournament starts <LocalTime value={t.tournament_starts_at} />
              </p>
            </div>

            <div className="event-tools flex flex-wrap gap-2 border-t border-arena-border pt-4">
              <Button size="sm" disabled={loading} onClick={() => loadForEdit(t)}>Edit Tournament</Button>
              {(["rooms","registrations","prize"] as const).map(action => {
                const key = action + t.id;
                return <Button key={action} size="sm" disabled={loading} aria-expanded={panel === key}
                  variant={panel === key ? "primary" : "secondary"}
                  onClick={() => {
                    setPanel(panel === key ? "" : key);
                    openPrize(null);
                  }}>
                  {{rooms:"Manage Rooms", registrations:"Manage Registrations", prize:"Prize Distribution"}[action]}
                </Button>;
              })}
              {t.status !== "cancelled" && <Button size="sm" variant="danger" disabled={loading || (dirty && editingId === t.id)}
                onClick={() => handleCancelTournament(t.id)}>Cancel Tournament</Button>}
            </div>
            <Suspense fallback={<p role="status" className="py-3 text-sm text-arena-muted">Loading tools...</p>}>
              {panel === "rooms"+t.id && <TournamentRooms tournamentId={t.id} parentStatus={t.status} />}
              {panel === "registrations"+t.id && <div className="space-y-3">
                <Link className="inline-block text-sm font-bold text-brand underline" href={"/admin/registrations?tournament="+t.id}>Review registrations for {t.title} &rarr;</Link>
                <TournamentSlotAdminPanel tournamentId={t.id} tournamentType={t.tournament_type} totalSlots={t.total_slots} registrations={slotRegistrationsByTournament[t.id] ?? []} />
              </div>}
              {panel === "prize"+t.id && <div className="space-y-3">
                <Button size="sm" onClick={() => { openPrize(t.id); requestAnimationFrame(() => document.getElementById("prize-form")?.scrollIntoView({block:"center"})); }}>Distribute Prize</Button>
                <ManualTournamentCoins
                  tournamentId={t.id}
                  tournamentTitle={t.title}
                  registrations={registrationsByTournament[t.id] ?? []}
                  players={playersByTournament[t.id] ?? []}
                  credits={manualCreditsByTournament[t.id] ?? []}
                  walletBalances={walletBalancesByUser}
                />
              </div>}
            </Suspense>
          </div>
        ))}
      </section>
    </div>
  );
}
