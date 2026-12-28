import { PublicMatches } from "@/components/single-matches/public-matches";
import { publicMetadata } from "@/lib/site-metadata";

export const metadata = publicMetadata(
  "/single-matches",
  "PUBG Mobile Single Matches",
  "Browse upcoming Solo, Duo and Squad matches, check available slots and review entry fees and rewards.",
);
export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const page = Number((await searchParams).page);
  return (
    <main className="pb-16">
      <PublicMatches
        page={
          Number.isInteger(page) && page > 0 && (page - 1) * 12 <= 2147483647
            ? page
            : 1
        }
      />
    </main>
  );
}
