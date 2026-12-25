import { failed } from "@/lib/query-status";
import { platformNotice } from "@/lib/platform-notice";
import { requireAdminContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SettingsAdminClient } from "@/components/admin/settings-admin-client";

export const metadata = {
  title: "Admin Payment & Site Settings",
};

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const viewer = await requireAdminContext();
  const supabase = await createClient();

  const [{ data: paymentJson, error: paymentError }, { data: platformSettings, error: platformError }] = await Promise.all([
    supabase.rpc("admin_get_payment_settings"),
    supabase.from("platform_settings").select("*").eq("id", true).single(),
  ]);

  if (failed("settings", platformError || paymentError)) throw new Error("Settings unavailable");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight">
          Payment &amp; Website Settings
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Configure Easypaisa/JazzCash receiving accounts and platform-wide announcements (Super Admin required for website settings).
        </p>
      </div>

      <SettingsAdminClient
        isSuperAdmin={viewer.isSuperAdmin}
        paymentSettings={(paymentJson ?? {}) as {
          easypaisa_title?: string | null;
          easypaisa_account?: string | null;
          jazzcash_title?: string | null;
          jazzcash_account?: string | null;
          min_deposit?: number;
          max_deposit?: number;
          min_withdrawal?: number;
          max_withdrawal?: number;
          deposits_enabled?: boolean;
          withdrawals_enabled?: boolean;
        }}
        platformSettings={platformSettings && {
          ...platformSettings,
          default_rules: platformNotice(platformSettings.default_rules),
        }}
      />
    </div>
  );
}
