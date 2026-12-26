"use client";

import { authTransition, prepareOAuth } from "@/lib/player-push-browser";
import {authDestination} from "@/lib/auth-destination";
function destination(){
  return authDestination(new URLSearchParams(window.location.search).get("next"), "/dashboard");
}

import { useRef, useState } from "react";
import Link from "@/components/ui/app-link";
import { createClient } from "@/lib/supabase/client";
import { usernameSchema } from "@/lib/validations";
import { Button } from "@/components/ui/button";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { createSubmissionLock } from "@/lib/loading/submission-lock";
import { PasswordInput } from "@/components/auth/password-input";
import { Input, Label } from "@/components/ui/input";

export function RegisterForm() {
  const supabase = createClient();
  const submissionLock = useRef(createSubmissionLock());

  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const parsedUsername = usernameSchema.safeParse(username);
    if (!parsedUsername.success) {
      setError(parsedUsername.error.issues[0]?.message ?? "Invalid username.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const siteUrl =
        process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;

      const { data, error: signUpError } = await authTransition(() => supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${siteUrl}/auth/callback?next=${encodeURIComponent(destination())}`,
          data: {
            username: parsedUsername.data,
            full_name: fullName.trim() || undefined,
          },
        },
      }));

      if (signUpError) {
        setError("Could not register. Check the details and password requirements.");
        return;
      }

      if (data.session) {
        window.location.href = "/onboarding?next="+encodeURIComponent(destination());
        return;
      }

      setSuccess(
        "Verification email sent! Check your inbox and click the confirmation link to activate your account."
      );
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  async function handleGoogleSignup() {
    setError("");
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      // Match the login flow: request a fresh Google account choice and ensure
      // any existing Supabase session cannot override the newly chosen user.
      if (!await prepareOAuth(supabase.auth)) {
        setError("Could not end the previous session. Please retry.");
        return;
      }

      const { error: oauthError } = await authTransition(() => supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          // Return to the initiating host so the browser can send its PKCE
          // verifier cookie back to the callback after Google's redirect.
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(destination())}`,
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
      {success && (
        <div
          role="status"
          className="rounded border border-brand/50 bg-brand/10 px-3 py-3 text-xs text-brand"
        >
          {success}
        </div>
      )}

      <form onSubmit={handleRegister} className="space-y-4">
        <div>
          <Label htmlFor="reg-username">Username</Label>
          <Input
            id="reg-username"
            type="text"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="ghost_pk99"
            aria-describedby="username-hint"
          />
          <p id="username-hint" className="mt-1 text-[11px] text-arena-muted">
            3-24 lowercase letters, numbers, or underscores.
          </p>
        </div>

        <div>
          <Label htmlFor="reg-fullname">Full Name (Optional)</Label>
          <Input
            id="reg-fullname"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Hamza Khan"
          />
        </div>

        <div>
          <Label htmlFor="reg-email">Email</Label>
          <Input
            id="reg-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="player@example.com"
          />
        </div>

        <div>
          <Label htmlFor="reg-password">Password</Label>
          <PasswordInput
            id="reg-password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
          />
        </div>

        <Button type="submit" className="w-full" size="lg" disabled={loading} loading={loading}>
          {loading ? "Creating account..." : "Create Account"}
        </Button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-arena-border" />
        <span className="mx-3 text-[11px] uppercase tracking-widest text-arena-muted">
          or
        </span>
        <div className="flex-grow border-t border-arena-border" />
      </div>

      <GoogleAuthButton loading={loading} onClick={handleGoogleSignup} />

      <p className="text-center text-xs text-arena-muted">
        Already registered?{" "}
        <Link href="/login" className="font-bold text-brand hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
