import { epoch } from "./timezone";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const pkr = new Intl.NumberFormat("en-PK");

export function formatPkr(amount: number | string | null | undefined): string {
  const num = typeof amount === "string" ? Number(amount) : (amount ?? 0);
  const safe = Number.isFinite(num) ? Math.trunc(num) : 0;
  return `PKR ${pkr.format(safe)}`;
}

export interface TimeParts {
  date: string;
  hour: string;
  minute: string;
  meridiem: "AM" | "PM";
}

/** Convert the form's canonical 24-hour wall clock to accessible 12-hour controls. */
export function wallClockTo12HourParts(value: string): TimeParts {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return { date: "", hour: "12", minute: "00", meridiem: "AM" };
  const hour24 = Number(match[2]);
  const minute = Number(match[3]);
  if (hour24 > 23 || minute > 59) return { date: "", hour: "12", minute: "00", meridiem: "AM" };
  return {
    date: match[1],
    hour: String(hour24 % 12 || 12).padStart(2, "0"),
    minute: match[3],
    meridiem: hour24 >= 12 ? "PM" : "AM",
  };
}

/** Rebuild the canonical wall clock from the date, 12-hour time and explicit AM/PM selection. */
export function hourPartsToWallClock(
  date: string,
  hour: string,
  minute: string,
  meridiem: string,
): string {
  const hour12 = Number(hour);
  const minuteNumber = Number(minute);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)
      || !Number.isInteger(hour12) || hour12 < 1 || hour12 > 12
      || !Number.isInteger(minuteNumber) || minuteNumber < 0 || minuteNumber > 59
      || (meridiem !== "AM" && meridiem !== "PM")) return "";
  const hour24 = (hour12 % 12) + (meridiem === "PM" ? 12 : 0);
  return `${date}T${String(hour24).padStart(2, "0")}:${String(minuteNumber).padStart(2, "0")}`;
}

export function isValidTournamentEventOrder(opensAt: string, closesAt: string, startsAt: string): boolean {
  const opens = epoch(opensAt);
  const closes = epoch(closesAt);
  const starts = epoch(startsAt);
  return opens < closes && closes <= starts;
}

export function isValidMatchEventOrder(matchStartsAt: string, credentialsReleaseAt: string): boolean {
  const starts = epoch(matchStartsAt);
  const release = epoch(credentialsReleaseAt);
  return release <= starts;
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
