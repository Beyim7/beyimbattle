import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import webpush from "web-push";
import { authorized, deviceRequest, hook, pushMessage } from "./player-push";

const device = {
  action: "enable", endpoint: "https://fcm.googleapis.com/fcm/send/device-token",
  keys: { auth: randomBytes(16).toString("base64url"), p256dh: webpush.generateVAPIDKeys().publicKey }
};

test("push subscription rejects forged owner, untrusted endpoint and invalid keys", () => {
  assert.ok(deviceRequest.safeParse(device).success);
  assert.ok(!deviceRequest.safeParse({...device,user_id:randomUUID()}).success);
  assert.ok(!deviceRequest.safeParse({...device,keys:{...device.keys,p256dh:"A".repeat(87)}}).success);
  for (const endpoint of ["https://127.0.0.1/test", "https://fcm.googleapis.com.attacker.example/fcm/send/a",
    "https://push.apple.com@other.example/test","http://push.apple.com/test"]) {
    assert.ok(!deviceRequest.safeParse({...device,endpoint}).success);
  }
  for (const endpoint of ["https://web.push.apple.com/token","https://updates.push.services.mozilla.com/wpush/v2/test"]) {
    assert.ok(deviceRequest.safeParse({...device,endpoint}).success);
  }
});

test("only signed fresh wakeups qualify, never caller-supplied job or admin events", () => {
  const secret = randomBytes(32).toString("hex");
  const sign = (body: string) => createHmac("sha256",secret).update("player-push-v1\n"+body).digest("hex");
  const make = (offset=0) => JSON.stringify({action:"drain",nonce:randomUUID(),issued:Math.floor(Date.now()/1000)+offset});
  const raw = make();
  assert.ok(authorized(sign(raw),raw,secret));
  assert.ok(!authorized(null,raw,secret));
  assert.ok(!authorized(sign(raw),raw,undefined));
  assert.ok(!authorized(sign(raw),raw,secret.toUpperCase()));
  assert.ok(!authorized(sign(raw),make(),secret));
  for (const offset of [-65,65]) {
    const stale = make(offset);
    assert.ok(!authorized(sign(stale),stale,secret));
  }
  const event = {schema:"public",table:"player_push_jobs",type:"INSERT",record:{id:randomUUID()}};
  assert.ok(!hook.safeParse(event).success);
  assert.ok(!hook.safeParse({...event,table:"admin_inbox_events"}).success);
  assert.ok(!hook.safeParse({...event,type:"UPDATE"}).success);
});

test("push uses one generic inbox destination, with real offline encryption", () => {
  const room = randomUUID();
  for (const [type] of Object.entries({
    "wallet.deposit":"wallet", "wallet.withdrawal":"wallet","wallet.prize":"wallet",
    "tournament.registration":"tournaments","tournament.cancelled":"tournaments",
    "match.results":"tournaments","team.invitation":"teams","team.roster":"teams",
    "match.reminder":"tournaments#room-"+room,"match.credentials":"tournaments#room-"+room,
    "other.private":"notifications"
  })) {
    const message = pushMessage(randomUUID());
    assert.equal(message.path,"/dashboard/notifications");
    assert.equal(message.body,"You have a new notification.");
    assert.deepEqual(Object.keys(message).sort(),["body","job","path"]);
    assert.ok(!message.body.includes(room) && !message.body.includes(type));
    const details = webpush.generateRequestDetails(device, JSON.stringify(message), {
      vapidDetails: { subject:"mailto:test@example.org", ...webpush.generateVAPIDKeys() }
    });
    assert.equal(details.headers["Content-Encoding"],"aes128gcm");
    assert.ok(details.body && !details.body.includes(message.body));
  }
});
