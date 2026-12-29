"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import type { ResultReview } from "@/types/database";
import { actions, heading, panel, type Match } from "./model";

export function ResultPublication({ match }: { match: Match }) {
  const [review, setReview] = useState<ResultReview | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run(action: "preview" | "save" | "approve" | "revoke") {
    if (busy) return;
    if (
      action === "approve" &&
      !window.confirm(
        "Publish this exact preview to everyone, including signed-out visitors? No funds will move.",
      )
    )
      return;
    if (
      action === "save" &&
      review?.published &&
      !window.confirm(
        "Saving this name removes the results from the public leaderboard until you approve them again. Continue?",
      )
    )
      return;
    setBusy(true);
    setFailed(false);
    try {
      const { data, error } = await createClient().rpc(
        "single_match_result_review",
        {
          p_event: match.id,
          p_revision: match.revision,
          p_action: action,
          p_data: {
            token: review?.token,
            name,
            confirmed: action === "approve",
            preview: review?.preview,
          },
        },
      );
      if (error || !data) throw new Error();
      setReview(data);
      setName(data.name);
    } catch {
      setFailed(true);
      setReview(null);
    } finally {
      setBusy(false);
    }
  }
  const preview = review?.preview;
  return (
    <section className={panel} aria-busy={busy}>
      <h3 className={heading}>Public leaderboard</h3>
      <p>
        Publishing only changes visibility. Settle prizes separately. A new
        payout removes publication until reviewed again.
      </p>
      {failed && (
        <p role="alert">
          Could not verify publication. Refresh the match and review again.
        </p>
      )}
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => run("preview")}
      >
        {busy ? "Checking…" : "Preview public results"}
      </Button>
      {review && preview && (
        <>
          <p role="status" className="font-semibold text-brand">
            {review.published ? "Public approval active" : "Private results"}
          </p>
          <label className="block">
            Public result name
            <Input
              placeholder="Leave blank for a generated name"
              value={name}
              maxLength={80}
              disabled={busy}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {name !== review.name && (
            <Button disabled={busy} onClick={() => run("save")}>
              Save name &amp; reset approval
            </Button>
          )}
          <div className="space-y-2 rounded border border-arena-border p-3 [overflow-wrap:anywhere]">
            <p className="arena-kicker">Public preview · saved name</p>
            <strong>
              {preview.name} · {preview.mode}
            </strong>
            {preview.completed && (
              <p>Completed {new Date(preview.completed).toLocaleString()}</p>
            )}
            {preview.rows.map((r) => (
              <p key={r.position}>
                #{r.position} · @{r.username} · {r.kills ?? "—"} kills ·{" "}
                {r.coins} Coins
              </p>
            ))}
            {!preview.rows.length && <p>No eligible placements to publish.</p>}
          </div>
          <p>
            Only public usernames and verified placements appear. Rankings and
            totals update across approved results.
          </p>
          <div className={actions}>
            {review.published ? (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => run("revoke")}
              >
                Revoke publication
              </Button>
            ) : (
              <Button
                disabled={busy || name !== review.name || !preview.rows.length}
                onClick={() => run("approve")}
              >
                Publish public results
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
