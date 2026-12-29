import { SingleMatches } from "@/components/single-matches/board";
import { requireAdminContext } from "@/lib/auth";

export const metadata = { title: "Admin · Single Matches" };

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireAdminContext();
  const history = (await searchParams).view === "history";
  return <SingleMatches key={String(history)} admin={true} initialHistory={history} />;
}
