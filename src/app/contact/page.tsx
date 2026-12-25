import Link from "@/components/ui/app-link";
import { Breadcrumbs } from "@/components/site-schema";
import { pageMetadata } from "@/lib/site-metadata";
import { failed } from "@/lib/query-status";
import { createClient } from "@/lib/supabase/server";
import { ContactForm } from "@/components/contact/contact-form";
import { SupportEmail, SupportWhatsApp } from "@/components/contact/support-links";

export const metadata = pageMetadata("/contact");

export const dynamic = "force-dynamic";

export default async function ContactPage() {
  const supabase = await createClient();
  const { data: settings, error } = await supabase
    .from("platform_settings")
    .select("location_label")
    .eq("id", true)
    .maybeSingle();

  failed("headquarters location", error);
  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <Breadcrumbs path="/contact" />
      <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">
        ● Support &amp; Operations
      </p>
      <h1 className="mt-2 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
        Contact BEYIM BATTLE ZONE
      </h1>
      <p className="mt-2 text-sm text-arena-muted">
        Use this form for tournament disputes, deposit verification or sponsorship enquiries. For a match issue, include the tournament name, match time and time zone. For a <Link href="/coins" className="text-brand hover:underline">wallet request</Link>, include the date and status. Never send passwords, one-time codes or room credentials.
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
          <div className="arena-panel rounded p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-arena-muted">
              Headquarters
            </p>
            <p className="mt-1 font-mono text-sm font-bold text-brand">
              {settings?.location_label ?? "ISLAMABAD, PAKISTAN"}
            </p>
          </div>
          <div className="arena-panel rounded p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-arena-muted">
              Support Email
            </p>
            <p className="mt-1 font-mono text-sm text-arena-text">
              <SupportEmail />
            </p>
          </div>
          <div className="arena-panel rounded p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-arena-muted">
              WhatsApp
            </p>
            <p className="mt-1 font-mono text-sm text-arena-text">
              <SupportWhatsApp />
            </p>
          </div>
        </div>

        <div className="arena-panel rounded p-6 lg:col-span-2">
          <ContactForm />
        </div>
      </div>
    </main>
  );
}
