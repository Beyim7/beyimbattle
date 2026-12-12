import Link from "next/link";
import { cn } from "@/lib/utils";

export function BrandLogo({
  href = "/",
  compact = false,
  className,
}: {
  href?: string;
  compact?: boolean;
  className?: string;
}) {
  const content = (
    <span className={cn("inline-flex items-center gap-3 select-none", className)}>
      <span className="grid h-10 w-10 place-items-center rounded-control border border-brand-green/30 bg-brand-green/10 font-display text-xl font-black tracking-tight text-brand-green">
        B!
      </span>
      {!compact && (
        <span className="leading-tight">
          <span className="block font-display text-base font-black uppercase tracking-[0.2em] text-arena-text">
            BEYIM
          </span>
          <span className="block text-[10px] font-semibold uppercase tracking-[0.28em] text-arena-muted">
            BATTLE ZONE
          </span>
        </span>
      )}
    </span>
  );

  if (!href) return content;
  return (
    <Link href={href} className="inline-flex items-center focus-visible:outline-brand">
      {content}
    </Link>
  );
}
