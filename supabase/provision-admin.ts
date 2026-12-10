
import { createClient } from "@supabase/supabase-js";
import * as fs from "node:fs";
import * as path from "node:path";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");

  if (!fs.existsSync(envPath)) {
    throw new Error(".env.local not found");
  }

  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;

    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();

    if (!process.env[key]) process.env[key] = value;
  }
}

async function main() {
  loadEnvLocal();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secret) {
    throw new Error("Supabase URL or secret key is missing");
  }

  const supabase = createClient(url, secret, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const userId = "c1180f57-04e9-4760-b0bb-85022f5698e6";

  console.log("Provisioning super_admin role...");

  const { error } = await supabase.rpc("provision_user_role", {
    target_user_id: userId,
    target_role: "super_admin",
  });

  if (error) {
    throw new Error(`Provisioning failed: ${error.message}`);
  }

  console.log("SUCCESS: Super admin role provisioned.");
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
