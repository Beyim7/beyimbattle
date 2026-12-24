import { authDestination } from "@/lib/auth-destination";
import { redirect } from "next/navigation";
import { getViewerContext } from "@/lib/auth";
import { MfaGateClient } from "@/components/admin/mfa-gate-client";

export const metadata = {
  title: "Admin MFA Verification | BEYIM BATTLE ZONE",
};

export default async function AdminMfaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const viewer = await getViewerContext();
  if (!viewer.user) {
    redirect("/login?next=/admin");
  }
  if (!viewer.isAdmin) {
    redirect("/dashboard?error=unauthorized");
  }
  if (viewer.aal.currentLevel === "aal2") {
    const next = authDestination((await searchParams).next, "/admin");
    redirect(next.split(/[?#]/)[0].replace(/\/$/, "") === "/admin/mfa" ? "/admin" : next);
  }

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-xl flex-col justify-center px-4 py-12">
      <div className="arena-panel rounded-md p-6 sm:p-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-brand">
          ● Admin AAL2 Security Gate
        </p>
        <h1 className="mt-2 font-display text-3xl font-black uppercase tracking-tight text-arena-text">
          Two-Factor Verification Required
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Administrative routes and financial approvals require a verified TOTP authenticator session (AAL2).
        </p>

        <MfaGateClient hasVerifiedFactors={viewer.aal.verifiedTotpCount > 0} />
      </div>
    </main>
  );
}
