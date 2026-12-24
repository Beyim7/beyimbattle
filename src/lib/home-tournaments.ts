import { navigationRead } from "./navigation-read";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { allRows } from "./pages";

// Publication is represented by status. is_featured affects ordering only.
// There is no end timestamp. Only an ongoing event can remain after its start.
export function publicTournamentQuery(db: SupabaseClient<Database>, now: string, status = "") {
  const query = db.from("tournaments")
    .select("id,slug,title,banner_url,season,tournament_type,map_name,match_type,status,tournament_starts_at,entry_fee,prize_pool,registered_slots,total_slots,registration_status,registration_opens_at,registration_closes_at", { count: "exact" })
    .or(`and(status.in.(published,registration_open,registration_closed),tournament_starts_at.gt.${now}),and(status.eq.ongoing,tournament_starts_at.lte.${now})`);
  // Narrow the eligible rows before pagination, using the same windows as the badges.
  switch (status) {
    case "ongoing": return query.eq("status", "ongoing");
    case "registration_open":
      return query.eq("status", "registration_open").eq("registration_status", "open")
        .lte("registration_opens_at", now).gt("registration_closes_at", now);
    case "registration_closed":
      return query.or(`status.eq.registration_closed,and(status.eq.registration_open,or(registration_status.eq.closed,registration_closes_at.lte.${now}))`);
    case "published":
      return query.or(`status.eq.published,and(status.eq.registration_open,registration_status.eq.open,registration_opens_at.gt.${now},registration_closes_at.gt.${now})`);
    case "": return query;
    default: return query.is("id", null); // obsolete links cannot request historical rows
  }
}

export function homeTournaments(db: SupabaseClient<Database>, now: string) {
  return allRows((from, to) => navigationRead(signal => publicTournamentQuery(db, now)
    .order("is_featured", { ascending: false }).order("tournament_starts_at").order("id")
    .range(from, to).abortSignal(signal)));
}

type Card = Pick<Database["public"]["Tables"]["tournaments"]["Row"],
  "status" | "registration_status" | "registration_opens_at" | "registration_closes_at">;

export function homeCardStatus(t: Card, now: number) {
  if (t.status !== "registration_open") return t.status;
  if (t.registration_status !== "open" || now >= Date.parse(t.registration_closes_at)) return "registration_closed";
  return now >= Date.parse(t.registration_opens_at) ? "registration_open" : "published";
}

type EventWindow = Card & { tournament_starts_at: string };

export function nextListingChange(rows: EventWindow[], now: number) {
  let next = Infinity;
  for (const row of rows) {
    if (row.status === "ongoing") continue;
    const start = Date.parse(row.tournament_starts_at);
    if (start > now) next = Math.min(next, start);
    if (row.status !== "registration_open" || row.registration_status !== "open") continue;
    for (const boundary of [row.registration_opens_at, row.registration_closes_at]) {
      const time = Date.parse(boundary);
      if (time > now) next = Math.min(next, time);
    }
  }
  return Number.isFinite(next) ? next : null;
}

export function rosterSize(format: string) {
  return format === "solo" ? 1 : format === "duo" ? 2 : 4;
}

export function registrationLabel(row: EventWindow & { tournament_type: string; registered_slots: number; total_slots: number }, now: number) {
  const status = homeCardStatus(row, now);
  if (status !== "registration_open") return status;
  if (now >= Date.parse(row.tournament_starts_at)) return "registration_closed";
  return row.total_slots - row.registered_slots < rosterSize(row.tournament_type) ? "full" : status;
}

export function homeSchedule(db: SupabaseClient<Database>, now: string) {
  // The public view also includes completed parents. Check their IDs against
  // the same eligible tournament set before taking the six visible matches.
  return allRows((from, to) => navigationRead(signal => db.from("public_match_schedule")
    .select("id,tournament_id,title,map_name,scheduled_at,status,match_number,tournament_title,tournament_slug", { count: "exact" })
    .or(`status.eq.live,and(status.eq.scheduled,scheduled_at.gte.${now})`)
    .order("scheduled_at").order("id").range(from, to).abortSignal(signal)));
}
