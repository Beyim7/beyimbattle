import {authDestination} from "@/lib/auth-destination";
import { redirect } from "next/navigation";
import { getViewerContext } from "@/lib/auth";
import { OnboardingForm } from "@/components/auth/onboarding-form";

export const metadata = {
  title: "Complete Profile | BEYIM BATTLE ZONE",
};

export default async function OnboardingPage({searchParams}:{searchParams:Promise<{next?:string}>}) {
  const viewer = await getViewerContext();
  if (!viewer.user) {
    redirect("/login");
  }
  if (viewer.profile?.profile_complete) {
    redirect(authDestination((await searchParams).next));
  }

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-md flex-col justify-center px-4 py-12">
      <div className="arena-panel rounded-md p-6 sm:p-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-brand">
          ● Player Onboarding
        </p>
        <h1 className="mt-2 font-display text-3xl font-black uppercase tracking-tight text-arena-text">
          Claim Your Handle
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Choose your unique BEYIM username and enter your PUBG Mobile ID to unlock tournament registration.
        </p>

        <OnboardingForm />
      </div>
    </main>
  );
}
