import type { Json } from "@/types/database";

export type Entry = {
  id: string;
  label: string;
  confirmed: boolean;
  closed: "declined" | "withdrawn" | null;
  settlement: string | null;
  review:
    | {
        decision: string;
        actor: string;
        at: string;
        amount: number;
        evidence: string | null;
        provider: string | null;
      }[]
    | null;
  names: string[];
};
export type Match = {
  id: string;
  title: string;
  mode: "Solo" | "Duo" | "Squad";
  map: string;
  starts: string;
  deadline: string;
  capacity: number;
  used: number;
  hasEntries: boolean;
  myHistory: { at: string; state: string; payment: string | null }[];
  fee: number;
  budget: number;
  captainEntry: string | null;
  rules: string;
  prizes: string;
  revision: number;
  status: string;
  room: string;
  mine: "Pending" | "Confirmed" | null;
  notes: string | null;
  entries: Entry[];
  results: {
    position: number;
    name: string;
    label: string;
    coins: number;
    kills: number | null;
    paid: boolean;
    mine: boolean;
  }[];
};
export type Board = {
  matches: Match[];
  teams: { id: string; name: string; size: number }[];
};
export type Run = (
  action: string,
  data?: Record<string, Json>,
  confirmation?: string,
) => Promise<boolean>;
export const grid = "grid min-w-0 gap-4 sm:grid-cols-2";
export const actions = "flex flex-wrap items-center gap-2";
export const panel =
  "space-y-4 rounded border border-arena-border bg-arena-surface p-4 sm:p-5";
export const heading = "font-display text-lg font-bold uppercase";
