"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Gamepad2, RefreshCw } from "lucide-react";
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
  return (
    <section className={panel}>
      <h3 className={heading}>
        Room {admin ? "management" : ""} ·{" "}
        <span className="text-brand">{m.room}</span>
      </h3>
      {admin && (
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
          <p>
            Prepare the room in PUBG Mobile. Keep credentials out of the public
            rules.
          </p>
          <div className={grid}>
            <label>
              Room ID
              <Input name="code" required pattern="\S+" maxLength={64} />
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
          <Button type="submit" variant="secondary">
            {m.room === "Not Created" ? "Save room" : "Replace credentials"}
          </Button>
        </form>
      )}
      <div className={actions}>
        {admin && m.room === "Ready" && (
          <Button
            onClick={() =>
              run("show", {}, "Publish this room to confirmed players?")
            }
          >
            Publish credentials
          </Button>
        )}
        {admin && m.room === "Published" && (
          <Button variant="danger" onClick={() => run("hide")}>
            Hide room
          </Button>
        )}
        {m.room !== "Not Created" && (admin || m.room === "Published") && (
          <Button
            variant="secondary"
            loading={loading}
            onClick={() => (credentials ? setCredentials(null) : reveal())}
          >
            {credentials ? "Conceal" : "View credentials"}
          </Button>
        )}
      </div>
      {credentials && (
        <div className="space-y-2 rounded bg-arena-bg p-3">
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
    <section className="space-y-4">
      <h3 className={heading}>Registrations · {m.used} active</h3>
      <p className="text-arena-muted">
        Names are recorded at registration. Verify external payments against the
        original provider record.
      </p>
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
            className="space-y-3 border-b border-arena-border pb-4"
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
    <>
      <div className={actions}>
        {stage !== "Live" && (
          <Button variant="secondary" onClick={edit}>
            Edit details
          </Button>
        )}
        {stage === "Draft" && (
          <Button onClick={() => run("publish")}>Publish match</Button>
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
            <Button variant="secondary" onClick={() => run("unpublish")}>
              Unpublish
            </Button>
          ))}
        {stage === "Room Published" && (
          <Button disabled={!started} onClick={() => run("live")}>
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
      <Decisions m={m} run={run} />
      {stage === "Live" && <Complete m={m} run={run} />}
    </>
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

export function SingleMatches({ admin }: { admin: boolean }) {
  const [board, setBoard] = useState<Board>();
  const [selected, select] = useState("");
  const [editing, edit] = useState(false);
  const [history, setHistory] = useState(false);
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
    if (initialized) void load();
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
      const { error } =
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
        create: "Draft saved.",
        join: match?.fee
          ? "Slot reserved for review."
          : "Registration confirmed.",
        complete: "Results published. Confirm any payouts in History.",
        cancel: "Match cancelled.",
        pay: "Prize credited and recorded.",
        save_room: "Room saved.",
        confirm: "External fee verified. No wallet debit.",
        settle: "Settlement recorded. No money was moved.",
        withdraw:
          "Entry withdrawn. Check your registration history for fee status.",
      };
      feedback(messages[action] ?? "Match updated.");
      if (["cancel", "complete"].includes(action)) select("");
      await load(
        ["cancel", "complete", "create"].includes(action)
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
          <h1 className="font-display text-3xl font-black uppercase">
            Single Matches
          </h1>
        </div>
        <div className={actions}>
          <Button
            disabled={busy || reading}
            variant="secondary"
            onClick={() => {
              reset();
              if (initialized) void load();
              else setInitialized(true);
            }}
          >
            <RefreshCw size={15} /> Refresh
          </Button>
          {admin && board && !editing && !history && (
            <Button
              disabled={busy || reading}
              onClick={() => {
                reset();
                edit(true);
              }}
            >
              Create match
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
            <article className={panel}>
              <div className="font-mono text-xs uppercase tracking-wide text-brand">
                {match.status} · {match.map} / {match.mode}
              </div>
              <h2 className="font-display text-2xl font-bold">{match.title}</h2>
              <div className={grid}>
                <p>Starts · {formatInstant(match.starts, deviceZone())}</p>
                <p>Deadline · {formatInstant(match.deadline, deviceZone())}</p>
                <p>
                  {match.used} / {match.capacity}{" "}
                  {match.mode === "Solo" ? "players" : "teams"}
                </p>
                <p>
                  {match.fee
                    ? match.fee +
                      " Coins per " +
                      (match.mode === "Solo" ? "player" : "team")
                    : "Free entry"}
                </p>
              </div>
              <h3 className={heading}>Match rules</h3>
              <p className="whitespace-pre-wrap">{match.rules}</p>
              {match.prizes && (
                <>
                  <h3 className={heading}>Prize information</h3>
                  <p className="whitespace-pre-wrap">{match.prizes}</p>
                </>
              )}
              {!admin && !history && (
                <Registration m={match} teams={board!.teams} run={run} />
              )}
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
            {history && admin && <Decisions m={match} run={run} />}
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
          </div>
        ) : (
          <>
            <div className={actions}>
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
              <p className={panel}>
                No {history ? "past" : "active"} matches here.
              </p>
            )}
            <div className={grid}>
              {board?.matches.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => {
                    reset();
                    void load(m.id);
                  }}
                  className={
                    panel +
                    " min-w-0 text-left transition-colors hover:border-brand focus-visible:outline-brand"
                  }
                >
                  <span className="flex items-center justify-between gap-2 font-mono text-xs uppercase text-brand">
                    <Gamepad2 size={20} />
                    {m.status}
                  </span>
                  <span className="block font-display text-xl font-bold">
                    {m.title}
                  </span>
                  <span className="block">
                    {m.mode} · {m.map} ·{" "}
                    {m.fee ? m.fee + " Coins" : "Free entry"}
                  </span>
                  <span className="block text-arena-muted">
                    {formatInstant(m.starts, deviceZone())}
                  </span>
                  <span className="flex flex-wrap justify-between gap-2 border-t border-arena-border pt-3">
                    <span>
                      {m.used}/{m.capacity}{" "}
                      {m.mode === "Solo" ? "players" : "teams"}
                    </span>
                    <strong className="text-brand">
                      {!admin && m.mine && !history ? m.mine : "Details"} →
                    </strong>
                  </span>
                </button>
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
