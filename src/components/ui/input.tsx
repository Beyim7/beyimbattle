import * as React from "react";
import { cn } from "@/lib/utils";

const fieldClassName =
  "w-full min-h-11 rounded-control border border-arena-border bg-arena-surface px-3.5 py-2.5 text-base text-arena-text shadow-sm outline-none transition-colors placeholder:text-arena-subtle hover:border-arena-borderStrong focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25 aria-[invalid=true]:border-red-400/70 aria-[invalid=true]:focus-visible:ring-red-400/25 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(fieldClassName, className)} {...props} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "min-h-28 w-full resize-y rounded-control border border-arena-border bg-arena-surface px-3.5 py-3 text-base text-arena-text shadow-sm outline-none transition-colors placeholder:text-arena-subtle hover:border-arena-borderStrong focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25 aria-[invalid=true]:border-red-400/70 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm",
      className
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      fieldClassName,
      "cursor-pointer",
      className
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";

export function Label({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn("mb-1.5 block text-sm font-medium text-arena-muted", className)}
      {...props}
    />
  );
}
