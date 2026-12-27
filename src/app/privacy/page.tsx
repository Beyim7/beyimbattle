import Link from "@/components/ui/app-link";
import { Breadcrumbs } from "@/components/site-schema";
import { pageMetadata } from "@/lib/site-metadata";
export const metadata = pageMetadata("/privacy");

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <Breadcrumbs path="/privacy" />
      <h1 className="font-display text-4xl font-black uppercase tracking-tight">
        Privacy Policy
      </h1>
      <p className="mt-2 text-xs font-mono text-arena-muted">
        BEYIM BATTLE ZONE · ISLAMABAD, PAKISTAN
      </p>

      <div className="arena-panel mt-8 space-y-5 rounded p-6 text-sm text-arena-muted">
        <section>
          <h2 className="font-display text-xl font-bold uppercase text-arena-text">
            1. Information We Collect
          </h2>
          <p className="mt-1">
            We collect your email address, chosen username, PUBG Mobile character ID and in-game name, team memberships, and manual payment details (Easypaisa/JazzCash references and uploaded receipts) strictly to operate tournaments and wallet transactions.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-bold uppercase text-arena-text">
            2. Financial Document Protection
          </h2>
          <p className="mt-1">
            Payment receipts and withdrawal account details are stored in private, access-controlled Supabase Storage and database tables protected by Row Level Security. Only you and authorized AAL2-verified administrators can view your financial documents via short-lived signed URLs.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-bold uppercase text-arena-text">
            3. Public Esports Data
          </h2>
          <p className="mt-1">
            Your username, PUBG IGN/UID, team rosters, and verified tournament standings (including tournament prize totals in Coins) are publicly visible on player profiles, team pages, and leaderboards. Your email address and wallet balance are never exposed publicly.
          </p>
        </section>
        <p>For questions about information shown on your profile or in the <Link href="/leaderboard" className="text-brand hover:underline">public standings</Link>, <Link href="/contact" className="text-brand hover:underline">contact support</Link> with the page address. Leave out payment documents and login details.</p>
      </div>
    </main>
  );
}
