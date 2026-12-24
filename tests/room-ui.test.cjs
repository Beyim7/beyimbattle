// Run via node --import tsx --test tests/room-ui.test.cjs (synthetic data only).
const test = require("node:test");
const assert = require("node:assert/strict");
global.React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { RoomNotificationLink } = require("../src/components/dashboard/room-notification-link");
const { MatchCredentialsCard } = require("../src/components/dashboard/match-credentials-card");
const { possibleInstants, localInput } = require("../src/lib/timezone");
const id = "00000000-0000-0000-0000-000000000017";
const match = { id, status: "scheduled", title: "Fixture", match_number: 17, map_name: "Erangel",
  scheduled_at: "2030-06-01T19:15:00Z", credentials_release_at: "2030-06-01T19:05:00Z" };
test("room notification targets the exact match, rejects external links and contains no secrets", () => {
  const link = matchId => renderToStaticMarkup(React.createElement(RoomNotificationLink, { matchId }));
  assert.ok(link(id).includes('href="/dashboard/tournaments#room-' + id + '"'));
  assert.equal(link(null), "");
  assert.equal(link("https://example.org"), "");
  const card = renderToStaticMarkup(React.createElement(MatchCredentialsCard, { match, result: null }));
  assert.ok(card.includes('id="room-' + id + '"'));
  assert.doesNotMatch(card + link(id), /ROOM ID:|PASSWORD:|room_password/i);
});
test("cancelled card offers no reveal action", () => {
  const card = renderToStaticMarkup(React.createElement(MatchCredentialsCard, {match:{...match,status:"cancelled"},result:null}));
  assert.doesNotMatch(card, /Reveal Room Credentials|Copy Password/);
});
test("PKT release inputs round-trip across UTC midnight", () => {
  assert.deepEqual(possibleInstants("2030-06-02T00:05","Asia/Karachi"),["2030-06-01T19:05:00.000Z"]);
  assert.equal(localInput(match.credentials_release_at,"Asia/Karachi"),"2030-06-02T00:05");
  assert.deepEqual(possibleInstants("2030-02-31T19:30","Asia/Karachi"),[]);
});
