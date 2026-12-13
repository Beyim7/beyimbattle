import { cn } from "@/lib/utils";

type Tone = "brand" | "neutral";

const toneClasses: Record<Tone, string> = {
  brand: "border-brand/50 bg-brand/10 text-brand",
  neutral: "border-arena-borderStrong bg-arena-elevated text-arena-muted",
};

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider",
        toneClasses[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function statusToTone(status: string): Tone {
  switch (status) {
    case "registration_open":
    case "open":
    case "confirmed":
    case "approved":
    case "completed":
    case "ongoing":
    case "live":
      return "brand";
    case "pending":
    case "published":
    case "scheduled":
    case "in_progress":
      return "neutral";
    case "cancelled":
    case "rejected":
    case "failed":
    case "closed":
      return "neutral";
    default:
      return "neutral";
  }
}
