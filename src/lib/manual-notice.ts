export const noticePages = {
  notifications: "/dashboard/notifications",
  dashboard: "/dashboard",
  tournaments: "/dashboard/tournaments",
  teams: "/dashboard/teams",
  wallet: "/dashboard/wallet",
  settings: "/dashboard/settings"
} as const;

export function noticeDestination(type: string) {
  if (!type.startsWith("manual.")) return null;
  const key = type.slice(7);
  return Object.hasOwn(noticePages, key) ? noticePages[key as keyof typeof noticePages] : null;
}
