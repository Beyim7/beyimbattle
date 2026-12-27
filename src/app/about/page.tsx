import { Breadcrumbs, JsonLd } from "@/components/site-schema";
import { origin, pageMetadata } from "@/lib/site-metadata";
import Link from "@/components/ui/app-link";
import { buttonVariants } from "@/components/ui/button";

export const metadata = pageMetadata("/about");

const questions = [
  ["Can I check a tournament before creating an account?", "Yes. You can browse public listings, read the rules and check standings without signing in. Sign in when you are ready to register."],
  ["What is Player Hub?", "Player Hub is your signed-in area. Use My Tournaments to check entries and match details, My Teams to manage your roster, and Notifications to read updates. Your wallet and account settings are also there."],
  ["Which time zone should I use for registration?", "Tournament times are displayed in your device’s time zone. Check your device settings and look for the registration closing time. It can be earlier than the match start."],
  ["How do I find a tournament?", "Open Tournaments and filter by format, status or map. Open a listing to check its start time, registration window, entry fee, prize pool and rules."],
  ["How do I join a solo tournament?", "Sign in, enter your PUBG Mobile UID in your profile and open a solo tournament with registration open. Choose an available lobby slot and confirm your entry. Paid entries require enough Coins in your wallet."],
  ["Who registers a duo or squad?", "The captain selects a team with exactly two players for Duo or four for Squad. Every member needs a PUBG Mobile UID. The captain chooses a slot and submits the team registration."],
  ["Does choosing a slot confirm my entry?", "No. Submit the registration and check its status. Pending means the entry still needs review. Confirmed means your entry has been accepted."],
  ["Where do I find the room ID and password?", "Open Player Hub, select My Tournaments and find the relevant match. Eligible confirmed players can retrieve the details after release. A confirmed entry alone does not mean the room has been published."],
  ["Can a new teammate use an existing registration?", "No. Team room access follows the roster recorded at registration. Joining the team later does not give a replacement player access to that entry."],
  ["How does the leaderboard work?", "Verified match results contribute to the standings. The leaderboard orders entries by total points, then wins and eliminations. You can filter by tournament, season or format."],
  ["What is a Coin?", "One Coin represents one PKR in the platform wallet. Deposit receipts are reviewed before Coins are credited. Withdrawals also require manual approval."],
  ["What does the Halal page explain?", "It describes the platform's Muhall team conditions, including free entry and prize restrictions. It also explains why qualified scholarly review matters."],
] as const;

export default function AboutPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <Breadcrumbs path="/about" />
      <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
        ● Islamabad, Pakistan
      </p>
      <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
        About BEYIM BATTLE ZONE
      </h1>
      <p className="mt-4 text-base text-arena-text/90">
        BEYIM BATTLE ZONE is a PUBG Mobile esports tournament platform serving players in Pakistan.
        Browse <Link className="text-brand hover:underline" href="/tournaments">upcoming and live competitions</Link> and
        compare maps, registration deadlines, entry fees and available slots before joining.
      </p>
      <p className="mt-3 text-base text-arena-text/90">
        After you sign in, use Player Hub to manage your team and track entries in My Tournaments.
        When results are verified, check the <Link className="text-brand hover:underline" href="/leaderboard">leaderboard</Link> for points, wins and eliminations.
      </p>

      <div className="mt-8 grid gap-6 sm:grid-cols-2">
        <div className="arena-panel rounded p-6">
          <h2 className="font-display text-2xl font-bold uppercase text-brand">
            Wallet and payment review
          </h2>
          <p className="mt-2 text-sm text-arena-muted">
            Players submit Easypaisa or JazzCash receipts for manual review. Your wallet shows your balance and transaction history.
          </p>
        </div>

        <div className="arena-panel rounded p-6">
          <h2 className="font-display text-2xl font-bold uppercase text-brand">
            Built for Solo, Duo &amp; Squad
          </h2>
          <p className="mt-2 text-sm text-arena-muted">
            Enter solo or compete with a duo or squad. Each member needs a PUBG Mobile UID, and the captain registers the team.
          </p>
        </div>
      </div>

      <section aria-labelledby="player-questions" className="mt-10">
        <h2 id="player-questions" className="font-display text-2xl font-bold uppercase">Tournament registration and player FAQ</h2>
        {questions.map(([question, answer]) => (
          <details key={question} className="border-b border-arena-border py-2">
            <summary className="cursor-pointer py-3 font-bold text-brand">{question}</summary>
            <p className="pb-3 text-sm leading-6 text-arena-muted">{answer}</p>
          </details>
        ))}
        <p className="mt-5 flex flex-wrap gap-4 text-sm font-bold text-brand">
          <Link href="/rules">Competition rules</Link>
          <Link href="/coins">Coins and withdrawals</Link>
          <Link href="/halal">Muhall team conditions</Link>
          <Link href="/leaderboard">Verified standings</Link>
        </p>
        <JsonLd data={{ "@type": "FAQPage", "@id": origin + "/about#player-questions",
          isPartOf: { "@id": origin + "/about#webpage" }, mainEntity: questions.map(([name, text]) => ({
          "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text },
        })) }} />
      </section>

      <div className="mt-10 flex flex-wrap gap-3">
        <Link href="/tournaments" className={buttonVariants({ variant: "primary", size: "lg" })}>
            Explore Tournaments
          </Link>
        <Link href="/contact" className={buttonVariants({ variant: "secondary", size: "lg" })}>
            Contact Operations
          </Link>
      </div>
    </main>
  );
}
