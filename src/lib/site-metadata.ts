import type { Metadata } from "next";

// Use the configured public host, never an incoming Host or preview header.
export const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://beyimbattle.vercel.app").origin;
export const brand = "BEYIM BATTLE ZONE";
export const pages = {
  "/": ["PUBG Mobile Tournaments in Pakistan", "Find solo, duo and squad PUBG Mobile tournaments in Pakistan. Compare entry fees, check registration times and follow verified match standings."],
  "/tournaments": ["Upcoming & Live PUBG Mobile Tournaments", "Browse upcoming and ongoing competitions by format, map and registration status. Check available slots, entry fees and prize pools before joining."],
  "/leaderboard": ["PUBG Mobile Leaderboard & Rankings", "Compare verified PUBG Mobile standings by tournament, season or format. See how total points, wins and eliminations determine the order."],
  "/rules": ["Tournament Rules & Scoring", "Review PUBG Mobile player ID rules, lobby check-in, fair play and the standard points for eliminations and placement."],
  "/halal": ["Halal Tournament Rules & Muhall Teams", "Read the platform's Muhall team conditions, free-entry rules, prize restrictions and notice about qualified scholarly review."],
  "/coins": ["Coins, Deposits & Withdrawals", "One Coin equals one Pakistani rupee (PKR). Check wallet limits, withdrawal fees and how to submit an Easypaisa or JazzCash receipt for manual review."],
  "/about": ["About the Platform & Player FAQ", "Learn how to join PUBG Mobile competitions in Pakistan, register a Duo or Squad, check your entry status and find room details after release."],
  "/contact": ["Contact Tournament Support", "Contact the team about a tournament dispute, deposit verification or sponsorship using the support form."],
  "/privacy": ["Privacy Policy", "Learn how account details, player identifiers, payment receipts and public competition results are handled."],
  "/terms": ["Terms & Conditions", "Read the terms for wallet balances, entry fees, cancellations, refunds and player conduct."],
} as const;

export type PublicPath = keyof typeof pages;

export function pageMetadata(path: PublicPath, filtered = false): Metadata {
  const [title, description] = pages[path];
  return publicMetadata(path, title, description, filtered);
}

export function publicMetadata(path: string, label: string, description: string, filtered = false): Metadata {
  const url = origin + path;
  const title = label + " | " + brand;
  const images = [{ url: origin + "/icons/app-v2-512.png", alt: brand + " logo", width: 512, height: 512 }];
  return {
    title: { absolute: title }, description,
    alternates: { canonical: url },
    robots: { index: !filtered, follow: true },
    openGraph: { type: "website", siteName: brand, title, description, url, images },
    twitter: { card: "summary", title, description, images },
  };
}
