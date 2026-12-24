import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ui/spinner";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-normal text-center font-bold tracking-wide transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-40 cursor-pointer",
  {
    variants: {
      variant: {
        primary: "bg-brand text-brand-dark hover:bg-brand-bright border border-brand",
        secondary:
          "bg-arena-surface text-arena-text border border-arena-borderStrong hover:bg-arena-elevated hover:border-brand/60",
        ghost: "text-arena-muted hover:text-arena-text hover:bg-arena-elevated",
        danger: "bg-red-400/5 text-red-300 border border-red-400/40 hover:border-red-300 hover:bg-red-400/10 hover:text-red-200",
      },
      size: {
        sm: "min-h-9 px-3 py-1.5 text-xs rounded",
        md: "min-h-10 px-4 py-2 text-sm rounded",
        lg: "min-h-12 px-6 py-3 text-sm uppercase tracking-wider rounded",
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
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
  loadingLabel?: string;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", loading = false, loadingLabel, children, disabled, onClick, ...props }, ref) => {
    const buttonBusy = loading;
    return (
      <button
        ref={ref}
        type={type}
        className={cn(buttonVariants({ variant, size, className }))}
        disabled={disabled || buttonBusy}
        aria-busy={buttonBusy || undefined}
        onClick={onClick}
        {...props}
      >
        {buttonBusy && <Spinner className="size-3.5" label="Processing" />}
        {buttonBusy && loadingLabel ? loadingLabel : children}
      </button>
    );
  }
);
Button.displayName = "Button";
