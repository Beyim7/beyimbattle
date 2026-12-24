import Link from "@/components/ui/app-link";
import { Breadcrumbs } from "@/components/site-schema";
import { pageMetadata } from "@/lib/site-metadata";
import { ShieldCheck } from "lucide-react";

export const metadata = pageMetadata("/halal");

const conditions = [
  "Every tournament must include at least one designated Muhall team.",
  "The Muhall team participates completely free of charge.",
  "The Muhall team competes under the same gameplay and scoring rules as all other teams.",
  "The Muhall team is not eligible to receive the monetary or withdrawable coin prize.",
  "If a paying team wins, the prize is distributed according to the published prize rules.",
  "If the Muhall team wins, no prize is distributed to another team. The prize pool remains undistributed and is handled according to the pre-announced Shariah-approved terms.",
  "Muhall participation must be genuine, not a disguised arrangement or a team indirectly funded by other participants.",
  "No betting, wagering or additional gambling activities are allowed.",
  "All fees, prize conditions and eligibility rules must be disclosed before registration.",
];

export default function HalalRulesPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <Breadcrumbs path="/halal" />
      <header className="mb-8">
        <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.25em] text-brand">
          <ShieldCheck className="h-4 w-4" /> Muhall Tournament Structure
        </p>
        <h1 className="mt-3 max-w-4xl font-display text-3xl font-black uppercase tracking-tight sm:text-5xl">
          Muhall Team – Halal Tournament Rules
        </h1>
        <p className="mt-4 max-w-3xl text-base leading-7 text-arena-muted">
          Under the BEYIM BATTLE ZONE Muhall format, a designated team enters free and plays under the same <Link href="/rules" className="text-brand hover:underline">competition rules</Link> as paying teams. It cannot receive a cash or withdrawable Coin prize. Check the stated conditions before entering.
        </p>
      </header>

      <section className="arena-panel rounded p-5 sm:p-8" aria-labelledby="conditions-heading">
        <h2 id="conditions-heading" className="font-display text-2xl font-bold uppercase text-brand">
          Tournament Conditions
        </h2>
        <ol className="mt-6 space-y-4">
          {conditions.map((condition, index) => (
            <li key={condition} className="flex gap-4 rounded border border-arena-border bg-arena-bg/70 p-4">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded border border-brand/50 bg-brand/10 font-mono text-sm font-bold text-brand">
                {index + 1}
              </span>
              <p className="pt-1 text-sm leading-6 text-arena-text/90">{condition}</p>
            </li>
          ))}
        </ol>
      </section>

      <aside className="mt-6 rounded border border-brand/60 bg-brand/10 p-5 sm:p-6" aria-labelledby="islamic-notice-heading">
        <h2 id="islamic-notice-heading" className="font-display text-xl font-bold uppercase text-brand">
          Islamic Notice
        </h2>
        <p className="mt-2 text-sm leading-6 text-arena-text/90">
          <strong>Islamic Notice:</strong> This structure follows a particular scholarly interpretation of Muhall participation. Its permissibility depends on fulfilling all applicable Shariah conditions and obtaining approval from a qualified Islamic scholar.
        </p>
      </aside>
    </main>
  );
}
