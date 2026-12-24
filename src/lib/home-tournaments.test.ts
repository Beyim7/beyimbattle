import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../types/database";
import { homeCardStatus, homeSchedule, homeTournaments, publicTournamentQuery, registrationLabel, nextListingChange } from "./home-tournaments";

const now = "2026-12-23T12:00:00.000Z";
const lobby = {
  registration_opens_at: now, registration_closes_at: "2026-12-23T13:00:00Z",
  tournament_starts_at:"2026-12-23T14:00:00Z", registration_status:"open",
  status:"registration_open", tournament_type:"squad", registered_slots:60, total_slots:64
};

test("a registration prompt needs enough free places for a complete roster", () => {
  for (const [format,size] of [["solo",1],["duo",2],["squad",4]] as const) {
    const row = {...lobby,tournament_type:format,registered_slots:64-size};
    assert.equal(registrationLabel(row,Date.parse(now)),"registration_open");
    assert.equal(registrationLabel({...row,registered_slots:65-size},Date.parse(now)),"full");
    assert.equal(registrationLabel(row,Date.parse(lobby.registration_closes_at)),"registration_closed");
  }
});

test("refresh at the next open, close or start deadline without reloading past events", () => {
  assert.equal(nextListingChange([lobby],Date.parse(now)-1), Date.parse(now));
  assert.equal(nextListingChange([lobby],Date.parse(now)),Date.parse(lobby.registration_closes_at));
  assert.equal(nextListingChange([lobby],Date.parse(lobby.registration_closes_at)),Date.parse(lobby.tournament_starts_at));
  assert.equal(nextListingChange([lobby],Date.parse(lobby.tournament_starts_at)),null);
  assert.equal(nextListingChange([{...lobby,status:"ongoing"}],Date.parse(now)),null);
  assert.equal(nextListingChange([],Date.parse(now)),null);
});
const client = (requests: URL[], status = 200) => createClient<Database>("http://127.0.0.1:45922", "fixture", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: async input => {
    requests.push(new URL(String(input)));
    return Response.json(status === 200 ? [] : { code: "42501", message: "denied" },
      { status, headers: { "content-range": "*/0" } });
  } },
});

test("homepage sends a positive publication and time filter before pagination, even for featured rows", async () => {
  const requests: URL[] = [];
  const result = await homeTournaments(client(requests), now);
  assert.deepEqual(result.data, []);
  assert.equal(requests.length, 1);
  const query = requests[0].searchParams;
  assert.equal(query.get("order"), "is_featured.desc,tournament_starts_at.asc,id.asc");
  const filter = query.get("or") ?? "";
  const match = /^\(and\(status\.in\.\(([^)]+)\),tournament_starts_at\.gt\.([^)]+)\),and\(status\.eq\.([a-z_]+),tournament_starts_at\.lte\.([^)]+)\)\)$/.exec(filter);
  assert.ok(match);
  assert.equal(match[2], now);
  assert.equal(match[4], now);
  assert.deepEqual(match[1].split(","), ["published", "registration_open", "registration_closed"]);
  assert.equal(match[3], "ongoing");
  for (const hidden of ["draft", "completed", "cancelled", "expired", "unpublished", "unknown"]) {
    assert.ok(!filter.includes(hidden), hidden);
  }
});

test("registration badge respects the open flag and both time boundaries", () => {
  const t = {status:"registration_open", registration_status:"open",
    registration_opens_at:now, registration_closes_at:"2026-12-23T13:00:00Z"};
  assert.equal(homeCardStatus(t, Date.parse(now)-1), "published");
  assert.equal(homeCardStatus(t, Date.parse(now)), "registration_open");
  assert.equal(homeCardStatus(t, Date.parse(t.registration_closes_at)), "registration_closed");
  assert.equal(homeCardStatus({...t,registration_status:"closed"}, Date.parse(now)), "registration_closed");
  assert.equal(homeCardStatus({...t,status:"registration_closed"}, Date.parse(now)), "registration_closed");
});

test("schedule requests parent identifiers, live matches and non-expired scheduled matches", async () => {
  const requests: URL[] = [];
  await homeSchedule(client(requests), now);
  assert.ok(requests[0].searchParams.get("select")?.split(",").includes("tournament_id"));
  assert.equal(requests[0].searchParams.get("or"), `(status.eq.live,and(status.eq.scheduled,scheduled_at.gte.${now}))`);
});

test("a failed listing is distinguishable from an empty listing", async () => {
  await assert.rejects(homeTournaments(client([], 403), now));
});

test("public directory filters never replace the homepage eligibility predicate", async () => {
  const requests: URL[] = [];
  const db = client(requests);
  await homeTournaments(db, now);
  const base = requests[0].searchParams.get("or");
  for (const status of ["", "ongoing", "registration_open", "registration_closed", "published", "completed", "draft", "cancelled", "expired"]) {
    await publicTournamentQuery(db, now, status).ilike("title", "%fixture%").range(0, 11);
    const params = requests[requests.length - 1].searchParams;
    assert.equal(params.get("or"), base);
    if (["completed","draft","cancelled","expired"].includes(status)) assert.equal(params.get("id"), "is.null");
    if (status === "registration_open") assert.equal(params.get("registration_closes_at"), "gt." + now);
    if (status === "registration_closed") assert.ok(params.getAll("or")[1].includes("registration_closes_at.lte." + now));
    if (status === "ongoing") assert.equal(params.get("status"), "eq.ongoing");
  }
});
