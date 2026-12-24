import type { Metadata } from "next";

export const origin = "https://beyimbattle.vercel.app";
export const brand = "BEYIM BATTLE ZONE";
export const pages = {
  "/": ["PUBG Mobile Tournaments in Pakistan", "Find solo, duo and squad PUBG Mobile tournaments in Pakistan. Compare entry fees, check registration times and follow verified match standings."],
  "/tournaments": ["Upcoming & Live PUBG Mobile Tournaments", "Browse upcoming and ongoing competitions by format, map and registration status. Check available slots, entry fees and prize pools before joining."],
  "/leaderboard": ["PUBG Mobile Leaderboard", "Compare verified standings by tournament, season and format. See matches played, wins, eliminations, placement points and total points."],
  "/rules": ["Tournament Rules & Scoring", "Review PUBG Mobile device requirements, player ID rules, lobby check-in, fair play and the standard points for eliminations and placement."],
  "/halal": ["Halal Tournament Rules & Muhall Teams", "Read the platform's Muhall team conditions, free-entry rules, prize restrictions and notice about qualified scholarly review."],
  "/coins": ["Coins, Deposits & Withdrawals", "Understand the 1 Coin to 1 PKR balance, how to submit a deposit receipt and how withdrawal requests are reviewed."],
  "/about": ["About the Platform", "Learn how BEYIM BATTLE ZONE brings PUBG Mobile players in Pakistan together for solo, duo and squad competitions."],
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
