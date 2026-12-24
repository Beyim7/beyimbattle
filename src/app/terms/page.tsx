import Link from "@/components/ui/app-link";
import { Breadcrumbs } from "@/components/site-schema";
import { pageMetadata } from "@/lib/site-metadata";
export const metadata = pageMetadata("/terms");

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <Breadcrumbs path="/terms" />
      <h1 className="font-display text-4xl font-black uppercase tracking-tight">
        Terms &amp; Conditions
      </h1>
      <p className="mt-2 text-xs font-mono text-arena-muted">
        BEYIM BATTLE ZONE · ISLAMABAD, PAKISTAN
      </p>

      <div className="arena-panel mt-8 space-y-5 rounded p-6 text-sm text-arena-muted">
        <section>
          <h2 className="font-display text-xl font-bold uppercase text-arena-text">
            1. Currency &amp; Wallet Rules
          </h2>
          <p className="mt-1">
            Wallet balances use whole Coins (1 Coin = 1 PKR). See <Link href="/coins" className="text-brand hover:underline">deposit and withdrawal steps</Link> for limits and fees. Deposits require manual Easypaisa or JazzCash transfer and receipt verification by administrators. Fraudulent or duplicate receipt submissions result in account suspension.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-bold uppercase text-arena-text">
            2. Tournament Entry &amp; Refunds
          </h2>
          <p className="mt-1">
            The wallet is charged the entry fee when a registration is submitted. Players may cancel before the registration deadline for an automatic full wallet refund. If an event is cancelled by administrators, all active entries are automatically refunded.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-bold uppercase text-arena-text">
            3. Conduct &amp; Enforcement
          </h2>
          <p className="mt-1">
            Cheating, emulator usage in mobile-only lobbies, account sharing, or abusive conduct results in match disqualification and forfeiture of entry fees and prizes. Admin decisions backed by match logs are final. Review the <Link href="/rules" className="text-brand hover:underline">device and fair play rules</Link> before competing.
          </p>
        </section>
      </div>
    </main>
  );
}
