"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import type { Tables } from "@/types/database";

export function SettingsAdminClient({
  isSuperAdmin,
  paymentSettings,
  platformSettings,
}: {
  isSuperAdmin: boolean;
  paymentSettings: {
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
  };
  platformSettings: Tables<"platform_settings"> | null;
}) {
  const supabase = createClient();
  const router = useRouter();

  // Payment settings
  const [epTitle, setEpTitle] = useState(paymentSettings.easypaisa_title ?? "");
  const [epAcc, setEpAcc] = useState(paymentSettings.easypaisa_account ?? "");
  const [jcTitle, setJcTitle] = useState(paymentSettings.jazzcash_title ?? "");
  const [jcAcc, setJcAcc] = useState(paymentSettings.jazzcash_account ?? "");
  const [minDep, setMinDep] = useState(String(paymentSettings.min_deposit ?? 100));
  const [maxDep, setMaxDep] = useState(String(paymentSettings.max_deposit ?? 1000000));
  const [minWd, setMinWd] = useState(String(paymentSettings.min_withdrawal ?? 100));
  const [maxWd, setMaxWd] = useState(String(paymentSettings.max_withdrawal ?? 1000000));
  const [depEnabled, setDepEnabled] = useState(Boolean(paymentSettings.deposits_enabled));
  const [wdEnabled, setWdEnabled] = useState(Boolean(paymentSettings.withdrawals_enabled));

  // Platform settings (Super Admin)
  const [siteName, setSiteName] = useState(platformSettings?.site_name ?? "BEYIM BATTLE ZONE");
  const [tagline, setTagline] = useState(platformSettings?.tagline ?? "");
  const [supportEmail, setSupportEmail] = useState(platformSettings?.support_email ?? "");
  const [supportPhone, setSupportPhone] = useState(platformSettings?.support_phone ?? "");
  const [announcement, setAnnouncement] = useState(platformSettings?.featured_announcement ?? "");
  const [defaultRules, setDefaultRules] = useState(platformSettings?.default_rules ?? "");
  const [maintenanceMode, setMaintenanceMode] = useState(Boolean(platformSettings?.maintenance_mode));

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function savePayments(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_update_payment_settings", {
        p_data: {
          easypaisa_title: epTitle.trim(),
          easypaisa_account: epAcc.trim(),
          jazzcash_title: jcTitle.trim(),
          jazzcash_account: jcAcc.trim(),
          min_deposit: Math.trunc(Number(minDep) || 100),
          max_deposit: Math.trunc(Number(maxDep) || 1000000),
          min_withdrawal: Math.trunc(Number(minWd) || 100),
          max_withdrawal: Math.trunc(Number(maxWd) || 1000000),
          deposits_enabled: depEnabled,
          withdrawals_enabled: wdEnabled,
        },
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setMessage("Payment settings saved.");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function savePlatform(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_update_platform_settings", {
        p_data: {
          site_name: siteName.trim(),
          tagline: tagline.trim(),
          support_email: supportEmail.trim(),
          support_phone: supportPhone.trim(),
          featured_announcement: announcement.trim(),
          default_rules: defaultRules.trim(),
          maintenance_mode: maintenanceMode,
        },
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setMessage("Website settings updated.");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      {error && (
        <div role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-4 py-3 text-xs text-arena-text">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="rounded border border-brand/40 bg-brand/10 px-4 py-3 text-xs text-brand">
          {message}
        </div>
      )}

      {/* Payment Settings */}
      <form onSubmit={savePayments} className="arena-panel space-y-4 rounded p-6">
        <h2 className="font-display text-2xl font-bold uppercase">
          Easypaisa &amp; JazzCash Receiving Settings
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="ep-title">Easypaisa Account Title</Label>
            <Input
              id="ep-title"
              value={epTitle}
              onChange={(e) => setEpTitle(e.target.value)}
              placeholder="BEYIM Esports"
            />
          </div>
          <div>
            <Label htmlFor="ep-num">Easypaisa Account Number</Label>
            <Input
              id="ep-num"
              value={epAcc}
              onChange={(e) => setEpAcc(e.target.value)}
              placeholder="0345-0000000"
            />
          </div>
          <div>
            <Label htmlFor="jc-title">JazzCash Account Title</Label>
            <Input
              id="jc-title"
              value={jcTitle}
              onChange={(e) => setJcTitle(e.target.value)}
              placeholder="BEYIM Esports"
            />
          </div>
          <div>
            <Label htmlFor="jc-num">JazzCash Account Number</Label>
            <Input
              id="jc-num"
              value={jcAcc}
              onChange={(e) => setJcAcc(e.target.value)}
              placeholder="0300-0000000"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <Label htmlFor="min-dep">Min Deposit (PKR)</Label>
            <Input id="min-dep" type="number" min={1} value={minDep} onChange={(e) => setMinDep(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="max-dep">Max Deposit (PKR)</Label>
            <Input id="max-dep" type="number" min={1} value={maxDep} onChange={(e) => setMaxDep(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="min-wd">Min Withdrawal (PKR)</Label>
            <Input id="min-wd" type="number" min={1} value={minWd} onChange={(e) => setMinWd(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="max-wd">Max Withdrawal (PKR)</Label>
            <Input id="max-wd" type="number" min={1} value={maxWd} onChange={(e) => setMaxWd(e.target.value)} />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 text-xs">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={depEnabled} onChange={(e) => setDepEnabled(e.target.checked)} />
            Enable Manual Deposits
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={wdEnabled} onChange={(e) => setWdEnabled(e.target.checked)} />
            Enable Withdrawals
          </label>
        </div>

        <Button type="submit" variant="primary" disabled={loading} loading={loading}>
          Save Payment Settings
        </Button>
      </form>

      {/* Platform Website Settings */}
      <form onSubmit={savePlatform} className="arena-panel space-y-4 rounded p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold uppercase">
            Website Settings (Super Admin Only)
          </h2>
        </div>

        {!isSuperAdmin && (
          <p className="rounded border border-arena-borderStrong bg-arena-elevated p-3 text-xs text-arena-muted">
            Only a Super Admin with AAL2 clearance can modify platform-wide website settings.
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="s-name">Platform Name</Label>
            <Input id="s-name" value={siteName} onChange={(e) => setSiteName(e.target.value)} disabled={!isSuperAdmin} />
          </div>
          <div>
            <Label htmlFor="s-tag">Tagline</Label>
            <Input id="s-tag" value={tagline} onChange={(e) => setTagline(e.target.value)} disabled={!isSuperAdmin} />
          </div>
          <div>
            <Label htmlFor="s-email">Support Email</Label>
            <Input id="s-email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} disabled={!isSuperAdmin} />
          </div>
          <div>
            <Label htmlFor="s-phone">Support Phone</Label>
            <Input id="s-phone" value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} disabled={!isSuperAdmin} />
          </div>
        </div>

        <div>
          <Label htmlFor="s-ann">Homepage Announcement Banner</Label>
          <Input
            id="s-ann"
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            disabled={!isSuperAdmin}
            placeholder="Season 1 Qualifiers open this Friday at 8:00 PM PKT!"
          />
        </div>

        <div>
          <Label htmlFor="s-rules">Default Platform Rules Notice</Label>
          <Textarea
            id="s-rules"
            rows={3}
            value={defaultRules}
            onChange={(e) => setDefaultRules(e.target.value)}
            disabled={!isSuperAdmin}
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={maintenanceMode}
            onChange={(e) => setMaintenanceMode(e.target.checked)}
            disabled={!isSuperAdmin}
          />
          Maintenance Mode Flag
        </label>

        <div>
          <Button type="submit" variant="secondary" disabled={loading || !isSuperAdmin} loading={loading}>
            Save Website Settings
          </Button>
        </div>
      </form>
    </div>
  );
}
