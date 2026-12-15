"use client";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

interface GoogleAuthButtonProps {
  loading: boolean;
  onClick: () => void;
}

function GoogleMark() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="size-5"
      viewBox="0 0 48 48"
    >
      <path
        fill="#4285F4"
        d="M43.611 20.083H42V20H24v8h11.303a12 12 0 0 1-4.754 6.04l6.19 5.238C40.331 35.826 44 30.255 44 24c0-1.341-.138-2.65-.389-3.917Z"
      />
      <path
        fill="#34A853"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.196l-6.19-5.238A11.95 11.95 0 0 1 24 36c-5.202 0-9.619-3.299-11.283-7.916l-6.522 5.025C9.505 39.556 16.227 44 24 44Z"
      />
      <path
        fill="#FBBC05"
        d="M12.717 28.084A11.94 11.94 0 0 1 12 24c0-1.42.25-2.78.694-4.084l-6.522-5.025A19.94 19.94 0 0 0 4 24c0 3.22.76 6.262 2.172 9.025Z"
      />
      <path
        fill="#EA4335"
        d="M24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.227 4 9.505 8.444 6.172 14.975l6.522 5.025C14.358 15.299 18.798 12 24 12Z"
      />
    </svg>
  );
}

export function GoogleAuthButton({ loading, onClick }: GoogleAuthButtonProps) {
  return (
    <Button
      type="button"
      variant="secondary"
      size="lg"
      className="relative w-full rounded-[4px] border-[#DADCE0] bg-white px-4 py-0 text-sm font-medium normal-case tracking-normal text-[#1F1F1F] shadow-none hover:border-[#DADCE0] hover:bg-[#F8F9FA] active:bg-[#F1F3F4] focus-visible:outline-brand disabled:cursor-not-allowed disabled:bg-white disabled:text-[#1F1F1F] disabled:opacity-50"
      onClick={onClick}
      disabled={loading}
      aria-busy={loading || undefined}
    >
      <span
        aria-hidden="true"
        className="absolute left-4 inline-flex size-5 items-center justify-center"
      >
        {loading ? (
          <Spinner className="size-5 text-[#4285F4]" label="Connecting to Google" />
        ) : (
          <GoogleMark />
        )}
      </span>
      <span>{loading ? "Connecting to Google..." : "Continue with Google"}</span>
    </Button>
  );
}
