import { cn } from "@/lib/utils";

type Tone = "brand" | "neutral" | "amber" | "red" | "blue";

const toneClasses: Record<Tone, string> = {
  brand: "bg-brand/10 text-brand",
  neutral: "bg-arena-elevated text-arena-muted",
  amber: "bg-amber-400/10 text-amber-300",
  red: "bg-red-400/10 text-red-300",
  blue: "bg-sky-400/10 text-sky-300",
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
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium leading-none",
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
      return "amber";
    case "cancelled":
    case "rejected":
    case "failed":
    case "closed":
      return "red";
    default:
      return "neutral";
  }
}
