import Link from "@/components/ui/app-link";
import { Breadcrumbs } from "@/components/site-schema";
import { pageMetadata } from "@/lib/site-metadata";
import { platformNotice } from "@/lib/platform-notice";
import { failed } from "@/lib/query-status";
import { createClient } from "@/lib/supabase/server";

export const metadata = pageMetadata("/rules");

export const dynamic = "force-dynamic";

export default async function RulesPage() {
  const supabase = await createClient();
  const { data: settings, error: settingsError } = await supabase
    .from("platform_settings")
    .select("default_rules")
    .eq("id", true)
    .maybeSingle();
  if (failed("rules read", settingsError)) {
    throw new Error("Could not load this section. Please retry.");
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <Breadcrumbs path="/rules" />
      <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
        ● Competitive Integrity
      </p>
      <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
        Rules &amp; Regulations
      </h1>
      <p className="mt-2 text-sm text-arena-muted">
        These rules apply to BEYIM BATTLE ZONE participants. Before you register, check the <Link href="/tournaments" className="text-brand hover:underline">individual tournament listing</Link> for its map, scoring rules and entry conditions.
      </p>

      <div className="mt-8 space-y-6">
        <section className="arena-panel rounded p-6">
          <h2 className="font-display text-2xl font-bold uppercase text-brand">
            1. Eligibility
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-arena-muted">
            <li>Triggers with macros, GFX tools, or modified game files are strictly prohibited.</li>
            <li>Every registered player must link an accurate PUBG Mobile Character ID (UID) before joining any lobby.</li>
            <li>Playing under an unregistered UID results in immediate disqualification without entry refund.</li>
          </ul>
        </section>

        <section className="arena-panel rounded p-6">
          <h2 className="font-display text-2xl font-bold uppercase text-brand">
            2. Room Credentials &amp; Check-In
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-arena-muted">
            <li>Eligible confirmed players can find published room details in Player Hub under My Tournaments. Check the relevant match after release.</li>
            <li>Never share Room IDs or Passwords outside your registered squad. Unauthorized spectators or slot-stealers will be kicked and banned.</li>
            <li>Lobbies launch strictly on schedule. Late arrivals forfeit their match slot.</li>
          </ul>
        </section>

        <section className="arena-panel rounded p-6">
          <h2 className="font-display text-2xl font-bold uppercase text-brand">
            3. Fair Play &amp; Anti-Cheat
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-arena-muted">
            <li>Teaming across squads, stream-sniping, bug abuse, or third-party overlays leads to permanent account suspension and prize forfeiture.</li>
            <li>Marshals may request full-match POV screen recordings before approving prize payouts.</li>
          </ul>
        </section>

        <section className="arena-panel rounded p-6">
          <h2 className="font-display text-2xl font-bold uppercase text-brand">
            4. Scoring System
          </h2>
          <p className="mt-2 text-sm text-arena-muted">
            Unless overridden in tournament-specific rules, standard scoring awards <strong>1 point per elimination</strong> plus placement points:
            1st (15), 2nd (12), 3rd (10), 4th (8), 5th (6), 6th (4), 7th (2), 8th (1).
          </p>
          <p className="mt-2 text-sm text-arena-muted">
            For example, third place and four eliminations earn 14 points under standard scoring. Confirmed tournament prizes determine the <Link href="/leaderboard" className="text-brand hover:underline">PUBG Mobile leaderboard</Link>.
          </p>
        </section>

        {settings?.default_rules && (
          <section className="arena-panel rounded p-6">
            <h2 className="font-display text-2xl font-bold uppercase text-brand">
              5. Official Platform Notice
            </h2>
            <p className="mt-2 whitespace-pre-line text-sm text-arena-muted">
              {platformNotice(settings.default_rules)}
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
