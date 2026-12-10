import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    platform: "BEYIM BATTLE ZONE",
    timestamp: new Date().toISOString(),
  });
}
