import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeading({
  title,
  description,
  eyebrow,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-2 text-sm font-medium text-arena-muted">{eyebrow}</p>
        )}
        <h1 className="font-display text-3xl font-semibold tracking-tight text-arena-text sm:text-4xl">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-arena-muted sm:text-base">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function SectionHeading({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="min-w-0">
        <h2 className="font-display text-xl font-semibold tracking-tight text-arena-text sm:text-2xl">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-sm leading-relaxed text-arena-muted">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function Surface({
  children,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-panel border border-arena-border bg-arena-surface p-4 shadow-panel sm:p-5",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  supporting,
  icon,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  supporting?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <Surface className={cn("min-w-0", className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-arena-muted">{label}</p>
        {icon && (
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-arena-elevated text-arena-muted">
            {icon}
          </span>
        )}
      </div>
      <p className="mt-3 break-words font-display text-2xl font-semibold tracking-tight text-arena-text sm:text-3xl">
        {value}
      </p>
      {supporting && (
        <div className="mt-1 text-sm text-arena-muted">{supporting}</div>
      )}
    </Surface>
  );
}

export function Alert({
  children,
  title,
  tone = "info",
  role,
  className,
}: {
  children: ReactNode;
  title?: ReactNode;
  tone?: "info" | "success" | "warning" | "error";
  role?: "alert" | "status";
  className?: string;
}) {
  const styles = {
    info: "bg-arena-elevated text-arena-text",
    success: "bg-brand/10 text-brand",
    warning: "bg-amber-400/10 text-amber-200",
    error: "bg-red-400/10 text-red-200",
  };

  return (
    <div
      role={role ?? (tone === "error" ? "alert" : "status")}
      className={cn("rounded-panel px-4 py-3 text-sm", styles[tone], className)}
    >
      {title && <p className="mb-1 font-semibold">{title}</p>}
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}

export function LoadingSkeleton({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "animate-pulse rounded-control bg-arena-elevated",
        className
      )}
      {...props}
    />
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-40 flex-col items-center justify-center rounded-panel border border-dashed border-arena-border bg-arena-surface px-5 py-8 text-center",
        className
      )}
    >
      {icon && (
        <span className="mb-3 grid h-10 w-10 place-items-center rounded-full bg-arena-elevated text-arena-muted">
          {icon}
        </span>
      )}
      <h2 className="font-display text-lg font-semibold tracking-tight text-arena-text">
        {title}
      </h2>
      {description && (
        <p className="mt-1 max-w-lg text-sm leading-relaxed text-arena-muted">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "We couldn’t load this content",
  description = "Please try again in a moment.",
  action,
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "rounded-panel border border-red-400/20 bg-red-400/5 px-5 py-6 text-center",
        className
      )}
    >
      <h2 className="font-display text-lg font-semibold tracking-tight text-arena-text">
        {title}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-arena-muted">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
