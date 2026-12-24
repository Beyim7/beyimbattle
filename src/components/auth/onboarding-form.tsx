"use client";
import {authDestination} from "@/lib/auth-destination";
function destination(){
  return authDestination(new URLSearchParams(window.location.search).get("next"), "/dashboard");
}
import { requestError } from "@/lib/query-status";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { pubgUidSchema, usernameSchema } from "@/lib/validations";
import { Button } from "@/components/ui/button";
import { createSubmissionLock } from "@/lib/loading/submission-lock";
import { Input, Label } from "@/components/ui/input";

export function OnboardingForm() {
  const supabase = createClient();
  const submissionLock = useRef(createSubmissionLock());
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [pubgPlayerName, setPubgPlayerName] = useState("");
  const [pubgUid, setPubgUid] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const parsedUsername = usernameSchema.safeParse(username);
    if (!parsedUsername.success) {
      setError(parsedUsername.error.issues[0]?.message ?? "Invalid username.");
      return;
    }

    if (pubgUid.trim()) {
      const parsedUid = pubgUidSchema.safeParse(pubgUid);
      if (!parsedUid.success) {
        setError(parsedUid.error.issues[0]?.message ?? "Invalid PUBG UID.");
        return;
      }
    }

    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("complete_own_profile_username", {
        requested_username: parsedUsername.data,
      });

      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }

      if (pubgPlayerName.trim() || pubgUid.trim()) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          setError("Please sign back in to complete your profile.");
          return;
        }
        const { error: profileError } = await supabase
          .from("profiles")
          .update({
            pubg_player_name: pubgPlayerName.trim() || null,
            pubg_uid: pubgUid.trim() || null,
          })
          .eq("id", user.id).select("id").single();
        if (profileError) {
          setError("Username saved. Your game details could not be saved. Update them in dashboard settings.");
          return;
        }
      }

      router.push(destination());
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-4">
      {error && (
        <div role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-3 py-2 text-xs text-arena-text">
          {error}
        </div>
      )}

      <div>
        <Label htmlFor="onb-username">Unique Username</Label>
        <Input
          id="onb-username"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="pak_sniper77"
        />
      </div>

      <div>
        <Label htmlFor="onb-ign">PUBG Mobile In-Game Name (Optional)</Label>
        <Input
          id="onb-ign"
          value={pubgPlayerName}
          onChange={(e) => setPubgPlayerName(e.target.value)}
          placeholder="B!SniperPK"
        />
      </div>

      <div>
        <Label htmlFor="onb-uid">PUBG Mobile Character ID / UID (Optional)</Label>
        <Input
          id="onb-uid"
          value={pubgUid}
          onChange={(e) => setPubgUid(e.target.value)}
          placeholder="5123456789"
        />
      </div>

      <Button type="submit" className="w-full" size="lg" disabled={loading} loading={loading}>
        {loading ? "Saving profile..." : "Complete Profile"}
      </Button>
    </form>
  );
}
