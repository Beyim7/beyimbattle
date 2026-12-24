"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function PasswordInput({ className, ...props }: Omit<ComponentProps<typeof Input>, "type">) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const hide = () => setShown(false);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", hide);
    const timer = setTimeout(hide, 15000);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", hide);
      clearTimeout(timer);
    };
  }, [shown]);
  return (
    <div className="relative">
      <Input {...props} type={shown ? "text" : "password"} spellCheck={false}
        autoCapitalize="none" autoCorrect="off" className={cn("pr-12", className)} />
      <button type="button" aria-controls={props.id} disabled={props.disabled}
        aria-label={shown ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-arena-muted hover:text-brand"
        onClick={() => setShown(!shown)}>
        {shown ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
      </button>
    </div>
  );
}
