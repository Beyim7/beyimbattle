// Run with node --import tsx --test. Stub just the server client in this test
// process. No browser cookies, credentials or remote data are involved.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const server = require.resolve("../src/lib/supabase/server");
const original = require(server);
let db;
require.cache[server].exports = { createClient: async () => db };
const { getViewerContext, requireAdminContext } = require("../src/lib/auth");
require.cache[server].exports = original;

function fixture(role, level) {
  const calls = { user: 0, aal: 0 };
  db = {
    auth: {
      async getUser() {
        calls.user++;
        return { data: { user: { id: "synthetic", factors: [
          { factor_type: "totp", status: "verified" },
          { factor_type: "totp", status: "unverified" },
          { factor_type: "phone", status: "verified" },
        ] } } };
      },
      mfa: {
        async getAuthenticatorAssuranceLevel() {
          calls.aal++;
          return level ? { data: { currentLevel: level, nextLevel: "aal2" } } : { error: { code: "unavailable" } };
        },
      },
    },
    from(table) {
      assert.ok(["profiles", "user_roles"].includes(table));
      return {
        select() { return this; },
        eq(field, id) {
          assert.equal(id, "synthetic");
          return table === "user_roles" ? { data: [{ role }] } : this;
        },
        maybeSingle() { return { data: { profile_complete: true } }; },
      };
    },
  };
  return calls;
}

test("one validated user read supplies only verified TOTP factors and still checks AAL", async () => {
  const calls = fixture("admin", "aal2");
  const viewer = await requireAdminContext();
  assert.equal(viewer.aal.verifiedTotpCount, 1);
  assert.equal(viewer.isAdmin, true);
  assert.deepEqual(calls, { user: 1, aal: 1 });
});

test("admin checks fail closed for missing assurance, AAL1 and non-admin users", async () => {
  fixture("super_admin", null);
  await assert.rejects(getViewerContext(), /Could not verify administrator MFA/);
  fixture("admin", "aal1");
  await assert.rejects(requireAdminContext(), e => e.digest.includes(";/admin/mfa;"));
  fixture("player", "aal2");
  await assert.rejects(requireAdminContext(), e => e.digest.includes(";/dashboard?error=unauthorized;"));
});
