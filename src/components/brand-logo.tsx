import Image from "next/image";
import Link from "@/components/ui/app-link";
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
      <Image
        src="/brand/beyim-battle-logo-transparent.png"
        alt=""
        width={44}
        height={44}
        sizes="44px"
        className="h-10 w-10 shrink-0 object-contain"
      />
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
