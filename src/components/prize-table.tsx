import { Trophy } from "lucide-react";
import type { PrizeStanding } from "@/types/database";

export function formatCoins(value: string) {
  return BigInt(value).toLocaleString("en-PK") + " Coins";
}

const medals = ["text-amber-300", "text-slate-300", "text-orange-400"];

export function PrizeTable({ entries }: { entries: PrizeStanding[] }) {
  return (
    <div className="rankings arena-panel overflow-hidden rounded">
      <table className="w-full table-fixed text-left text-sm">
        <caption className="sr-only">Tournament prize rankings in Coins</caption>
        <thead className="border-b border-arena-border text-[11px] uppercase tracking-wider text-arena-muted">
          <tr>
            <th scope="col" className="w-[16%] px-3 py-4">Rank</th>
            <th scope="col" className="px-3 py-4">Player</th>
            <th scope="col" className="w-[23%] px-3 py-4 text-right">Tournaments Won</th>
            <th scope="col" className="w-[32%] px-3 py-4 text-right">Total Prize Won</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-arena-border">
          {entries.map(row => {
            const medal = row.rank && medals[row.rank - 1];
            return (
              <tr key={row.username} className={medal ? "bg-brand/5" : "hover:bg-arena-elevated/50"}>
                <td className="px-3 py-4 font-mono font-bold">
                  <span className="inline-flex items-center gap-1">
                    {medal && <Trophy aria-hidden className={`size-4 ${medal}`} />}
                    {row.rank ? `#${row.rank}` : <span className="text-xs">Unranked</span>}
                  </span>
                </td>
                <td className="break-words px-3 py-4 font-bold text-arena-text">@{row.username}</td>
                <td data-label="Tournaments Won" className="px-3 py-4 text-right tabular-nums">{row.tournaments_won}</td>
                <td data-label="Total Prize Won" className="break-words px-3 py-4 text-right font-bold tabular-nums text-brand">
                  {formatCoins(row.coins)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
