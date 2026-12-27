import Image from "next/image";
import Link from "@/components/ui/app-link";
import { ArrowUpRight, CalendarClock, Users } from "lucide-react";
import type { Tables } from "@/types/database";
import { getPublicStorageUrl, isStorageBanner } from "@/lib/storage";
import { registrationLabel } from "@/lib/home-tournaments";
import { formatPkr, getTournamentStatusLabel } from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { LocalTime } from "@/components/ui/local-time";

type Entry = Pick<Tables<"tournaments">,
  "title" | "slug" | "season" | "banner_url" | "map_name" | "match_type" | "tournament_type" |
  "registration_opens_at" | "registration_closes_at" | "registration_status" | "status" |
  "tournament_starts_at" | "prize_pool" | "entry_fee" | "registered_slots" | "total_slots">;

export function TournamentCard({ event, now }: { event: Entry; now: number }) {
  const status = registrationLabel(event, now);
  const banner = getPublicStorageUrl("tournament-banners", event.banner_url);
  const left = Math.max(0, event.total_slots - event.registered_slots);
  const open = status === "registration_open";
  return (
    <Link href={`/tournaments/${event.slug}`} className="group arena-panel-interactive flex min-w-0 flex-col overflow-hidden rounded">
      <div className="relative isolate aspect-[16/6] overflow-hidden border-b border-arena-border bg-arena-bg">
        {banner ? (
          <Image src={banner} alt="" fill sizes="(min-width: 1280px) 390px, (min-width: 768px) 50vw, 100vw"
            unoptimized={!isStorageBanner(banner)} className="object-cover" />
        ) : (
          <Image src="/images/hero-arena.jpg" fill alt="" sizes="(min-width: 1280px) 390px, (min-width: 768px) 50vw, 100vw" className="object-cover" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-arena-surface via-arena-bg/20 to-black/30" />
        <div className="absolute inset-x-4 bottom-3 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold uppercase tracking-widest">{event.season}</span>
          <Badge className="bg-arena-bg" tone={statusToTone(status)}>{status === "full" ? "Full" : getTournamentStatusLabel(status)}</Badge>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <p className="font-mono text-xs font-bold uppercase tracking-wider text-brand">
          {event.tournament_type} · {event.map_name} · {event.match_type}
        </p>
        <h3 className="my-2 break-words font-display text-2xl font-black uppercase">{event.title}</h3>
        <p className="mb-4 flex items-center gap-2 text-sm text-arena-muted">
          <CalendarClock aria-hidden className="size-4 shrink-0" />
          <span>{status === "ongoing" ? "Started" : "Starts"} <LocalTime value={event.tournament_starts_at} /></span>
        </p>
        <div className="mt-auto grid grid-cols-2 gap-3 border-y border-arena-border py-3 text-xs text-arena-muted">
          <div>Entry fee<strong className="block text-base text-arena-text">{Number(event.entry_fee) === 0 ? "Free" : formatPkr(event.entry_fee)}</strong></div>
          <div>Prize pool<strong className="block text-base text-brand">{formatPkr(event.prize_pool)}</strong></div>
        </div>
        <div className="my-4">
          <div className="flex items-center gap-2 text-xs text-arena-muted">
            <Users aria-hidden className="size-4" />{event.registered_slots} / {event.total_slots} filled
            <strong className="ml-auto text-arena-text">{left} slots left</strong>
          </div>
          <div className="mt-2 h-1 bg-arena-border" aria-hidden>
            <div className="h-full bg-brand" style={{width: Math.min(100, 100 * event.registered_slots / Math.max(1,event.total_slots)) + "%"}} />
          </div>
        </div>
        <span className="flex min-h-11 items-center justify-between rounded border border-brand/40 bg-brand/5 px-4 text-sm font-bold text-brand transition-colors group-hover:bg-brand group-hover:text-arena-bg group-focus-visible:bg-brand group-focus-visible:text-arena-bg">
          {open ? "View lobby & register" : "View tournament details"} <ArrowUpRight className="size-4" aria-hidden />
        </span>
      </div>
    </Link>
  );
}
