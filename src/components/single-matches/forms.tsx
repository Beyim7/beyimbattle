import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { PUBG_MAPS } from "@/lib/utils";
import { actions, grid, heading, panel, type Match, type Run } from "./model";

const local = (instant?: string) =>
  instant
    ? new Date(Date.parse(instant) + 5 * 3600000).toISOString().slice(0, 16)
    : "";
const iso = (value: string) => new Date(value + ":00+05:00").toISOString();

export function MatchForm({
  match: m,
  run,
  close,
}: {
  match?: Match;
  run: Run;
  close: () => void;
}) {
  const [error, setError] = useState("");
  const [mode, setMode] = useState(m?.mode ?? "Solo");
  const locked = !!m?.hasEntries;
  // Keep one request identifier through transient errors and lost responses.
  const [creationToken] = useState(() =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
      v.toString(16).padStart(2, "0"),
    ).join(""),
  );
  return (
    <form
      className={
        panel +
        " [&_label]:min-w-0 [&_label]:space-y-1.5 [&_small]:block [&_small]:text-xs [&_small]:text-arena-muted"
      }
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const field = (name: string) => String(f.get(name) ?? "").trim();
        const starts = iso(field("starts")),
          deadline = iso(field("deadline") || field("starts"));
        if (
          Date.parse(starts) <= Date.now() ||
          deadline > starts ||
          ((!m || ["Draft", "Upcoming"].includes(m.status)) &&
            Date.parse(deadline) <= Date.now())
        )
          return setError(
            "Set a future start and close registration by the start time.",
          );
        if (field("title").length < 3 || !field("rules"))
          return setError(
            "Enter a title of at least three characters and match rules.",
          );
        setError("");
        if (
          await run(m ? "edit" : "create", {
            creationToken,
            title: field("title"),
            mode,
            map: field("map"),
            starts,
            deadline,
            capacity: Number(field("capacity")),
            fee: Number(field("fee")),
            budget: Number(field("budget")),
            rules: field("rules"),
            prizes: field("prizes"),
          })
        )
          close();
      }}
    >
      <h2 className={heading}>{m ? "Edit match" : "New Single Match"}</h2>
      <p className="text-arena-muted">
        {!m && "Save a private draft first. "}These details are for signed-in
        players. Public listings require separate approval. Enter room details
        only in Room management.
      </p>
      <h3 className="border-t border-arena-border pt-4 font-bold text-brand">
        Match details
      </h3>
      {locked && (
        <p>Mode and fee are fixed once registration history exists.</p>
      )}
      <label className="block">
        Match title
        <Input
          name="title"
          required
          minLength={3}
          maxLength={100}
          defaultValue={m?.title}
        />
      </label>
      <div className={grid}>
        <label>
          Mode
          <Select
            value={mode}
            disabled={locked}
            onChange={(e) => setMode(e.target.value as Match["mode"])}
          >
            {["Solo", "Duo", "Squad"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </label>
        <label>
          Map
          <Select name="map" defaultValue={m?.map}>
            {PUBG_MAPS.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </label>
        <label>
          Start date & time (PKT)
          <Input
            required
            type="datetime-local"
            name="starts"
            defaultValue={local(m?.starts)}
          />
        </label>
        <label>
          Registration deadline (PKT)
          <Input
            type="datetime-local"
            name="deadline"
            defaultValue={local(m?.deadline)}
          />
          <small>Leave blank to close at start.</small>
        </label>
      </div>
      <h3 className="border-t border-arena-border pt-4 font-bold text-brand">
        Slots &amp; costs
      </h3>
      <div className={grid}>
        <label>
          Total slots ({mode === "Solo" ? "players" : "teams"})
          <Input
            required
            type="number"
            name="capacity"
            min={m?.used || 1}
            max={100}
            defaultValue={m?.capacity}
          />
          <small>
            One slot per{" "}
            {mode === "Solo"
              ? "player"
              : mode === "Duo"
                ? "two-player team"
                : "four-player team"}
            . Pending entries reserve a slot.
          </small>
        </label>
        <label>
          Entry fee · Coins per {mode === "Solo" ? "player" : "team"}
          <Input
            readOnly={locked}
            required
            type="number"
            name="fee"
            min={0}
            max={1000000}
            defaultValue={m?.fee ?? 0}
          />
          <small>Paid entries need manual verification. No wallet debit.</small>
        </label>
      </div>
      <label className="block">
        Authorized total payout budget (Coins)
        <Input
          required
          type="number"
          name="budget"
          min={0}
          max={100000000}
          step={1}
          defaultValue={m?.budget}
        />
        <small>
          Enter zero for no payouts. Prize instructions cannot increase this
          limit.
        </small>
      </label>
      <h3 className="border-t border-arena-border pt-4 font-bold text-brand">
        Player information
      </h3>
      <label className="block">
        Entry instructions &amp; rules
        <Textarea
          required
          name="rules"
          rows={4}
          maxLength={4000}
          defaultValue={m?.rules}
          placeholder="Include entry instructions for paid matches."
        />
      </label>
      <label className="block">
        Player rewards (optional)
        <Textarea
          name="prizes"
          rows={2}
          maxLength={2000}
          defaultValue={m?.prizes}
          placeholder="Describe placements or kill rewards in your own words."
        />
      </label>
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      <div className={actions}>
        <Button type="submit">{m ? "Save changes" : "Save draft"}</Button>
        <Button variant="secondary" onClick={close}>
          Back
        </Button>
      </div>
    </form>
  );
}

type Placement = {
  entry: string;
  position: number;
  name: string;
  kills: number | null;
  coins: number;
};
export function Complete({ m, run }: { m: Match; run: Run }) {
  const [review, setReview] = useState<{
    results: Placement[];
    notes: string;
  } | null>(null);
  const [error, setError] = useState("");
  return (
    <section className={panel}>
      <h3 className={heading}>Complete match</h3>
      <p className="text-brand">Authorized limit · {m.budget} Coins</p>
      <p>
        Enter a position for each final result. First place is required.
        For teams, select the one player who receives that team’s prize. Names
        reflect registration time. Payment stays with that account.
      </p>
      <form
        hidden={!!review}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const results = m.entries
            .filter((x) => data.get("pos" + x.id))
            .map(({ id }) => ({
              entry: id,
              position: Number(data.get("pos" + id)),
              name: String(data.get("name" + id)),
              kills: data.get("kills" + id)
                ? Number(data.get("kills" + id))
                : null,
              coins: Number(data.get("coins" + id)),
            }))
            .sort((a, b) => a.position - b.position);
          if (
            results[0]?.position !== 1 ||
            new Set(results.map((x) => x.position)).size !== results.length
          )
            return setError("Use unique positions and include first place.");
          if (
            m.entries.some(
              (x) =>
                !data.get("pos" + x.id) &&
                (data.get("kills" + x.id) || Number(data.get("coins" + x.id))),
            )
          )
            return setError("Add a position for every prize or kill count.");
          if (
            results.some((r) => !r.name || r.position > m.used) ||
            results.reduce((sum, r) => sum + r.coins, 0) > m.budget
          )
            return setError(
              "Select recipients, check positions and keep total prizes within the authorized budget.",
            );
          setReview({ results, notes: String(data.get("notes")) });
          setError("");
        }}
      >
        {m.entries
          .filter((x) => !x.closed && x.confirmed)
          .map((x) => (
            <div key={x.id} className="my-4 border-t border-arena-border pt-3">
              <strong>{x.label}</strong>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                <label>
                  Position
                  <Input
                    name={"pos" + x.id}
                    type="number"
                    min={1}
                    max={m.used}
                  />
                </label>
                <label>
                  Winner username
                  <Select
                    name={"name" + x.id}
                    defaultValue={x.names.length > 1 ? "" : x.names[0]}
                  >
                    {x.names.length > 1 && (
                      <option value="">Select recipient</option>
                    )}
                    {x.names.map((n) => (
                      <option key={n} value={n}>
                        @{n}
                      </option>
                    ))}
                  </Select>
                </label>
                <label>
                  Kills (optional)
                  <Input
                    name={"kills" + x.id}
                    type="number"
                    min={0}
                    max={1000}
                  />
                </label>
                <label>
                  Prize (Coins)
                  <Input
                    required
                    name={"coins" + x.id}
                    type="number"
                    min={0}
                    max={1000000}
                    defaultValue={0}
                  />
                </label>
              </div>
            </div>
          ))}
        <label>
          Result notes
          <Textarea name="notes" maxLength={2000} />
        </label>
        {error && (
          <p className="text-red-300" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="mt-3">
          Review results
        </Button>
      </form>
      {review && (
        <div className="space-y-3">
          <h4 className="font-bold text-brand">Review · {m.title}</h4>
          <p>
            Total committed ·{" "}
            {review.results.reduce((sum, r) => sum + r.coins, 0)} of {m.budget}{" "}
            Coins
          </p>
          {review.results.map((r) => (
            <p key={r.entry}>
              #{r.position} · {m.entries.find((x) => x.id === r.entry)?.label} ·
              @{r.name} · {r.kills ?? "—"} kills · {r.coins} Coins
            </p>
          ))}
          <p className="whitespace-pre-wrap">{review.notes}</p>
          <p>
            Completing the match locks results and closes the room. Confirm payouts
            and publish to the public leaderboard separately in History.
          </p>
          <div className={actions}>
            <Button
              onClick={() =>
                run(
                  "complete",
                  { ...review, confirmed: true },
                  "Complete this match and lock prize allocations? The public leaderboard stays private.",
                )
              }
            >
              Complete match & confirm results
            </Button>
            <Button variant="secondary" onClick={() => setReview(null)}>
              Edit results
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
