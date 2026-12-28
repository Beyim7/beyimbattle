import { ArrowUpRight, CalendarClock, Crosshair, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LocalTime } from "@/components/ui/local-time";
import type { Match } from "./model";

type Summary = Pick<
  Match,
  | "title"
  | "mode"
  | "map"
  | "starts"
  | "status"
  | "capacity"
  | "used"
  | "confirmed"
  | "prizes"
  | "fee"
>;

export const cardStyle =
  "group flex min-w-0 flex-col overflow-hidden rounded border border-arena-border bg-arena-surface text-left text-sm text-arena-text transition-colors [overflow-wrap:anywhere] hover:border-brand/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand";

export function Slots({ m }: { m: Summary }) {
  const remaining = m.capacity - m.used;
  const held = m.used - m.confirmed;
  const unit = m.mode === "Solo" ? "player" : "team";
  return (
    <span className="block space-y-2 text-xs text-arena-muted">
      <span className="flex flex-wrap items-center justify-between gap-1">
        <span className="inline-flex items-center gap-1.5">
          <Users size={15} aria-hidden /> {m.used} / {m.capacity} {unit} slots
        </span>
        <strong className="text-arena-text">
          {remaining === 0 ? "Full" : remaining + " left"}
        </strong>
      </span>
      <span
        role="progressbar"
        aria-label="Slots occupied"
        aria-valuenow={m.used}
        aria-valuemin={0}
        aria-valuemax={m.capacity}
        className="flex h-1.5 overflow-hidden rounded-sm bg-arena-border"
      >
        <span
          className="bg-brand"
          style={{ width: (100 * m.confirmed) / m.capacity + "%" }}
        />
        {held > 0 && (
          <span
            className="bg-amber-300"
            style={{ width: (100 * held) / m.capacity + "%" }}
          />
        )}
      </span>
      <span className="flex flex-wrap gap-x-3 gap-y-1">
        <span className="text-brand">{m.confirmed} confirmed</span>
        {held > 0 && (
          <span className="text-amber-200">{held} reserved · fee review</span>
        )}
      </span>
    </span>
  );
}

export function EntryFee({ m }: { m: Summary }) {
  return m.fee
    ? m.fee.toLocaleString("en-US") +
        " Coins / " +
        (m.mode === "Solo" ? "player" : "team")
    : "Free";
}

export function MatchCard({
  m,
  admin,
  mine,
  wide,
  expired,
}: {
  m: Summary;
  admin?: boolean;
  mine?: Match["mine"];
  wide?: boolean;
  expired?: boolean;
}) {
  const upcoming = m.status === "Upcoming";
  const open = upcoming && !expired && m.used < m.capacity;
  const history = ["Completed", "Cancelled"].includes(m.status);
  const label = upcoming
    ? expired
      ? "Registration closed"
      : open
        ? "Registration open"
        : "Full"
    : m.status;
  return (
    <>
      <span
        className={
          "grid flex-1 gap-4 p-4 sm:p-5 " +
          (wide
            ? "md:grid-cols-2 md:items-center md:gap-10"
            : "content-between")
        }
      >
        <span className="block min-w-0">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-brand">
              <Crosshair aria-hidden size={17} />
              {m.mode} · {m.map}
            </span>
            <Badge tone={open || m.status === "Live" ? "brand" : "neutral"}>
              {label}
            </Badge>
          </span>
          <strong className="mb-2 mt-4 block font-display text-2xl font-black uppercase leading-tight">
            {m.title}
          </strong>
          <span className="flex items-center gap-2 text-xs text-arena-muted">
            <CalendarClock aria-hidden className="size-4 shrink-0" />
            <LocalTime value={m.starts} />
          </span>
        </span>
        <span className="block min-w-0 space-y-4">
          <span className="grid grid-cols-[2fr_3fr] gap-3 border-y border-arena-border py-3 text-xs text-arena-muted">
            <span>
              Entry fee
              <strong className="mt-1 block text-sm text-arena-text">
                <EntryFee m={m} />
              </strong>
            </span>
            <span>
              Rewards
              <strong className="mt-1 line-clamp-2 whitespace-pre-line text-sm text-brand">
                {m.prizes.trim() || "Not specified"}
              </strong>
            </span>
          </span>
          {history ? (
            <span className="block text-arena-muted">
              {m.confirmed} confirmed {m.mode === "Solo" ? "players" : "teams"}
            </span>
          ) : (
            <Slots m={m} />
          )}
        </span>
      </span>
      <span className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 border-t border-brand/25 bg-brand/5 px-4 py-2 font-bold text-brand transition-colors group-hover:bg-brand group-hover:text-arena-bg group-focus-visible:bg-brand group-focus-visible:text-arena-bg sm:px-5">
        {admin
          ? history
            ? "Review match"
            : "Manage match"
          : !history && mine
            ? mine === "Confirmed"
              ? "My entry · Confirmed"
              : "My entry · Fee pending"
            : m.status === "Completed"
              ? "View results"
              : open
                ? "View match & register"
                : "View match"}
        <ArrowUpRight size={17} aria-hidden />
      </span>
    </>
  );
}
