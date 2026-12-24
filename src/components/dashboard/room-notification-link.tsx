import Link from "@/components/ui/app-link";

export function RoomNotificationLink({ matchId }: { matchId?: string | null }) {
  if (!matchId || !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(matchId)) return null;
  return (
    <Link className="inline-block py-1 text-xs font-bold uppercase text-brand hover:underline"
      href={"/dashboard/tournaments#room-" + matchId}>
      Open room details &rarr;
    </Link>
  );
}
