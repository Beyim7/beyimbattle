import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const client = await createClient();
  const { error } = await client.from("platform_settings").select("id").eq("id", true).single();
  if (error) return NextResponse.json({ status: "unavailable" }, { status: 503 });
  return NextResponse.json({
    status: "ok",
    platform: "BEYIM BATTLE ZONE",
    timestamp: new Date().toISOString(),
  });
}
