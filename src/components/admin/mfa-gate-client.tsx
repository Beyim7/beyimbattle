"use client";
import {authDestination} from "@/lib/auth-destination";
function destination(){
  return authDestination(new URLSearchParams(window.location.search).get("next"), "/admin");
}

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, KeyRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

interface TotpFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

export function MfaGateClient({
  hasVerifiedFactors,
}: {
  hasVerifiedFactors: boolean;
}) {
  const supabase = createClient();
  const router = useRouter();

  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [selectedFactorId, setSelectedFactorId] = useState("");
  const [code, setCode] = useState("");
  const [enrollData, setEnrollData] = useState<{
    id: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [friendlyName, setFriendlyName] = useState("Primary Authenticator");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"verify" | "enroll">(
    hasVerifiedFactors ? "verify" : "enroll"
  );

  async function loadFactors() {
    try {
      const { data, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr) {
        setError("Could not load authenticators. Please refresh.");
        return;
      }
      const verified = (data?.totp ?? []).filter((f) => f.status === "verified");
      setFactors(verified);
      if (verified.length > 0 && !selectedFactorId) {
        setSelectedFactorId(verified[0].id);
        setMode("verify");
      }
    } catch {
      setError("Could not load authenticator factors. Check your connection and retry.");
    }
  }

  useEffect(() => {
    loadFactors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleStartEnroll() {
    setError("");
    setLoading(true);
    try {
      const { data, error: enrollErr } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: friendlyName.trim() || "Primary Authenticator",
      });
      if (enrollErr) {
        setError("Could not register this authenticator. Check the device name and retry.");
        return;
      }
      setEnrollData({
        id: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      });
    } catch {
      setError("Could not start authenticator enrollment. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const factorId = mode === "enroll" ? enrollData?.id : selectedFactorId;
    if (!factorId) {
      setError("Select or enroll an authenticator factor first.");
      return;
    }

    setLoading(true);
    try {
      const challenge = await supabase.auth.mfa.challenge({ factorId });
      if (challenge.error) {
        setError("Authenticator request failed. Refresh and retry.");
        return;
      }

      const verify = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.data.id,
        code: code.trim(),
      });
      if (verify.error) {
        setError("Verification failed. Enter a fresh code.");
        return;
      }

      // Record MFA challenge audit event on server if configured
      const audit = await fetch("/api/admin/mfa/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event:
            mode === "enroll"
              ? "enrollment_confirmed"
              : "admin_mfa_challenge_succeeded",
          result: "success",
        }),
      }).catch(() => null);
      if (!audit?.ok) window.alert("Identity verified, but the audit event could not be recorded. Notify the administrator.");

      router.push(destination());
      router.refresh();
    } catch {
      setError("Could not verify the authenticator code. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-6 space-y-5">
      {error && (
        <div role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-3 py-2 text-xs text-arena-text">
          {error}
        </div>
      )}

      {factors.length > 0 && (
        <div className="flex gap-2">
          <Button
            type="button"
            variant={mode === "verify" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setMode("verify")}
          >
            <ShieldCheck className="h-4 w-4" /> Verify Existing Factor
          </Button>
          <Button
            type="button"
            variant={mode === "enroll" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setMode("enroll")}
          >
            <KeyRound className="h-4 w-4" /> Add Backup Factor
          </Button>
        </div>
      )}

      {mode === "verify" && factors.length > 0 ? (
        <form onSubmit={handleVerify} className="space-y-4">
          {factors.length > 1 && (
            <div>
              <Label htmlFor="mfa-factor">Authenticator Device</Label>
              <select
                id="mfa-factor"
                value={selectedFactorId}
                onChange={(e) => setSelectedFactorId(e.target.value)}
                className="w-full min-h-10 rounded border border-arena-border bg-arena-bg px-3 py-2 text-sm text-arena-text"
              >
                {factors.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.friendly_name || `Authenticator (${f.id.slice(0, 6)})`}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <Label htmlFor="totp-code">6-Digit TOTP Code</Label>
            <Input
              id="totp-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="000000"
              className="font-mono text-lg tracking-[0.4em]"
            />
          </div>

          <Button type="submit" className="w-full" size="lg" disabled={loading} loading={loading}>
            {loading ? "Verifying..." : "Unlock Admin Panel"}
          </Button>
        </form>
      ) : (
        <div className="space-y-4">
          {!enrollData ? (
            <>
              <div>
                <Label htmlFor="factor-label">Device Label</Label>
                <Input
                  id="factor-label"
                  value={friendlyName}
                  onChange={(e) => setFriendlyName(e.target.value)}
                  placeholder="Primary Authenticator / Backup Device"
                />
              </div>
              <Button
                type="button"
                className="w-full"
                size="lg"
                onClick={handleStartEnroll}
                disabled={loading} loading={loading}
              >
                {loading ? "Generating QR..." : "Generate TOTP QR Code"}
              </Button>
            </>
          ) : (
            <form onSubmit={handleVerify} className="space-y-4">
              <div className="flex flex-col items-center gap-3 rounded border border-arena-border bg-arena-bg p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={enrollData.qrCode}
                  alt="Scan this QR code with Google Authenticator or Authy"
                  className="h-44 w-44 rounded bg-arena-text p-2"
                />
                <div className="w-full text-center">
                  <p className="text-[11px] uppercase tracking-wider text-arena-muted">
                    Manual Entry Secret
                  </p>
                  <code className="mt-1 block break-all rounded bg-arena-surface px-2 py-1 font-mono text-xs text-brand">
                    {enrollData.secret}
                  </code>
                </div>
              </div>

              <div>
                <Label htmlFor="enroll-code">Enter 6-Digit Code to Confirm</Label>
                <Input
                  id="enroll-code"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  className="font-mono text-lg tracking-[0.4em]"
                />
              </div>

              <Button type="submit" className="w-full" size="lg" disabled={loading} loading={loading}>
                {loading ? "Confirming..." : "Confirm & Unlock Admin"}
              </Button>
            </form>
          )}
        </div>
      )}

      <div className="border-t border-arena-border pt-4 text-xs text-arena-muted">
        Lost all authenticator devices? Contact the platform owner for secure owner-controlled recovery via Supabase database administration.
      </div>
    </div>
  );
}
