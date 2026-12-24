import Link from "@/components/ui/app-link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="arena-grid-bg grid min-h-[60vh] place-items-center px-4 py-16">
      <div className="arena-panel w-full max-w-xl rounded p-6 sm:p-10">
        <p className="arena-kicker">404 / BEYIM Battle Zone</p>
        <h1 className="mt-5 font-display text-4xl font-black uppercase">Page unavailable</h1>
        <p className="mt-3 text-arena-muted">Check the link or browse the latest tournaments.</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/tournaments" className={buttonVariants()}>Browse tournaments</Link>
          <Link href="/" className={buttonVariants({variant:"secondary"})}>Back home</Link>
        </div>
      </div>
    </main>
  );
}
