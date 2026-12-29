import { ListingRecovery } from "./listing-recovery";
import { ArrowRight, Crosshair } from "lucide-react";
import Link from "@/components/ui/app-link";
import { navigationRead } from "@/lib/navigation-read";
import { createClient } from "@/lib/supabase/server";

export async function PublicMatches({
  home = false,
  page = 1,
}: {
  home?: boolean;
  page?: number;
}) {
  const db = await createClient();
  const rendered = Date.now();
  const response = await navigationRead((signal) =>
    db
      .rpc("single_match_upcoming", {
        p_limit: home ? 3 : 13,
        p_offset: (page - 1) * 12,
      })
      .abortSignal(signal),
  ).catch(() => null);
  const rows = response && !response.error ? response.data : null;
  const Heading = home ? "h2" : "h1";
  return (
    <section
      aria-labelledby="single-title"
      className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:px-8"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-brand">
            <Crosshair size={15} aria-hidden /> Upcoming
          </p>
          <Heading
            id="single-title"
            className="mt-1 font-display text-3xl font-black uppercase tracking-tight sm:text-4xl"
          >
            Single Matches
          </Heading>
        </div>
        <Link
          className="inline-flex min-h-11 items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand hover:underline"
          href={home ? "/single-matches" : "/dashboard/single-matches"}
        >
          {home ? "View all" : "My matches"}{" "}
          <ArrowRight size={16} aria-hidden />
        </Link>
      </div>
      {!home && (
        <Link className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand hover:underline" href="/leaderboard?board=single">
          Single Match Leaderboard <ArrowRight size={16} aria-hidden />
        </Link>
      )}
      <ListingRecovery
        key={rendered}
        initial={rows}
        rendered={rendered}
        home={home}
        page={page}
      />
    </section>
  );
}
