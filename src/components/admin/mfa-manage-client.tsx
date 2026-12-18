"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

interface TotpFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

export function MfaManageClient() {
  const supabase = createClient();
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [enrollData, setEnrollData] = useState<{
    id: string;
    qr: string;
    secret: string;
  } | null>(null);
  const [friendlyName, setFriendlyName] = useState("Backup Authenticator");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function refreshFactors() {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactors((data?.totp ?? []).filter((f) => f.status === "verified"));
  }

  useEffect(() => {
    refreshFactors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startBackupEnroll() {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { data, error: err } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: friendlyName.trim() || "Backup Authenticator",
      });
      if (err) {
        setError(err.message);
        return;
      }
      setEnrollData({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function confirmBackupEnroll(e: React.FormEvent) {
    e.preventDefault();
    if (!enrollData) return;
    setError("");
    setLoading(true);
    try {
      const ch = await supabase.auth.mfa.challenge({ factorId: enrollData.id });
      if (ch.error) {
        setError(ch.error.message);
        return;
      }
      const vf = await supabase.auth.mfa.verify({
        factorId: enrollData.id,
        challengeId: ch.data.id,
        code: code.trim(),
      });
      if (vf.error) {
        setError(vf.error.message);
        return;
      }
      setEnrollData(null);
      setCode("");
      setMessage("Backup authenticator enrolled successfully.");
      await refreshFactors();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function removeFactor(factorId: string) {
    if (factors.length <= 1) {
      setError("You must keep at least one verified authenticator factor.");
      return;
    }
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: err } = await supabase.auth.mfa.unenroll({ factorId });
      if (err) {
        setError(err.message);
        return;
      }
      setMessage("Authenticator factor removed.");
      await refreshFactors();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="arena-panel space-y-4 rounded p-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold uppercase">
            TOTP Authenticator Devices
          </h2>
          <p className="text-xs text-arena-muted">
            Maintain a primary and backup authenticator device for AAL2 admin access.
          </p>
        </div>
        <Badge tone="brand">
          <ShieldCheck className="h-3.5 w-3.5" /> {factors.length} Verified
        </Badge>
      </div>

      {error && (
        <div role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-3 py-2 text-xs text-arena-text">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="rounded border border-brand/40 bg-brand/10 px-3 py-2 text-xs text-brand">
          {message}
        </div>
      )}

      <div className="space-y-2">
        {factors.map((f) => (
          <div
            key={f.id}
            className="flex items-center justify-between rounded border border-arena-border bg-arena-bg px-4 py-3 text-xs"
          >
            <div>
              <p className="font-bold text-arena-text">
                {f.friendly_name || "TOTP Authenticator"}
              </p>
              <p className="font-mono text-arena-muted">ID: {f.id}</p>
            </div>
            {factors.length > 1 && (
              <Button
                size="sm"
                variant="danger"
                disabled={loading} loading={loading}
                onClick={() => removeFactor(f.id)}
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </Button>
            )}
          </div>
        ))}
      </div>

      {!enrollData ? (
        <div className="flex flex-wrap items-end gap-3 border-t border-arena-border pt-4">
          <div className="flex-1 min-w-[200px]">
            <Label htmlFor="backup-label">Add Backup Device Label</Label>
            <Input
              id="backup-label"
              value={friendlyName}
              onChange={(e) => setFriendlyName(e.target.value)}
            />
          </div>
          <Button variant="secondary" onClick={startBackupEnroll} disabled={loading} loading={loading}>
            Enroll Backup Authenticator
          </Button>
        </div>
      ) : (
        <form onSubmit={confirmBackupEnroll} className="space-y-3 border-t border-arena-border pt-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enrollData.qr} alt="Backup TOTP QR Code" className="h-36 w-36 rounded bg-arena-text p-2" />
          <p className="font-mono text-xs text-brand">Secret: {enrollData.secret}</p>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="backup-code">6-Digit Code</Label>
              <Input
                id="backup-code"
                required
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <Button type="submit" variant="primary" disabled={loading} loading={loading}>
              Confirm Backup Device
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
