import Link from "@/components/ui/app-link";
import { BrandLogo } from "@/components/brand-logo";
import { SupportLinks } from "@/components/contact/support-links";

export function Footer() {
  return (
    <footer className="border-t border-arena-border bg-arena-surface">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="space-y-4 md:col-span-2">
            <BrandLogo href="/" />
            <p className="max-w-md text-sm text-arena-muted">
              BEYIM BATTLE ZONE hosts PUBG Mobile esports tournaments for players in Pakistan.
              Explore Solo, Duo and Squad competitions and follow verified results.
            </p>
            <SupportLinks />
            <p className="font-mono text-xs uppercase tracking-[0.25em] text-brand">
              ISLAMABAD, PAKISTAN · SOLO · DUO · SQUAD
            </p>
          </div>

          <div>
            <h2 className="text-xs font-bold uppercase tracking-widest text-arena-text">
              Competition
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-arena-muted">
              <li>
                <Link href="/tournaments" className="hover:text-brand">
                  Tournaments
                </Link>
              </li>
              <li>
                <Link href="/leaderboard" className="hover:text-brand">
                  Leaderboard
                </Link>
              </li>
              <li>
                <Link href="/leaderboard?board=single" className="hover:text-brand">
                  Single Match Leaderboard
                </Link>
              </li>
              <li>
                <Link href="/halal" className="hover:text-brand">
                  Halal Tournament Rules
                </Link>
              </li>
              <li>
                <Link href="/coins" className="hover:text-brand">
                  Coins &amp; Wallet
                </Link>
              </li>
              <li>
                <Link href="/rules" className="hover:text-brand">
                  Rules &amp; Regulations
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-bold uppercase tracking-widest text-arena-text">
              Platform
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-arena-muted">
              <li>
                <Link href="/about" className="hover:text-brand">
                  About Us
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-brand">
                  Contact &amp; Support
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="hover:text-brand">
                  Player Dashboard
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-brand">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-brand">
                  Terms &amp; Conditions
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-arena-border pt-6 text-xs text-arena-muted sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} BEYIM BATTLE ZONE. All rights reserved.</p>
          <p>1 Coin = 1 PKR · Easypaisa &amp; JazzCash Manual Verification</p>
        </div>
      </div>
    </footer>
  );
}
