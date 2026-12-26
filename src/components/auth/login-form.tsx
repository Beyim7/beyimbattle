"use client";

import { authTransition, prepareOAuth } from "@/lib/player-push-browser";
import { authDestination } from "@/lib/auth-destination";

import { useRef, useState } from "react";
import Link from "@/components/ui/app-link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { createSubmissionLock } from "@/lib/loading/submission-lock";
import { PasswordInput } from "@/components/auth/password-input";
import { Input, Label } from "@/components/ui/input";

export function LoginForm({
  nextPath,
  initialError,
  initialMessage,
}: {
  nextPath?: string;
  initialError?: string;
  initialMessage?: string;
}) {
  const router = useRouter();
  const supabase = createClient();
  const submissionLock = useRef(createSubmissionLock());

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    initialError === "auth_callback_failed"
      ? "Authentication callback failed. Please try signing in again."
      : initialError === "verification_failed"
        ? "Verification link expired or invalid. Request a new one."
        : initialError ? "Sign-in failed. Please retry." : ""
  );
  const [message] = useState(initialMessage === "password_reset" ? "Password reset successfully." : "");

  const safeNext = authDestination(nextPath);

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const { data, error: signInError } = await authTransition(() => supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      }));

      if (signInError) {
        setError("Sign-in failed. Check your email, password and email confirmation.");
        return;
      }

      if (data.user) {
        const [{ data: profile, error: profileError }, { data: roles, error: roleError }, { data: aal }] = await Promise.all([
          supabase
            .from("profiles")
            .select("profile_complete")
            .eq("id", data.user.id)
            .maybeSingle(),
          supabase.from("user_roles").select("role").eq("user_id", data.user.id),
          supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        ]);

        if (profileError || roleError) {
          setError("Signed in, but account details could not load. Refresh to retry.");
          return;
        }
        if (!profile || !profile.profile_complete) {
          router.push("/onboarding?next="+encodeURIComponent(safeNext));
          router.refresh();
          return;
        }

        const isAdmin = (roles ?? []).some(
          (r) => r.role === "admin" || r.role === "super_admin"
        );
        if (isAdmin && safeNext.startsWith("/admin") && aal?.currentLevel !== "aal2") {
          router.push("/admin/mfa?next="+encodeURIComponent(safeNext));
          router.refresh();
          return;
        }
      }

      router.push(safeNext);
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  async function handleGoogleLogin() {
    setError("");
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      // The Google chooser selects the provider identity; clear any previous
      // Supabase browser session so it cannot remain the active app identity.
      if (!await prepareOAuth(supabase.auth)) {
        setError("Could not end the previous session. Please retry.");
        return;
      }

      const { error: oauthError } = await authTransition(() => supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          // Keep the callback on this origin so Android Chrome sends the
          // cookie-backed PKCE verifier created for this OAuth attempt.
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
          queryParams: { prompt: "select_account" },
        },
      }));
      if (oauthError) {
        setError("Could not start Google sign-in. Please retry.");
      }
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  return (
    <div className="mt-6 space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded border border-arena-borderStrong bg-arena-elevated px-3 py-2 text-xs text-arena-text"
        >
          {error}
        </div>
      )}
      {message && (
        <div className="rounded border border-brand/40 bg-brand/10 px-3 py-2 text-xs text-brand">
          {message}
        </div>
      )}

      <form onSubmit={handleEmailLogin} className="space-y-4">
        <div>
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="player@example.com"
          />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <Label htmlFor="login-password">Password</Label>
            <Link
              href="/forgot-password"
              className="mb-1.5 text-xs font-medium text-brand hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </div>
        <Button type="submit" className="w-full" size="lg" disabled={loading} loading={loading}>
          {loading ? "Logging in..." : "Sign in"}
        </Button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-arena-border" />
        <span className="mx-3 text-[11px] uppercase tracking-widest text-arena-muted">
          or
        </span>
        <div className="flex-grow border-t border-arena-border" />
      </div>

      <GoogleAuthButton loading={loading} onClick={handleGoogleLogin} />

      <p className="text-center text-xs text-arena-muted">
        New to BEYIM Battle Zone?{" "}
        <Link href={"/register?next="+encodeURIComponent(safeNext)} className="font-bold text-brand hover:underline">
          Create player account
        </Link>
      </p>
    </div>
  );
}
