import { cache } from "react";
import type { createClient } from "@/lib/supabase/server";

type DiscoveryClient = {
  rpc(name: "my_room_tournaments", args: Record<string, never>): PromiseLike<{
    data: unknown;
    error: { code?: string } | null;
  }>;
};

function unavailable(code: string) {
  if (code === "PGRST202") {
    console.warn("Room discovery RPC unavailable", code);
    return { status: "unavailable" } as const;
  }
  console.error("Room discovery failed", code);
  return { status: "failed" } as const;
}

// Request-local only. Never infer room eligibility from current team membership.
export const roomTournaments = cache(async (db: DiscoveryClient) => {
  try {
    const { data, error } = await db.rpc("my_room_tournaments", {});
    if (error) return unavailable(error.code ?? "unknown");
    if (!Array.isArray(data)) return unavailable("invalid_response");
    const ids = new Set<string>();
    for (const row of data) {
      const id: unknown = row?.tournament_id;
      if (typeof id !== "string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
        return unavailable("invalid_response");
      }
      ids.add(id.toLowerCase());
    }
    return { status: "ready", ids } as const;
  } catch {
    return unavailable("request_failed");
  }
});

export async function registrationFilter(db:Awaited<ReturnType<typeof createClient>>,user:string){
  const {data,error}=await db.from("team_members").select("team_id").eq("user_id",user);
  if(error) throw new Error("Team membership unavailable");
  const ids=data.map(row=>row.team_id);
  return "user_id.eq."+user+(ids.length?",team_id.in.("+ids.join(",")+")":"");
}
