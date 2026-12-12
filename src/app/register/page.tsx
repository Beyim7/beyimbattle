import { redirect } from "next/navigation";
import { getViewerContext } from "@/lib/auth";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata = {
  title: "Register | BEYIM BATTLE ZONE",
};

export default async function RegisterPage() {
  const viewer = await getViewerContext();
  if (viewer.user) {
    redirect(viewer.profile?.profile_complete ? "/dashboard" : "/onboarding");
  }

  return (
    <main className="public-page mx-auto flex min-h-[calc(100dvh-10rem)] max-w-md flex-col justify-center px-4 py-12">
      <div className="arena-panel rounded-md p-6 sm:p-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-brand">
          ● Join Pakistan PUBG Mobile Esports
        </p>
        <h1 className="mt-2 font-display text-3xl font-black uppercase tracking-tight text-arena-text">
          Create Player Account
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Register your handle to form squads, deposit PKR, and drop into competitive lobbies.
        </p>

        <RegisterForm />
      </div>
    </main>
  );
}
