import Link from "@/components/ui/app-link";
import { buttonVariants } from "@/components/ui/button";

export const metadata = {
  title: "About Us",
};

export default function AboutPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
        ● Islamabad, Pakistan
      </p>
      <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
        About BEYIM Battle Zone
      </h1>
      <p className="mt-4 text-base text-arena-text/90">
        BEYIM Battle Zone was built to give Pakistani PUBG Mobile players a serious, transparent, and well-moderated tournament home — free from rigged rooms, unverified payouts, and chaotic WhatsApp groups.
      </p>

      <div className="mt-8 grid gap-6 sm:grid-cols-2">
        <div className="arena-panel rounded p-6">
          <h2 className="font-display text-2xl font-bold uppercase text-brand">
            Verified Financial Ledger
          </h2>
          <p className="mt-2 text-sm text-arena-muted">
            Every PKR deposit via Easypaisa or JazzCash is manually verified against your receipt, recorded in an append-only ledger, and backed by atomic database transactions for tournament entries, refunds, and prize distributions.
          </p>
        </div>

        <div className="arena-panel rounded p-6">
          <h2 className="font-display text-2xl font-bold uppercase text-brand">
            Built for Solo, Duo &amp; Squad
          </h2>
          <p className="mt-2 text-sm text-arena-muted">
            Form permanent rosters, assign captains, enforce PUBG UID verification across every teammate, and unlock room credentials securely at lobby release time.
          </p>
        </div>
      </div>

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
