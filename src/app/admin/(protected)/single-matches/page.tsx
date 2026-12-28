import { SingleMatches } from "@/components/single-matches/board";
import { requireAdminContext } from "@/lib/auth";

export const metadata = { title: "Admin · Single Matches" };

export default async function Page() {
  await requireAdminContext();
  return <SingleMatches admin={true} />;
}
