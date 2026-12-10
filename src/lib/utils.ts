import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPkr(amount: number | string | null | undefined): string {
  const num = typeof amount === "string" ? Number(amount) : (amount ?? 0);
  const safe = Number.isFinite(num) ? Math.trunc(num) : 0;
  return `PKR ${safe.toLocaleString("en-PK")}`;
}

export function formatDatePkt(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return "TBD";
  const d = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return "TBD";
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Karachi",
  }).format(d) + " PKT";
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

export const TOURNAMENT_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  published: "Upcoming",
  registration_open: "Registration Open",
  registration_closed: "Registration Closed",
  ongoing: "Live",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function getTournamentStatusLabel(status: string): string {
  return TOURNAMENT_STATUS_LABELS[status] ?? status;
}

export const PUBG_MAPS = [
  "Erangel",
  "Miramar",
  "Sanhok",
  "Vikendi",
  "Livik",
  "Karakin",
  "Nusa",
  "Rondo",
] as const;

export const TOURNAMENT_TYPES = ["solo", "duo", "squad"] as const;
export const MATCH_PERSPECTIVES = ["TPP", "FPP"] as const;
