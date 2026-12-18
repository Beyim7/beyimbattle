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

const PKT_OFFSET_MINUTES = 5 * 60;
const PKT_INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Interpret a date/time form value as Pakistan Standard Time (UTC+05:00). */
export function pktInputToEpoch(value: string): number | null {
  const match = PKT_INPUT_PATTERN.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const utcMillis = Date.UTC(year, month - 1, day, hour, minute) - PKT_OFFSET_MINUTES * 60_000;
  const wallClock = new Date(utcMillis + PKT_OFFSET_MINUTES * 60_000);
  if (wallClock.getUTCFullYear() !== year || wallClock.getUTCMonth() !== month - 1
      || wallClock.getUTCDate() !== day || wallClock.getUTCHours() !== hour
      || wallClock.getUTCMinutes() !== minute) return null;
  return utcMillis;
}

/** Convert an ISO timestamp to the wall-clock representation used by PKT form controls. */
export function isoToPktInputValue(value: string | Date | null | undefined): string {
  if (!value) return "";
  const instant = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(instant)) return "";
  const pkt = new Date(instant + PKT_OFFSET_MINUTES * 60_000);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${pkt.getUTCFullYear()}-${pad(pkt.getUTCMonth() + 1)}-${pad(pkt.getUTCDate())}T${pad(pkt.getUTCHours())}:${pad(pkt.getUTCMinutes())}`;
}

/** Convert a PKT wall-clock form value back to the canonical UTC ISO timestamp. */
export function pktInputToIso(value: string): string {
  const instant = pktInputToEpoch(value);
  return instant === null ? "" : new Date(instant).toISOString();
}

export interface PktTimeParts {
  date: string;
  hour: string;
  minute: string;
  meridiem: "AM" | "PM";
}

/** Convert the form's canonical 24-hour PKT wall clock to accessible 12-hour controls. */
export function pktWallClockTo12HourParts(value: string): PktTimeParts {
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
export function pkt12HourPartsToWallClock(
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
  const opens = pktInputToEpoch(opensAt);
  const closes = pktInputToEpoch(closesAt);
  const starts = pktInputToEpoch(startsAt);
  return opens !== null && closes !== null && starts !== null && opens < closes && closes <= starts;
}

export function isValidMatchEventOrder(matchStartsAt: string, credentialsReleaseAt: string): boolean {
  const starts = pktInputToEpoch(matchStartsAt);
  const release = pktInputToEpoch(credentialsReleaseAt);
  return starts !== null && release !== null && release <= starts;
}

export function formatDatePkt(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return "TBD";
  const d = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return "TBD";
  const formatted = new Intl.DateTimeFormat("en-PK", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Karachi",
  }).format(d).replace(/\b(am|pm)\b/i, (meridiem) => meridiem.toUpperCase());
  return `${formatted} PKT`;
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
