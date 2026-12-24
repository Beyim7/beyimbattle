import assert from "node:assert/strict";
import test from "node:test";
import { epoch, formatInstant, localInput, notificationTime, possibleInstants, validZone } from "./timezone";
import { isValidMatchEventOrder, isValidTournamentEventOrder } from "./utils";

for (const [zone, winter, summer] of [
  ["Asia/Karachi","17:00","17:00"], ["Asia/Dubai","16:00","16:00"],
  ["Europe/London","12:00","13:00"], ["America/New_York","07:00","08:00"],
]) {
  test(zone + " winter and summer edit round trips", () => {
    for (const [date,clock] of [["2030-01-15",winter],["2030-07-15",summer]]) {
      const iso = date+"T12:00:00.000Z";
      const wall = date+"T"+clock;
      assert.equal(localInput(iso,zone),wall);
      assert.deepEqual(possibleInstants(wall,zone),[iso]);
      assert.equal(localInput(date+"T17:00:00+05:00",zone),wall);
      assert.match(formatInstant(iso,zone), /GMT/);
    }
  });
}

test("skip nonexistent local minutes and distinguish repeated minutes", () => {
  assert.deepEqual(possibleInstants("2026-03-08T02:30","America/New_York"),[]);
  assert.deepEqual(possibleInstants("2026-03-29T01:30","Europe/London"),[]);
  assert.deepEqual(possibleInstants("2026-10-25T01:30","Europe/London"),
    ["2026-10-25T00:30:00.000Z","2026-10-25T01:30:00.000Z"]);
  const [first,second] = possibleInstants("2026-11-01T01:30","America/New_York");
  assert.equal(epoch(second)-epoch(first),3600000);
  assert.ok(isValidTournamentEventOrder(first,second,second));
  assert.ok(isValidMatchEventOrder(second,first));
  assert.ok(!isValidMatchEventOrder(first,second));
  assert.ok(!isValidMatchEventOrder(second,"2026-11-01T01:30"));
});

test("invalid timezone defaults to UTC and unzoned inputs cannot be submitted",()=>{
  assert.equal(validZone("Invalid/Zone"),"UTC");
  assert.equal(formatInstant("2030-07-15T12:00Z",""),"2030-07-15 12:00 UTC");
  assert.equal(formatInstant("invalid","UTC"),"TBD");
  assert.ok(!isValidTournamentEventOrder("2030-01-01T09:00","2030-01-01T10:00Z","2030-01-01T12:00Z"));
});

test("match reminders use the event instant, legacy notices retain their PKT meaning",()=>{
  const iso="2030-01-01T20:15:00.000Z";
  const n={notification_type:"match.reminder",room_match_id:"fixture",
    room_event:"reminder:fixture:"+Date.parse(iso)/1000+".000000",message:"Your match starts at 01:15 PKT. Check Player Hub."};
  assert.equal(notificationTime(n)?.instant,iso);
  assert.equal(notificationTime({...n,room_match_id:"other"}),null);
  assert.equal(notificationTime({...n,notification_type:"match.credentials",
    message:"Room credentials for Fixture are scheduled for release at 2030-01-02 01:15 PKT."})?.instant,iso);
});
