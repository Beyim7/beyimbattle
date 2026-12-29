"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { signalListingChange } from "./model";
import { Badge } from "@/components/ui/badge";
import { cardStyle, EntryFee, MatchCard, Slots } from "./match-card";
import {
  CalendarClock,
  Crosshair,
  KeyRound,
  Plus,
  RefreshCw,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { deviceZone, formatInstant } from "@/lib/timezone";
import {
  actions,
  grid,
  heading,
  panel,
  type Board,
  type Match,
  type Run,
} from "./model";
import { Complete, MatchForm } from "./forms";
import { ResultPublication } from "./result-publication";

function useReached(instant: string) {
  const [now, setNow] = useState(Date.now);
  const target = Date.parse(instant);
  useEffect(() => {
    if (now >= target) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.min(Math.max(1, target - Date.now()), 86400000),
    );
    return () => clearTimeout(timer);
  }, [target, now]);
  return now >= target;
}

function Room({ m, admin, run }: { m: Match; admin: boolean; run: Run }) {
  const saved = m.room !== "Not Created";
  const published = m.room === "Published";
  const [editing, edit] = useState(!saved);
  const held = m.used - m.confirmed;
  const [credentials, setCredentials] = useState<{
    code: string;
    password: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const editor = useRef<HTMLFormElement>(null);
  useEffect(() => {
    function clear() {
      generation.current++;
      editor.current?.reset();
      setCredentials(null);
      setLoading(false);
    }
    window.addEventListener("pagehide", clear);
    document.addEventListener("visibilitychange", clear);
    const { data } = createClient().auth.onAuthStateChange((event) => {
      if (event !== "INITIAL_SESSION") clear();
    });
    return () => {
      clear();
      data.subscription.unsubscribe();
      window.removeEventListener("pagehide", clear);
      document.removeEventListener("visibilitychange", clear);
    };
  }, []);
  useEffect(() => {
    if (!credentials) return;
    const token = generation.current;
    let checking = false;
    const conceal = () => {
      if (token === generation.current) {
        generation.current++;
        setCredentials(null);
      }
    };
    const timer = setTimeout(conceal, 15000);
    // Revalidate only during a reveal. The check returns no room secrets.
    const interval = setInterval(async () => {
      if (checking || document.hidden) {
        conceal();
        return;
      }
      checking = true;
      try {
        const { data, error } = await createClient().rpc("single_match_room", {
          p_event: m.id,
          p_revision: m.revision,
          p_check: true,
        });
        if (error || !(data as { authorized?: boolean } | null)?.authorized)
          conceal();
      } catch {
        conceal();
      } finally {
        checking = false;
      }
    }, 3000);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [credentials, m.id, m.revision]);
  async function reveal() {
    const token = ++generation.current;
    const requested = Date.now();
    setFailed(false);
    setLoading(true);
    try {
      const { data, error } = await createClient().rpc("single_match_room", {
        p_event: m.id,
        p_revision: m.revision,
      });
      if (token !== generation.current || document.hidden) return;
      if (error || !data || Date.now() - requested > 5000) throw Error();
      setCredentials(data as { code: string; password: string });
    } catch {
      if (token === generation.current) setFailed(true);
    } finally {
      if (token === generation.current) setLoading(false);
    }
  }
  const state = !saved
    ? "Draft"
    : published
      ? "Published"
      : m.revoked
        ? "Revoked"
        : "Ready";
  function conceal() {
    generation.current++;
    setCredentials(null);
    setLoading(false);
    setFailed(false);
  }
  return (
    <section className={panel} id="single-room">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={heading + " flex items-center gap-2"}>
          <KeyRound size={18} className="text-brand" aria-hidden />
          {admin ? "Room management" : "Private room"}
        </h3>
        <Badge tone={published ? "brand" : "neutral"}>
          {admin || published ? state : "Not published"}
        </Badge>
      </div>
      <p className="text-arena-muted">
        {admin
          ? published
            ? "Confirmed players can view this room. Replacing details updates access immediately."
            : m.revoked
              ? "Player access revoked. Change the password in PUBG Mobile and save it here before sharing again."
              : saved
                ? "Only administrators can preview these details until you publish."
                : "Create the room in PUBG Mobile first. Saving keeps the details private."
          : published
            ? "Only share these details with your registered roster."
            : "Your slot is confirmed. Refresh here when the room is published."}
      </p>
      {admin && editing && (
        <form
          ref={editor}
          autoComplete="off"
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            if (
              await run(
                "save_room",
                {
                  code: String(data.get("code")),
                  password: String(data.get("secret")),
                },
                m.room === "Published"
                  ? "Replace published credentials and notify confirmed players?"
                  : undefined,
              )
            )
              form.reset();
          }}
        >
          {saved && (
            <p>
              Enter both values. The current room stays{" "}
              {published ? "published" : "private"} until you save.
            </p>
          )}
          <div className={grid}>
            <label>
              Room ID
              <Input
                name="code"
                required
                spellCheck={false}
                pattern="\S+"
                maxLength={64}
                placeholder="Room ID from PUBG Mobile"
              />
            </label>
            <label>
              Room password
              <Input
                name="secret"
                required
                pattern="\S+"
                type="password"
                autoComplete="new-password"
                maxLength={64}
              />
            </label>
          </div>
          <div className={actions}>
            <Button type="submit">
              {saved ? "Replace credentials" : "Save room"}
            </Button>
            {saved && (
              <Button variant="secondary" onClick={() => edit(false)}>
                Discard changes
              </Button>
            )}
          </div>
        </form>
      )}
      {saved && (admin || published) && (!admin || !editing) && (
        <div className={actions}>
          <Button
            variant="secondary"
            loading={loading}
            onClick={() => (credentials ? conceal() : reveal())}
          >
            {credentials
              ? "Conceal"
              : admin
                ? "Preview credentials"
                : "View credentials"}
          </Button>
          {admin && (
            <Button
              variant="secondary"
              onClick={() => {
                conceal();
                edit(true);
              }}
            >
              Edit credentials
            </Button>
          )}
          {admin && !published && (
            <Button
              disabled={!m.confirmed || held > 0}
              onClick={() => {
                conceal();
                void run(
                  "show",
                  {},
                  "Publish the saved room for " +
                    m.title +
                    " to confirmed players and notify them?",
                );
              }}
            >
              Publish credentials
            </Button>
          )}
        </div>
      )}
      {admin && published && (
        <Button
          variant="danger"
          onClick={() => {
            conceal();
            void run(
              "hide",
              {},
              "Revoke access for " +
                m.title +
                "? Players may remember the password. Rotate it in PUBG Mobile.",
            );
          }}
        >
          Hide room · Revoke access
        </Button>
      )}
      {admin && !published && (held > 0 || !m.confirmed) && (
        <p className="text-sm text-amber-200">
          {held > 0
            ? "Resolve all pending entries before publishing."
            : "Confirm at least one registration before publishing."}
        </p>
      )}
      {credentials && (
        <div
          className="space-y-2 rounded border border-brand/30 bg-arena-bg p-4 font-mono"
          translate="no"
        >
          <p>
            Room ID · <strong>{credentials.code}</strong>
          </p>
          <p>
            Password · <strong>{credentials.password}</strong>
          </p>
          <small>Private · Conceals in 15 seconds</small>
        </div>
      )}
      {failed && <p role="alert">Room unavailable. Refresh to check access.</p>}
    </section>
  );
}

function Registration({
  m,
  teams,
  run,
}: {
  m: Match;
  teams: Board["teams"];
  run: Run;
}) {
  const size = m.mode === "Solo" ? 1 : m.mode === "Duo" ? 2 : 4;
  const expired = useReached(m.deadline);
  const options = teams.filter((t) => t.size === size);
  if (m.mine)
    return (
      <div className="space-y-3 text-brand">
        <p>
          {m.mine === "Pending"
            ? "Slot reserved · Awaiting manual fee verification"
            : "Registration confirmed"}
        </p>
        {m.mine === "Confirmed" && m.fee > 0 && (
          <p>Payment verified · {m.fee.toLocaleString("en-US")} Coins</p>
        )}
        {m.mine === "Confirmed" &&
          ["Upcoming", "Registration Closed"].includes(m.status) && (
            <p className="text-arena-muted">
              Return here for room details when the administrator publishes
              them.
            </p>
          )}
        {m.captainEntry && m.status === "Upcoming" && !expired && (
          <div>
            <Button
              variant="secondary"
              onClick={() =>
                run(
                  "withdraw",
                  { entry: m.captainEntry },
                  "Withdraw this entry and its roster? Verified fees need manual settlement. No automatic refund.",
                )
              }
            >
              Withdraw entry
            </Button>
          </div>
        )}
      </div>
    );
  if (m.status !== "Upcoming" || expired) return <p>Registration closed</p>;
  if (m.used >= m.capacity) return <p>Match full</p>;
  if (size > 1 && !options.length)
    return (
      <p>
        Only a leader with exactly {size} team members can register. Check Teams
        &amp; Invites.
      </p>
    );
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        void run(
          "join",
          { team: data.get("team")?.toString() ?? null },
          "Register " +
            (size === 1 ? "yourself" : "your current roster") +
            " for " +
            m.title +
            "? " +
            (m.fee
              ? m.fee +
                " Coins require manual verification. No automatic debit."
              : "Free entry."),
        );
      }}
    >
      {size > 1 && (
        <label>
          Your team
          <Select name="team" required>
            {options.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </label>
      )}
      {m.fee > 0 && (
        <p>
          Follow the entry instructions. Your slot is reserved pending Admin
          confirmation. No automatic debit.
        </p>
      )}
      <Button type="submit">Register {size === 1 ? "" : "team"}</Button>
    </form>
  );
}

function Decisions({ m, run }: { m: Match; run: Run }) {
  return (
    <section className={panel} id="single-entries">
      <h3 className={heading}>Registrations · {m.used} active</h3>
      {!m.entries.length ? (
        <p className="text-arena-muted">No registrations yet.</p>
      ) : (
        <p className="text-arena-muted">
          Names reflect the roster at registration.
          {m.fee > 0 &&
            " Verify payment against the original provider record before confirming."}
        </p>
      )}
      {m.entries.map((x) => {
        const pending =
          !x.closed &&
          !x.confirmed &&
          !["Cancelled", "Completed"].includes(m.status);
        const settle = x.settlement === "pending_review";
        const provider = x.review?.find(
          (r) => r.decision === "verified",
        )?.provider;
        return (
          <div
            key={x.id}
            className="space-y-3 border-t border-arena-border pt-4"
          >
            <strong>{x.label}</strong> ·{" "}
            {x.names.map((n) => "@" + n).join(", ")} ·{" "}
            {x.closed ??
              (x.confirmed ? "Confirmed" : pending ? "Pending" : "Unconfirmed")}
            {x.settlement && (
              <p className="text-brand">
                Manual fee · {x.settlement.replaceAll("_", " ")}
              </p>
            )}
            {x.review?.map((r) => (
              <p key={r.decision} className="text-xs text-arena-muted">
                {r.decision.replaceAll("_", " ")} ·{" "}
                {r.actor ? "@" + r.actor : "Former account"} ·{" "}
                {formatInstant(r.at, deviceZone())}
                {r.evidence &&
                  " · " +
                    r.amount +
                    " Coins · " +
                    r.provider +
                    " / " +
                    r.evidence}
              </p>
            ))}
            {(pending || settle) && (
              <form
                className="space-y-3"
                autoComplete="off"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const evidence = String(f.get("evidence")).trim();
                  const decision = String(f.get("decision"));
                  const method = String(provider || f.get("provider"));
                  if (settle)
                    await run(
                      "settle",
                      {
                        entry: x.id,
                        verified: true,
                        decision,
                        evidence,
                        provider: method,
                      },
                      "Record independently verified outcome for " +
                        x.label +
                        ": " +
                        decision.replaceAll("_", " ") +
                        " (" +
                        method +
                        " / " +
                        evidence +
                        ")? No money will be sent.",
                    );
                  else
                    await run(
                      "confirm",
                      {
                        entry: x.id,
                        amount: Number(f.get("amount")),
                        evidence,
                        provider: method,
                        verified: true,
                      },
                      "Confirm external payment of " +
                        m.fee +
                        " Coins for " +
                        x.label +
                        " (" +
                        method +
                        " / " +
                        evidence +
                        ")? No wallet change will be made.",
                    );
                }}
              >
                <div className={grid}>
                  {!settle && (
                    <label>
                      Payment provider
                      <Select required name="provider" defaultValue="">
                        <option value="">Choose provider</option>
                        <option value="easypaisa">Easypaisa</option>
                        <option value="jazzcash">JazzCash</option>
                      </Select>
                    </label>
                  )}
                  {settle ? (
                    <label>
                      Verified outcome
                      <Select name="decision" required defaultValue="">
                        <option value="">Choose after verification</option>
                        <option value="refunded_externally">
                          Refunded externally
                        </option>
                        <option value="retained">Retained</option>
                        <option value="resolved">Other resolution</option>
                      </Select>
                    </label>
                  ) : (
                    <label>
                      Verified amount ({m.fee} Coins)
                      <Input
                        name="amount"
                        type="number"
                        min={m.fee}
                        max={m.fee}
                        required
                      />
                    </label>
                  )}
                  <label>
                    {settle ? "Settlement" : "Payment"} reference
                    <Input
                      name="evidence"
                      required
                      pattern="[a-zA-Z0-9_\-]{4,100}"
                      maxLength={100}
                    />
                  </label>
                </div>
                <p className="text-xs text-arena-muted">
                  {settle
                    ? "Use a separate refund or resolution ID."
                    : "Use the original transaction ID. A wallet deposit cannot also pay an entry fee."}{" "}
                  Never enter names, phone numbers or account details.
                </p>
                <label className="flex items-center gap-2">
                  <input required type="checkbox" />I independently verified
                  this {settle ? "outcome" : "payment"}.
                </label>
                <div className={actions}>
                  <Button size="sm" type="submit">
                    {settle ? "Record settlement" : "Confirm fee"}
                  </Button>
                  {pending && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        run(
                          "decline",
                          { entry: x.id },
                          "Decline this entry and release the slot?",
                        )
                      }
                    >
                      Decline
                    </Button>
                  )}
                </div>
              </form>
            )}
          </div>
        );
      })}
    </section>
  );
}

function PublicListing({ m, run }: { m: Match; run: Run }) {
  const [title, setTitle] = useState(m.public_title ?? "");
  const [rewards, setRewards] = useState(m.public_rewards ?? "");
  const dirty =
    title !== (m.public_title ?? "") || rewards !== (m.public_rewards ?? "");
  return (
    <div className="space-y-3 border-b border-arena-border pb-5">
      <h3 className={heading}>Public listing</h3>
      <p className="text-arena-muted">
        {m.listing_approved
          ? "Visible to everyone. Saving edits removes this listing until approved again."
          : "Hidden from visitors. Save and review before approving."}{" "}
        Never include names, payment or room details.
      </p>
      <label className="block">
        Public title
        <Input
          name="publicTitle"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={100}
        />
      </label>
      <label className="block">
        Public reward summary (optional)
        <textarea
          name="publicRewards"
          className="block w-full rounded border border-arena-border bg-black/30 p-3"
          value={rewards}
          onChange={(e) => setRewards(e.target.value)}
          maxLength={500}
        />
      </label>
      {!dirty && m.public_title && (
        <div className="whitespace-pre-wrap break-words rounded bg-black/30 p-3">
          <strong>{title}</strong>
          <p>{rewards}</p>
        </div>
      )}
      <div className={actions}>
        <Button
          disabled={!dirty || title.trim().length < 3}
          onClick={() =>
            run(
              "listing_save",
              { title: title.trim(), rewards: rewards.trim() },
              m.listing_approved
                ? "Remove the public listing and save these edits for review?"
                : undefined,
            )
          }
        >
          Save listing
        </Button>
        {m.listing_approved ? (
          <Button
            onClick={() =>
              run(
                "listing_revoke",
                {},
                "Hide this listing from all visitors? Unsaved edits will be lost.",
              )
            }
          >
            Revoke listing
          </Button>
        ) : (
          <Button
            disabled={dirty || !m.public_title}
            onClick={() =>
              run(
                "listing_approve",
                { title, rewards, confirmed: true },
                "I have reviewed this exact title and reward summary. Publish them to everyone, including signed-out visitors?",
              )
            }
          >
            Approve listing
          </Button>
        )}
      </div>
    </div>
  );
}

function Management({
  m,
  run,
  edit,
}: {
  m: Match;
  run: Run;
  edit: () => void;
}) {
  const stage = m.status;
  const started = useReached(m.starts);
  return (
    <section className={panel}>
      {[
        "Upcoming",
        "Registration Closed",
        "Room Ready",
        "Room Published",
      ].includes(stage) && (
        <PublicListing key={m.id + ":" + m.revision} m={m} run={run} />
      )}
      <h3 className={heading}>Match controls</h3>
      <p className="text-arena-muted">
        {stage === "Draft"
          ? "Publish for signed-in players. The public listing requires separate approval."
          : stage === "Upcoming"
            ? "Close registration before setting up the private room."
            : stage === "Room Published"
              ? "Start the match at the scheduled time. Record results once play ends."
              : stage === "Live"
                ? "Review final standings below. Confirm payouts separately in History."
                : "Check registrations and prepare the room. Publish credentials to unlock the live match."}
      </p>
      <div className={actions}>
        {stage !== "Live" && (
          <Button variant="secondary" onClick={edit}>
            Edit details
          </Button>
        )}
        {stage === "Draft" && (
          <Button
            onClick={() =>
              run(
                "publish",
                {},
                "List " +
                  m.title +
                  " for signed-in players and open registration? Public listing approval is separate.",
              )
            }
          >
            Publish match
          </Button>
        )}
        {stage === "Upcoming" && (
          <Button
            onClick={() =>
              run("close", {}, "Close registration for this match?")
            }
          >
            Close registration
          </Button>
        )}
        {["Upcoming", "Registration Closed"].includes(stage) &&
          (m.hasEntries ? (
            <p className="text-xs text-arena-muted">
              Registration history prevents unpublishing, even after withdrawal
              or decline.
            </p>
          ) : (
            <Button
              variant="secondary"
              onClick={() =>
                run(
                  "unpublish",
                  {},
                  "Remove this match from public listings and return it to Draft?",
                )
              }
            >
              Unpublish
            </Button>
          ))}
        {stage === "Room Published" && (
          <Button
            disabled={!started}
            onClick={() =>
              run(
                "live",
                {},
                "Start " + m.title + "? Match details will be locked.",
              )
            }
          >
            {started ? "Go live" : "Go live at start time"}
          </Button>
        )}
        <Button
          variant="danger"
          onClick={() =>
            run(
              "cancel",
              {},
              "Cancel " +
                m.title +
                " permanently? Room access will end. Resolve any manually collected fees separately.",
            )
          }
        >
          Cancel match
        </Button>
      </div>
    </section>
  );
}

// A client-side invalidation key only. The RPC verifies the signed session,
// account, role and MFA. Never use the decoded claims to grant access.
function sessionKey(
  current: { user: { id: string }; access_token: string } | null,
) {
  if (!current) return null;
  try {
    const payload = current.access_token
      .split(".")[1]
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const { session_id: id, aal } = JSON.parse(atob(payload));
    if (
      current.user.id &&
      typeof id === "string" &&
      id &&
      typeof aal === "string"
    )
      return JSON.stringify([current.user.id, id, aal]);
  } catch {
    // An unreadable session must not keep the previous board visible.
  }
  return null;
}

function BoardCard({
  m,
  admin,
  history,
  open,
}: {
  m: Match;
  admin: boolean;
  history: boolean;
  open: () => void;
}) {
  const expired = useReached(m.deadline);
  return (
    <button type="button" className={cardStyle} onClick={open}>
      <MatchCard
        m={m}
        admin={admin}
        mine={history ? null : m.mine}
        expired={expired}
      />
    </button>
  );
}

export function SingleMatches({
  admin,
  initialMatch,
  initialHistory = false,
}: {
  admin: boolean;
  initialMatch?: string;
  initialHistory?: boolean;
}) {
  const linkedMatch = useRef(initialMatch);
  const top = useRef<HTMLHeadingElement>(null);
  const [board, setBoard] = useState<Board>();
  const [selected, select] = useState("");
  const [editing, edit] = useState(false);
  const [history, setHistory] = useState(admin && initialHistory);
  const [offset, page] = useState(0);
  const [message, feedback] = useState("");
  const [error, warn] = useState("");
  const [busy, setBusy] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [reading, setReading] = useState(true);
  const session = useRef(0);
  const lock = useRef(false);
  const sequence = useRef(0);
  const match = board?.matches.find((m) => m.id === selected);
  useEffect(() => {
    // Opening a card far down the schedule should start at the new view.
    if (top.current && top.current.getBoundingClientRect().top < 0) {
      top.current.scrollIntoView({ block: "start" });
    }
  }, [selected, editing, history, offset]);
  const load = useCallback(
    async (detail?: string) => {
      const seq = ++sequence.current;
      setReading(true);
      warn("");
      try {
        const { data, error } = await createClient().rpc("single_match_list", {
          p_admin: admin,
          p_history: history,
          p_offset: offset,
          p_detail: detail || undefined,
        });
        if (error?.code === "42501" && seq === sequence.current) {
          setBoard(undefined);
          warn(
            admin
              ? "Check your Admin session and MFA, then refresh."
              : "Sign in with an eligible Player account and a completed PUBG profile.",
          );
          return;
        }
        if (error || !data) throw Error();
        if (seq === sequence.current) {
          const next = data as unknown as Board;
          if (detail && !next.matches.some((m) => m.id === detail)) {
            select("");
            setBoard(undefined);
            warn("Match status changed. Refresh and check Active or History.");
          } else {
            setBoard(next);
            select(detail ?? "");
          }
        }
      } catch {
        if (seq === sequence.current) {
          setBoard(undefined);
          warn("Could not load matches. Check your session and refresh.");
        }
      } finally {
        if (seq === sequence.current) setReading(false);
      }
    },
    [admin, history, offset],
  );
  useEffect(() => {
    if (initialized) void load(linkedMatch.current);
  }, [initialized, load]);
  useEffect(() => {
    let identity: string | null = null;
    let waiting = true;
    let disposed = false;
    const invalidateRequests = () => {
      session.current++;
      sequence.current++;
    };
    const { data } = createClient().auth.onAuthStateChange((event, current) => {
      if (disposed) return;
      const next = sessionKey(current);
      // Supabase may restore or refresh a token before INITIAL_SESSION.
      // Subscribe first and let React start the read outside the auth callback.
      if (waiting && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED"))
        return;
      if (event === "INITIAL_SESSION") {
        if (!waiting) return;
        waiting = false;
        if (next) {
          identity = next;
          setInitialized(true);
          return;
        }
      }
      waiting = false;
      if (
        next &&
        next === identity &&
        (event === "SIGNED_IN" || event === "TOKEN_REFRESHED")
      )
        return;
      identity = next;
      // Drop privileged details and invalidate in-flight responses on account changes.
      invalidateRequests();
      setInitialized(false);
      setBoard(undefined);
      select("");
      edit(false);
      feedback("");
      setReading(false);
      warn(
        current
          ? "Session changed. Refresh to check access."
          : "Sign in again to continue.",
      );
    });
    return () => {
      disposed = true;
      invalidateRequests();
      data.subscription.unsubscribe();
    };
  }, []);
  const run: Run = async (action, data = {}, confirmation) => {
    if (
      lock.current ||
      reading ||
      (confirmation && !window.confirm(confirmation))
    )
      return false;
    const activeSession = session.current;
    lock.current = true;
    setBusy(true);
    feedback("");
    warn("");
    try {
      const client = createClient();
      const { error, data: result } =
        action === "join"
          ? await client.rpc("single_match_join", {
              p_event: selected,
              p_revision: match!.revision,
              p_team: typeof data.team === "string" ? data.team : undefined,
            })
          : action === "withdraw"
            ? await client.rpc("single_match_withdraw", {
                p_event: selected,
                p_entry: String(data.entry),
              })
            : action.startsWith("listing_")
              ? await client.rpc("single_match_listing_review", {
                  p_event: selected,
                  p_revision: match!.revision,
                  p_action: action,
                  p_data: data,
                })
              : await client.rpc("single_match_manage", {
                  p_action: action,
                  p_event: match?.id ?? null,
                  p_revision: match?.revision ?? 0,
                  p_data: data,
                });
      if (activeSession !== session.current) return false;
      if (error) {
        if (error.code === "42501") {
          sequence.current++;
          setBoard(undefined);
          select("");
          edit(false);
        }
        warn(
          error.code === "P0001"
            ? error.message
            : error.code === "42501"
              ? "Access denied. Check your account and MFA or ask another administrator to review your entry."
              : error.code === "55P03"
                ? "Another review is in progress. Refresh and check the outcome before retrying."
                : error.code === "23505"
                  ? action === "confirm" || action === "settle"
                    ? "This reference or decision is already recorded. Check deposits and match history."
                    : "Already recorded. Refresh to verify before retrying."
                  : error.code === "22003"
                    ? "Cannot credit this wallet safely. Review the amount and balance."
                    : "Request failed. Check the fields and refresh before retrying.",
        );
        return false;
      }
      const messages: Record<string, string> = {
        listing_save:
          "Listing saved privately. Review the text before approving.",
        listing_approve: "Public listing approved.",
        listing_revoke: "Public listing removed.",
        create: "Draft saved.",
        edit: "Match details saved.",
        close: "Registration closed. You can now prepare the room.",
        unpublish: "Returned to Draft. This match is no longer public.",
        live: "Match started. Enter results when play ends.",
        publish: "Published. Registration is open.",
        show: "Room published to confirmed players.",
        hide: "Room access revoked. Rotate the password in PUBG Mobile.",
        decline: "Entry declined. The slot is available again.",
        join: match?.fee
          ? "Slot reserved for review."
          : "Registration confirmed.",
        complete: "Results confirmed. Review payouts and public visibility separately in History.",
        cancel: "Match cancelled.",
        pay: "Prize credited and recorded.",
        save_room: "Room saved.",
        confirm: "External fee verified. No wallet debit.",
        settle: "Settlement recorded. No money was moved.",
        withdraw:
          "Entry withdrawn. Check your registration history for fee status.",
      };
      if (
        !["pay", "settle", "save_room", "show", "hide", "create"].includes(
          action,
        )
      )
        signalListingChange();
      feedback(messages[action] ?? "Match updated.");
      if (["cancel", "complete"].includes(action)) select("");
      // A later draft can be beyond the first page of the schedule.
      await load(
        action === "create" && typeof result === "string"
          ? result
          : ["cancel", "complete"].includes(action)
            ? undefined
            : selected,
      );
      return true;
    } catch {
      if (activeSession === session.current)
        warn("Connection interrupted. Refresh to verify before retrying.");
      return false;
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };
  function reset() {
    if (linkedMatch.current) {
      linkedMatch.current = undefined;
      const url = new URL(window.location.href);
      if (url.searchParams.has("match")) {
        url.searchParams.delete("match");
        window.history.replaceState(null, "", url);
      }
    }
    sequence.current++;
    edit(false);
    select("");
    feedback("");
    warn("");
  }
  function navigate(past: boolean, start = 0) {
    reset();
    setBoard(undefined);
    page(start);
    setHistory(past);
  }
  return (
    <div className="min-w-0 space-y-4 text-sm text-arena-text [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-1 font-mono text-xs uppercase tracking-widest text-brand">
            {admin ? "Match control" : "Player hub"}
          </p>
          <h1 ref={top} className="font-display text-3xl font-black uppercase">
            Single Matches
          </h1>
        </div>
        <div className={actions}>
          <Button
            aria-label="Refresh"
            className="max-sm:px-3"
            disabled={busy || reading}
            variant="secondary"
            onClick={() => {
              reset();
              if (initialized) void load();
              else setInitialized(true);
            }}
          >
            <RefreshCw
              size={16}
              aria-hidden
              className={reading ? "motion-safe:animate-spin" : ""}
            />{" "}
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          {admin && board && !editing && !history && !match && (
            <Button
              disabled={busy || reading}
              onClick={() => {
                reset();
                edit(true);
              }}
            >
              <Plus size={16} aria-hidden /> Create match
            </Button>
          )}
        </div>
      </div>
      {(message || error || busy || reading) && (
        <p
          role={error ? "alert" : "status"}
          className={
            "sticky top-16 z-10 rounded border border-arena-border bg-arena-bg p-3 " +
            (error ? "text-red-300" : "text-brand")
          }
        >
          {error || message || (busy ? "Saving…" : "Loading matches…")}
        </p>
      )}
      <fieldset
        disabled={busy || reading || !initialized}
        className="min-w-0 space-y-4"
      >
        {editing ? (
          <MatchForm match={match} run={run} close={() => edit(false)} />
        ) : match ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  reset();
                  void load();
                }}
              >
                ← All matches
              </Button>
              {admin && (
                <a
                  href="#single-entries"
                  className="inline-flex min-h-11 items-center text-xs font-bold text-brand hover:underline"
                >
                  Registrations ({match.used}) ↓
                </a>
              )}
              {!history &&
                (admin || match.mine === "Confirmed") &&
                !["Draft", "Upcoming"].includes(match.status) && (
                  <a
                    href="#single-room"
                    className="inline-flex min-h-11 items-center text-xs font-bold text-brand hover:underline"
                  >
                    Room ↓
                  </a>
                )}
            </div>
            <article className={panel}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand">
                  {match.mode} · {match.map}
                </Badge>
                <Badge>
                  {match.revoked && match.status === "Room Ready"
                    ? "Room revoked"
                    : match.status}
                </Badge>
              </div>
              <h2 className="font-display text-2xl font-black uppercase sm:text-3xl">
                {match.title}
              </h2>
              <div className="grid gap-4 border-y border-arena-border py-4 md:grid-cols-2">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-brand">
                    <CalendarClock size={16} aria-hidden />{" "}
                    {formatInstant(match.starts, deviceZone())}
                  </div>
                  <p className="text-xs text-arena-muted">
                    Registration deadline ·{" "}
                    {formatInstant(match.deadline, deviceZone())}
                  </p>
                  <p>
                    Entry fee ·{" "}
                    <strong>
                      <EntryFee m={match} />
                    </strong>
                  </p>
                </div>
                {!history ? (
                  <Slots m={match} />
                ) : (
                  <p>{match.confirmed} confirmed entries</p>
                )}
              </div>
              {!admin && !history && (
                <section className="space-y-3 rounded border border-brand/25 bg-brand/5 p-4">
                  <h3 className={heading}>Your registration</h3>
                  <Registration m={match} teams={board!.teams} run={run} />
                </section>
              )}
              <div className={grid}>
                <div>
                  <h3 className={heading}>Match rules</h3>
                  <p className="mt-2 whitespace-pre-wrap leading-relaxed">
                    {match.rules}
                  </p>
                </div>
                {match.prizes && (
                  <div>
                    <h3 className={heading + " flex items-center gap-2"}>
                      <Trophy size={16} className="text-brand" aria-hidden />{" "}
                      Prize information
                    </h3>
                    <p className="mt-2 whitespace-pre-wrap leading-relaxed">
                      {match.prizes}
                    </p>
                  </div>
                )}
              </div>
              {!admin && match.myHistory.length > 0 && (
                <section className="space-y-2">
                  <h3 className={heading}>Your registration history</h3>
                  {match.myHistory.map((x, i) => (
                    <p key={i}>
                      {formatInstant(x.at, deviceZone())} · {x.state}
                      {x.payment &&
                        " · Payment " + x.payment.replaceAll("_", " ")}
                    </p>
                  ))}
                </section>
              )}
              {admin && (
                <p className="text-brand">
                  Committed {match.results.reduce((n, r) => n + r.coins, 0)} of{" "}
                  {match.budget} Coins
                  {" · "}Credited{" "}
                  {match.results.reduce(
                    (n, r) => n + (r.paid ? r.coins : 0),
                    0,
                  )}{" "}
                  Coins
                </p>
              )}
            </article>
            {!history && admin && (
              <Management m={match} run={run} edit={() => edit(true)} />
            )}

            {!history &&
              (admin || match.mine === "Confirmed") &&
              !["Draft", "Upcoming"].includes(match.status) && (
                <Room
                  key={match.id + match.revision}
                  m={match}
                  admin={admin}
                  run={run}
                />
              )}
            {admin && match.status === "Live" && (
              <Complete m={match} run={run} />
            )}
            {history && match.status === "Completed" && (
              <section className={panel}>
                <h3 className={heading}>Final standings</h3>
                {match.results.map((r) => (
                  <div
                    key={r.position}
                    className="flex flex-wrap items-center justify-between gap-3 border-t border-arena-border pt-3"
                  >
                    <div>
                      <strong className="text-brand">#{r.position}</strong>{" "}
                      {match.mode !== "Solo" && r.label} @{r.name}
                      {r.mine && " (you)"}
                      {r.kills !== null && " · " + r.kills + " kills"}
                    </div>
                    <span>
                      {r.coins} Coins{" "}
                      {r.paid ? "· Paid" : r.coins ? "· Awaiting payout" : ""}
                    </span>
                    {admin && !r.paid && r.coins > 0 && (
                      <Button
                        size="sm"
                        onClick={() =>
                          run(
                            "pay",
                            { position: r.position, confirmed: true },
                            "Credit " +
                              r.coins +
                              " Coins to @" +
                              r.name +
                              " for " +
                              match.title +
                              "? This cannot be undone.",
                          )
                        }
                      >
                        Confirm payout
                      </Button>
                    )}
                  </div>
                ))}
                <p className="whitespace-pre-wrap">{match.notes}</p>
              </section>
            )}
            {admin && history && match.status === "Completed" && (
              <ResultPublication key={match.id + match.revision} match={match} />
            )}
            {admin && <Decisions m={match} run={run} />}
          </div>
        ) : (
          <>
            <div
              className="grid w-full grid-cols-2 gap-1 rounded border border-arena-border bg-arena-surface p-1 sm:max-w-sm"
              role="group"
              aria-label="Match period"
            >
              {["Active", "History"].map((s, i) => (
                <Button
                  key={s}
                  variant={history === !!i ? "primary" : "secondary"}
                  aria-pressed={history === !!i}
                  onClick={() => {
                    if (history !== !!i) navigate(!!i);
                  }}
                >
                  {s}
                </Button>
              ))}
            </div>
            {board && !board.matches.length && (
              <div className={panel + " arena-grid-bg py-10 text-center"}>
                <Crosshair className="mx-auto size-8 text-brand" aria-hidden />
                <p className={heading}>
                  No {history ? "past" : "active"} matches here.
                </p>
                <p className="text-arena-muted">
                  {history
                    ? "Completed and cancelled matches appear here."
                    : admin
                      ? "Create a draft to choose the map, schedule and slots."
                      : "Check back for new matches or open History for past results."}
                </p>
              </div>
            )}
            <div className={grid}>
              {board?.matches.map((m) => (
                <BoardCard
                  key={m.id}
                  m={m}
                  admin={admin}
                  history={history}
                  open={() => {
                    reset();
                    void load(m.id);
                  }}
                />
              ))}
            </div>
            <div className={actions}>
              {offset > 0 && (
                <Button
                  variant="secondary"
                  onClick={() => navigate(history, offset - 12)}
                >
                  Previous
                </Button>
              )}
              {board?.matches.length === 12 && (
                <Button
                  variant="secondary"
                  onClick={() => navigate(history, offset + 12)}
                >
                  Next
                </Button>
              )}
            </div>
          </>
        )}
      </fieldset>
    </div>
  );
}
