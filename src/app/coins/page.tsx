import Link from "@/components/ui/app-link";
import { Breadcrumbs } from "@/components/site-schema";
import { pageMetadata } from "@/lib/site-metadata";
import { ArrowRight, CircleDollarSign, Wallet } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export const metadata = pageMetadata("/coins");

const depositSteps = [
  "Open your wallet and select a deposit method.",
  "Enter the amount you want to deposit.",
  "Make payment using an available Easypaisa or JazzCash method.",
  "Enter the sender details and transaction ID, then upload the matching receipt.",
  "Wait while an admin reviews and verifies the receipt.",
  "After approval, the corresponding coins are added to your wallet.",
];

const withdrawalSteps = [
  "Request a withdrawal from your wallet.",
  "Select a payout method and enter the amount, receiving account title and number.",
  "Submit the request for admin review.",
  "An admin verifies and processes the request.",
  "The withdrawal status is updated in your account.",
];

function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="mt-5 space-y-3">
      {steps.map((step, index) => (
        <li key={step} className="flex gap-3 rounded border border-arena-border bg-arena-bg/70 p-3">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded border border-brand/50 bg-brand/10 font-mono text-xs font-bold text-brand">
            {index + 1}
          </span>
          <span className="pt-0.5 text-sm leading-6 text-arena-text/90">{step}</span>
        </li>
      ))}
    </ol>
  );
}

export default function CoinsPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <Breadcrumbs path="/coins" />
      <header className="mb-8">
        <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.25em] text-brand">
          <CircleDollarSign className="h-4 w-4" /> BEYIM BATTLE ZONE Wallet
        </p>
        <h1 className="mt-3 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
          BEYIM BATTLE ZONE Coins
        </h1>
        <p className="mt-4 max-w-3xl text-base leading-7 text-arena-muted">
          BEYIM BATTLE ZONE uses an internal coin balance for tournament-related transactions. Your wallet balance and transaction history are private to your account and authorized administrators.
        </p>
      </header>

      <section className="arena-panel mb-6 flex flex-col gap-4 rounded p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-arena-muted">Conversion rate</p>
          <p className="mt-1 font-display text-3xl font-black text-brand">1 Coin = 1 PKR</p>
        </div>
        <Link prefetch={false} href="/dashboard/wallet" className={buttonVariants({ variant: "primary" })}><Wallet className="h-4 w-4" /> Open My Wallet <ArrowRight className="h-4 w-4" /></Link>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="arena-panel rounded p-5 sm:p-6" aria-labelledby="deposit-heading">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand">Manual verification</p>
          <h2 id="deposit-heading" className="mt-2 font-display text-2xl font-bold uppercase">How do I deposit Coins?</h2>
          <p className="mt-2 text-sm leading-6 text-arena-muted">
            Deposit requests use the payment methods and limits currently available in your wallet. Coins are credited only after an admin approves the submitted receipt.
          </p>
          <Steps steps={depositSteps} />
        </section>

        <section className="arena-panel rounded p-5 sm:p-6" aria-labelledby="withdrawal-heading">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand">Admin review required</p>
          <h2 id="withdrawal-heading" className="mt-2 font-display text-2xl font-bold uppercase">How do withdrawals work?</h2>
          <p className="mt-2 text-sm leading-6 text-arena-muted">
            Withdrawal availability, limits, and processing rules follow the current platform settings. An admin must approve and process every request.
          </p>
          <Steps steps={withdrawalSteps} />
        </section>
      </div>

      <aside className="mt-6 rounded border border-arena-borderStrong bg-arena-elevated p-5 text-sm leading-6 text-arena-muted">
        <h2 className="font-display text-lg font-bold uppercase text-arena-text">What are the limits and fees?</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>A tournament entry listed at PKR 200 costs 200 Coins.</li>
          <li>A submitted receipt stays pending until reviewed. Avoid sending the same receipt twice.</li>
          <li>Deposit and withdrawal amounts are 100 to 100,000 PKR. Allow up to 24 hours for manual review. Withdrawal fee is 0 PKR.</li>
          <li>Check your wallet for request status and transaction history. For cancellation and refund conditions, read the <Link href="/terms" className="text-brand hover:underline">tournament entry terms</Link>.</li>
        </ul>
      </aside>
    </main>
  );
}
