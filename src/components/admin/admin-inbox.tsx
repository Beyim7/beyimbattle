"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/app-link";
import { LocalTime } from "@/components/ui/local-time";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { countsFor, describe, sections, type View } from "@/lib/admin-inbox";
import { useInbox } from "./inbox-provider";

const views = { all: "All", unread: "Unread", pending: "Pending", archived: "Archived" } as const;

export function AdminInbox() {
  const { feed, busy, error, view, section, page, mark, refresh } = useInbox();
  const router = useRouter();
  const counts = countsFor("/admin/inbox", feed?.badges ?? {});
  function url(tab: View, category: string, index = 0) {
    const params = new URLSearchParams({ view: tab });
    if (category) params.set("section", category);
    if (index) params.set("page", String(index));
    return "/admin/inbox?" + params;
  }
  // The last item may be read or archived from another device.
  const last = feed ? Math.max(0, Math.ceil(feed.total / 30) - 1) : page;
  const redirect = page > last ? url(view, section, last) : "";
  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);
  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-black uppercase tracking-tight">Notifications</h1>
          <p role="status" className="mt-1 text-sm text-arena-muted">
            {feed ? `${counts.unread} unread · ${counts.pending} pending across all sections`
              : error ? "Inbox unavailable" : "Loading notifications…"}
          </p>
        </div>
        <Button type="button" size="sm" variant="secondary" disabled={busy || !counts.unread}
          onClick={() => void mark("all")}>Mark all as read</Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Notification filters" className="flex flex-wrap gap-1">
          {(Object.keys(views) as View[]).map(tab => (
            <Link key={tab} aria-current={tab === view ? "page" : undefined}
              href={url(tab, section)}
              className={`rounded px-3 py-2.5 text-xs font-bold ${tab === view ? "bg-brand text-brand-dark" : "bg-arena-elevated hover:text-brand"}`}>
              {views[tab]}
            </Link>
          ))}
        </nav>
        <div className="w-full sm:w-56">
          <Select aria-label="Notification category" value={section}
            onChange={e => router.push(url(view, e.target.value))}>
            <option value="">All sections</option>
            {Object.entries(sections).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
        </div>
      </div>
      {error && <p role="alert" className="text-sm">{error} <button type="button" className="text-brand underline" onClick={refresh}>Retry</button></p>}
      {feed && <>
        <div className="flex flex-wrap justify-between gap-2 text-xs text-arena-muted">
          <span>{feed.total} {feed.total === 1 ? "notification" : "notifications"}</span>
          <span>Pending actions stay visible until resolved.</span>
        </div>
        <ul className="space-y-3">
          {feed.items.map(item => {
            const { title, description, href } = describe(item);
            return (
              <li key={item.id} className={`arena-panel rounded border-l-2 p-4 sm:p-5 ${item.unread ? "border-l-brand" : "border-l-arena-border"}`}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-arena-muted">
                  <span className="font-bold uppercase tracking-wide">{sections[item.section]}</span>
                  <span className={item.unread ? "text-brand" : ""}>{item.unread ? "● Unread" : "Read"}</span>
                  {item.pending && <span className="font-semibold text-amber-400">Pending</span>}
                  <time dateTime={item.happened_at} className="sm:ml-auto"><LocalTime value={item.happened_at} /></time>
                </div>
                <h2 className="mt-2 font-display text-lg font-bold">{title}</h2>
                <p className="mt-1 text-sm text-arena-muted">{description}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold">
                  <Link href={href} className="py-2 text-brand hover:underline"
                    onClick={event => {
                      if (!item.unread || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      if (!busy) void mark("read", item).then(ok => { if (ok) router.push(href); });
                    }}>Open {sections[item.section]} ↗</Link>
                  {item.unread && <button type="button" className="py-2 hover:text-brand" disabled={busy}
                    onClick={() => void mark("read", item)}>Mark as read</button>}
                  {!item.pending && <button type="button" className="py-2 text-arena-muted hover:text-brand" disabled={busy}
                    onClick={() => void mark(item.archived ? "restore" : "archive", item)}>
                    {item.archived ? "Restore" : "Archive"}
                  </button>}
                </div>
              </li>
            );
          })}
        </ul>
        {!feed.items.length && !redirect && <p className="arena-panel rounded p-6 text-sm text-arena-muted">No notifications in this view.</p>}
        <div className="flex justify-between gap-4 text-sm text-brand">
          {page > 0 && <Link href={url(view, section, page - 1)}>← Previous</Link>}
          {(page + 1) * 30 < feed.total && <Link className="ml-auto" href={url(view, section, page + 1)}>Next →</Link>}
        </div>
      </>}
    </div>
  );
}
