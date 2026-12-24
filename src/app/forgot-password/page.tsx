"use client";

import { useRef, useState } from "react";
import Link from "@/components/ui/app-link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { createSubmissionLock } from "@/lib/loading/submission-lock";
import { Input, Label } from "@/components/ui/input";

export default function ForgotPasswordPage() {
  const supabase = createClient();
  const submissionLock = useRef(createSubmissionLock());
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const siteUrl =
        process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${siteUrl}/auth/callback?next=/reset-password`,
        }
      );
      if (resetError) {
        setError("Could not send a reset link. Please retry later.");
        return;
      }
      setSent(true);
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-md flex-col justify-center px-4 py-12">
      <div className="arena-panel rounded-md p-6 sm:p-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-brand">
          ● Account Recovery
        </p>
        <h1 className="mt-2 font-display text-3xl font-black uppercase tracking-tight text-arena-text">
          Reset Password
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Enter your registered email to receive a password recovery link.
        </p>

        {error && (
          <div role="alert" className="mt-4 rounded border border-arena-borderStrong bg-arena-elevated px-3 py-2 text-xs text-arena-text">
            {error}
          </div>
        )}

        {sent ? (
          <div role="status" className="mt-6 space-y-4">
            <div className="rounded border border-brand/40 bg-brand/10 px-4 py-3 text-sm text-brand">
              Recovery instructions have been sent to <strong>{email}</strong>. Check your inbox and spam folder.
            </div>
            <Link href="/login" className="block text-center text-xs font-bold text-brand hover:underline">
              Back to Sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <Label htmlFor="forgot-email">Email address</Label>
              <Input
                id="forgot-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="player@example.com"
              />
            </div>
            <Button type="submit" className="w-full" size="lg" disabled={loading} loading={loading}>
              {loading ? "Sending reset link..." : "Send Reset Link"}
            </Button>
            <p className="text-center text-xs text-arena-muted">
              Remembered your password?{" "}
              <Link href="/login" className="font-bold text-brand hover:underline">
                Sign in
              </Link>
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
