import { z } from "zod";
import type { Tables } from "@/types/database";

export const sections = {
  notifications: "Support",
  finance: "Deposits & Wallet",
  registrations: "Registrations",
  tournaments: "Tournaments & Prizes",
  matches: "Matches & Results",
  users: "Users & Teams",
  "user-coins": "User Coins",
  leaderboard: "Leaderboard",
  settings: "Payment & Site",
  logs: "Audit & MFA",
} as const;

export type Section = keyof typeof sections;
export type View = "all" | "unread" | "pending" | "archived";
export type Counts = { unread: number; pending: number };
export type Badges = Partial<Record<Section, Counts>>;
export type Item = Tables<"admin_inbox_events"> & {
  section: Section;
  unread: boolean;
  archived: boolean;
};
export type Feed = { badges: Badges; items: Item[]; total: number };

// JSONB is untyped at the API boundary. Only known sections may become links.
const category = z.enum(Object.keys(sections) as [Section, ...Section[]]);
const count = z.number().int().nonnegative();
export const inboxFeed: z.ZodType<Feed> = z.object({
  total: count,
  badges: z.record(category, z.object({ unread: count, pending: count })),
  items: z.array(z.object({
    id: z.string().uuid(), revision: z.string().uuid(), source_id: z.string().uuid(),
    kind: z.string().regex(/^[a-z]+$/), section: category, stage: z.string(),
    happened_at: z.string().datetime({ offset: true }), unread: z.boolean(),
    pending: z.boolean(), archived: z.boolean(),
  })).max(30),
});

export function sectionOf(path: string): Section | "" {
  const key = path.split("/")[2];
  return Object.hasOwn(sections, key) ? key as Section : "";
}

export function countsFor(path: string, badges: Badges): Counts {
  const section = sectionOf(path);
  const keys = path === "/admin/inbox" ? Object.keys(sections) as Section[]
    : section === "tournaments" ? ["tournaments", "registrations"] as const
    : section ? [section] : [];
  const counts = { unread: 0, pending: 0 };
  for (const key of keys) {
    counts.unread += badges[key]?.unread ?? 0;
    counts.pending += badges[key]?.pending ?? 0;
  }
  return counts;
}

const titles: Record<string, string> = {
  contact: "Support message", ticket: "Support ticket", deposit: "Deposit request",
  withdrawal: "Withdrawal request", transaction: "Wallet transaction",
  registration: "Tournament registration", match: "Match", tournament: "Tournament",
  player: "New player account", team: "New team", security: "MFA activity",
};
const actions: Record<string, string> = {
  "team.captain_transferred": "Team captain changed",
  "team.member_removed": "Team member removed",
  "team.updated": "Team details updated",
  "user_role.updated": "Account role changed",
  "platform.settings_updated": "Platform settings updated",
  "payment.settings.updated": "Payment settings updated",
  "leaderboard.achievements_updated": "Leaderboard achievements updated",
  "wallet.adjustment": "Wallet adjustment",
  "wallet.credit": "Wallet credit",
  "wallet.reversal": "Wallet reversal",
  "tournament.manual_coins_credited": "Tournament coins credited",
  "registration.slot_assigned": "Lobby slot assigned",
  "registration.slot_released": "Lobby slot released",
  "match.participants_assigned": "Match participants assigned",
};

export function describe(item: Item) {
  const { kind, stage, section, source_id } = item;
  const status = stage.replaceAll("_", " ");
  let title = titles[kind] ?? actions[stage] ?? "Platform activity";
  let description = "Status: " + status + ". Open " + sections[section] + " for details.";
  if (kind === "audit" || kind === "security") description = "Review this change in " + sections[section] + ".";
  else if (kind === "transaction") {
    description = "Ledger status: " + status + ". Check the associated wallet activity.";
  } else if (stage === "review") {
    title = "Match results awaiting review";
    description = "Review the draft scores before publishing.";
  } else if (stage === "payout") {
    title = "Prize payout to review";
    description = "The completed tournament has an undistributed prize balance.";
  } else if (kind === "withdrawal" && stage === "approved") {
    description = "Approved. Complete the payout and record its reference.";
  } else if (stage === "published" && kind === "match") {
    description = "Scores have been published. Review the match results.";
  } else if (stage === "new" || stage === "open") {
    description = "A request is waiting for a response.";
  } else if (stage === "pending") {
    description = "Review this request and decide whether to approve it.";
  }
  const target = kind === "audit" || kind === "security" ? "" : "#inbox-" + kind + "-" + source_id;
  const focus = kind === "contact" || kind === "ticket" ? "?" + kind + "=" + source_id : "";
  return { title, description, href: "/admin/" + section + focus + target };
}
