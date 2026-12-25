import test from "node:test";
import assert from "node:assert/strict";
import { countsFor, describe, inboxFeed, sectionOf } from "./admin-inbox";

const id = "00000000-0000-4000-8000-000000000001";
const item = {
  id, revision: id, source_id: id, kind: "contact", section: "notifications",
  happened_at: "2026-12-25T13:45:12.123456+00:00", stage: "new",
  pending: true, unread: true, archived: false,
};
const snapshot = { items: [item], total: 1, badges: { notifications: { pending: 1, unread: 1 } } };

test("inbox accepts the JSONB response and rejects invalid routes, dates and counts", () => {
  assert.deepEqual(inboxFeed.parse(snapshot), snapshot);
  assert.equal(inboxFeed.safeParse({ ...snapshot, total: -1 }).success, false);
  for (const change of [{section:"../dashboard"}, {source_id:"?"}, {kind:"../"}, {happened_at:"bad"}]) {
    assert.equal(inboxFeed.safeParse({ ...snapshot, items: [{...item, ...change}] }).success, false);
  }
  assert.equal(inboxFeed.safeParse({ ...snapshot, badges:{other:{pending:0,unread:1}} }).success, false);
});

test("registration badges do not double-count the global inbox or clear pending work on read", () => {
  const badges = { registrations:{pending:1, unread:0}, tournaments:{pending:0, unread:1} };
  for (const path of ["/admin/tournaments", "/admin/inbox"])
    assert.deepEqual(countsFor(path,badges), {pending:1,unread:1});
  assert.deepEqual(countsFor("/admin/registrations",badges), {pending:1,unread:0});
  assert.equal(sectionOf("/admin/inbox"), "");
});

test("inbox opens each record in its section and keeps support links addressable", () => {
  const targets = {
    notifications:["contact","ticket"], finance:["deposit","withdrawal","transaction"],
    matches:["match"], users:["player","team"], registrations:["registration"], tournaments:["tournament"],
  };
  for (const [section,kinds] of Object.entries(targets)) for (const kind of kinds) {
    const record = inboxFeed.parse({...snapshot, items:[{...item, section, kind}]}).items[0];
    const focus = section==="notifications" ? "?" + kind + "=" + id : "";
    assert.equal(describe(record).href, "/admin/" + section + focus + "#inbox-" + kind + "-" + id);
  }
});
