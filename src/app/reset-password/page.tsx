"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { createSubmissionLock } from "@/lib/loading/submission-lock";
import { PasswordInput } from "@/components/auth/password-input";
import { Label } from "@/components/ui/input";

export default function ResetPasswordPage() {
  const supabase = createClient();
  const submissionLock = useRef(createSubmissionLock());
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });
      if (updateError) {
        setError("Unable to update the password. Use a fresh reset link and a different password.");
        return;
      }
      router.push("/dashboard");
      router.refresh();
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
          ● Security Update
        </p>
        <h1 className="mt-2 font-display text-3xl font-black uppercase tracking-tight text-arena-text">
          Set New Password
        </h1>

        {error && (
          <div role="alert" className="mt-4 rounded border border-arena-borderStrong bg-arena-elevated px-3 py-2 text-xs text-arena-text">
            {error}
          </div>
        )}

        <form onSubmit={handleUpdate} className="mt-6 space-y-4">
          <div>
            <Label htmlFor="new-pw">New Password</Label>
            <PasswordInput
              id="new-pw"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
            />
          </div>
          <div>
            <Label htmlFor="confirm-pw">Confirm Password</Label>
            <PasswordInput
              id="confirm-pw"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Re-enter password"
            />
          </div>
          <Button type="submit" className="w-full" size="lg" disabled={loading} loading={loading}>
            {loading ? "Updating password..." : "Update Password"}
          </Button>
        </form>
      </div>
    </main>
  );
}
