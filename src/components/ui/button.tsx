import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-control font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-arena-bg disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45",
  {
    variants: {
      variant: {
        primary:
          "border border-brand bg-brand text-brand-dark shadow-sm hover:bg-brand-bright hover:border-brand-bright",
        secondary:
          "border border-arena-border bg-arena-elevated text-arena-text hover:border-arena-borderStrong hover:bg-arena-surface",
        ghost:
          "border border-transparent text-arena-muted hover:bg-arena-elevated hover:text-arena-text",
        danger:
          "border border-red-500/25 bg-red-500/10 text-red-300 hover:border-red-500/40 hover:bg-red-500/15",
      },
      size: {
        sm: "min-h-10 px-3.5 py-2 text-sm",
        md: "min-h-11 px-4 py-2.5 text-sm",
        lg: "min-h-12 px-5 py-3 text-base",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = "Button";
