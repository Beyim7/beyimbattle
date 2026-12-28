import { SingleMatches } from "@/components/single-matches/board";
import { requirePlayerContext } from "@/lib/auth";

export const metadata = { title: "Single Matches" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ match?: string | string[] }>;
}) {
  await requirePlayerContext();
  const { match } = await searchParams;
  const id =
    typeof match === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(match)
      ? match.toLowerCase()
      : undefined;
  return <SingleMatches key={id} admin={false} initialMatch={id} />;
}
