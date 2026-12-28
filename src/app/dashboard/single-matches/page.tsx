import { SingleMatches } from "@/components/single-matches/board";
import { requirePlayerContext } from "@/lib/auth";

export const metadata = { title: "Single Matches" };

export default async function Page() {
  await requirePlayerContext();
  return <SingleMatches admin={false} />;
}
