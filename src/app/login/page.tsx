import { redirect } from "next/navigation";
import { getViewerContext } from "@/lib/auth";
import { LoginForm } from "@/components/auth/login-form";

export const metadata = {
  title: "Sign In | BEYIM BATTLE ZONE",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; message?: string }>;
}) {
  const viewer = await getViewerContext();
  const params = await searchParams;
  if (viewer.user && params.next !== "/admin") {
    redirect(viewer.profile?.profile_complete ? "/dashboard" : "/onboarding");
  }

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-md flex-col justify-center px-4 py-12">
      <div className="arena-panel rounded-md p-6 sm:p-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-brand">
          ● Player Access
        </p>
        <h1 className="mt-2 font-display text-3xl font-black uppercase tracking-tight text-arena-text">
          Sign in to the zone
        </h1>
        <p className="mt-1 text-sm text-arena-muted">
          Enter your credentials or continue with Google to join lobbies and manage your wallet.
        </p>

        <LoginForm
          nextPath={params.next}
          initialError={params.error}
          initialMessage={params.message}
        />
      </div>
    </main>
  );
}
