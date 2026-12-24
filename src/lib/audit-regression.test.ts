import { parseTournamentAmounts, paymentLimits, paymentInstructions, depositRequestSchema, withdrawalRequestSchema } from "./validations";
import test from "node:test";
import assert from "node:assert/strict";
import { authDestination } from "./auth-destination";
import { validateUploadedFile } from "./upload-validation";
import { requestError } from "./query-status";

test("login returns only to local routes and preserves search filters", () => {
  assert.equal(authDestination("/tournaments?q=solo"), "/tournaments?q=solo");
  for (const input of [null, [], "//example.org", "https://example.org", "/\\example.org", "/a/..//example.org", "/\t/example.org"]) {
    assert.equal(authDestination(input), "/dashboard");
  }
  assert.equal(authDestination(null, "/reset-password"), "/reset-password");
});

test("database failures do not disclose raw SQL or row contents", () => {
  const failure = { code: "42501", message: "private data" };
  assert.doesNotMatch(requestError(failure), /private data/);
});

test("receipt and image validation distinguish PDF, empty, invalid and oversized files", async () => {
  const pdf = new File(["%PDF-1.4 data"], "receipt.pdf");
  assert.equal((await validateUploadedFile(pdf, "receipt")).ok, true);
  assert.equal((await validateUploadedFile(pdf, "image")).ok, false);
  for (const content of ["", "plain text pretending to be PNG", new Uint8Array(5242881)]) {
    assert.equal((await validateUploadedFile(new File([content], "test.png"), "receipt")).ok, false);
  }
});

test("both wallet forms enforce whole PKR at both boundaries", () => {
  const common = { payment_method: "easypaisa", recipient_details: "test account", sender_reference: "test", transaction_reference: "test" };
  for (const schema of [depositRequestSchema, withdrawalRequestSchema]) {
    for (const amount of ["100", 100000]) assert.ok(schema.safeParse({ ...common, amount }).success);
    for (const amount of [99, 100001, 500.5, "", null]) assert.equal(schema.safeParse({ ...common, amount }).success, false);
  }
});
test("settings reject inverted ranges and preserve narrower payment limits", () => {
  const settings = { deposits_enabled: true, withdrawals_enabled: true, min_deposit: 1, max_deposit: 1000000, min_withdrawal: 250, max_withdrawal: 500 };
  const limits = paymentInstructions.parse(settings);
  assert.deepEqual([limits.min_deposit, limits.max_deposit, limits.min_withdrawal, limits.max_withdrawal], [100, 100000, 250, 500]);
  assert.equal(paymentLimits.safeParse(settings).success, false);
  assert.ok(paymentLimits.safeParse(limits).success);
  assert.equal(paymentLimits.safeParse({ ...limits, min_withdrawal: 501 }).success, false);
  assert.equal(paymentInstructions.safeParse({}).success, false);
});

test("tournament edits cannot silently replace blank amounts or malformed awards with zeros", () => {
  for (const bad of ["", "1.5", "-1", "9007199254740992"]) {
    assert.equal(parseTournamentAmounts("0", bad, "64", ""), null);
    assert.equal(parseTournamentAmounts("0", "100", "64", "First:" + bad), null);
  }
  assert.equal(parseTournamentAmounts("0", "100", "", ""), null);
  assert.deepEqual(parseTournamentAmounts("0", "100", "64", "First:40")?.prize_distribution, [{rank:"First",amount:40}]);
});
