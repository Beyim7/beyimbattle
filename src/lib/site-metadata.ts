import type { Metadata } from "next";

// Use the configured public host, never an incoming Host or preview header.
export const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://beyimbattle.vercel.app").origin;
export const brand = "BEYIM BATTLE ZONE";
export const pages = {
  "/": ["PUBG Mobile Tournaments in Pakistan", "BEYIM BATTLE ZONE is a PUBG Mobile esports platform for players in Pakistan. Find Solo, Duo and Squad tournaments, check entry rules and follow results."],
  "/tournaments": ["Upcoming & Live PUBG Mobile Tournaments", "Find PUBG Mobile competitions in Pakistan by format, map and registration status. Compare start times, available slots, entry fees and prize pools."],
  "/leaderboard": ["PUBG Mobile Leaderboard & Rankings", "See the top 100 PUBG Mobile prize winners. Search by username and compare confirmed tournament winnings in Coins by season or tournament."],
  "/rules": ["Tournament Rules & Scoring", "Review PUBG Mobile player ID rules, lobby check-in, fair play and the standard points for eliminations and placement."],
  "/halal": ["Halal Tournament Rules & Muhall Teams", "Read the platform's Muhall team conditions, free-entry rules, prize restrictions and notice about qualified scholarly review."],
  "/coins": ["Coins, Deposits & Withdrawals", "One Coin equals one Pakistani rupee (PKR). Check wallet limits, withdrawal fees and how to submit an Easypaisa or JazzCash receipt for manual review."],
  "/about": ["About Us & Player FAQ", "Learn how to enter a PUBG Mobile tournament in Pakistan, register a Duo or Squad and use Player Hub to check entry status and released match details."],
  "/contact": ["Contact Tournament Support", "Contact BEYIM BATTLE ZONE about a match dispute, deposit verification or sponsorship. Find the support form, WhatsApp number and email address."],
  "/privacy": ["Privacy Policy", "Learn how account details, player identifiers, payment receipts and public competition results are handled."],
  "/terms": ["Terms & Conditions", "Read the terms for wallet balances, entry fees, cancellations, refunds and player conduct."],
} as const;

export type PublicPath = keyof typeof pages;

export function listingMetadata(path: "/leaderboard" | "/tournaments", params: Record<string, string | string[] | undefined>) {
  const keys = path === "/tournaments" ? ["q", "mode", "status", "map"] : ["tournament", "q", "season", "mode"];
  const filtered = keys.some(key => [params[key]].flat().some(value => value?.trim()));
  const page = path === "/tournaments" && typeof params.page === "string" ? Number(params.page) : 1;
  if (!filtered && page > 1 && Number.isInteger(page) && Number.isSafeInteger(page * 12)) {
    return publicMetadata(path + "?page=" + page, "PUBG Mobile Tournaments – Page " + page,
      "Page " + page + " of upcoming and live PUBG Mobile tournaments in Pakistan. Check maps, entry fees and registration windows.");
  }
  return pageMetadata(path, filtered);
}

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
