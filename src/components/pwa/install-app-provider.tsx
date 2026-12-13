"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Image from "next/image";
import { ArrowDownToLine, Share2, X } from "lucide-react";

const DISMISSED_UNTIL_KEY = "beyim-install-prompt-dismissed-until";
const DISMISSAL_PERIOD_MS = 14 * 24 * 60 * 60 * 1000;
const NATIVE_PROMPT_DISMISSAL_MS = 24 * 60 * 60 * 1000;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

type InstallPlatform = "android" | "ios-safari" | "unsupported";
type InstallStep = "offer" | "ios-help" | "android-help" | "unsupported-help";

interface InstallAppContextValue {
  isInstalled: boolean;
  openInstallPrompt: () => void;
}

const InstallAppContext = createContext<InstallAppContextValue | null>(null);

export function useInstallApp() {
  const context = useContext(InstallAppContext);
  if (!context) {
    throw new Error("useInstallApp must be used inside InstallAppProvider");
  }
  return context;
}

function isStandaloneApp() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator &&
      (navigator as Navigator & { standalone?: boolean }).standalone === true)
  );
}

function getInstallPlatform(): InstallPlatform {
  const ua = navigator.userAgent;
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  if (isIOS) {
    const isSafari =
      /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA/i.test(ua);
    return isSafari ? "ios-safari" : "unsupported";
  }

  if (/Android/i.test(ua)) return "android";
  return "unsupported";
}

function readDismissal() {
  try {
    const dismissedUntil = Number(localStorage.getItem(DISMISSED_UNTIL_KEY));
    return Number.isFinite(dismissedUntil) && dismissedUntil > Date.now();
  } catch {
    return false;
  }
}

function rememberDismissal(duration = DISMISSAL_PERIOD_MS) {
  try {
    localStorage.setItem(
      DISMISSED_UNTIL_KEY,
      String(Date.now() + duration)
    );
  } catch {
    // Storage can be unavailable in private browsing; the prompt still closes.
  }
}

export function InstallAppProvider({ children }: { children: ReactNode }) {
  const deferredPrompt = useRef<BeforeInstallPromptEvent | null>(null);
  const [platform, setPlatform] = useState<InstallPlatform>("unsupported");
  const [isInstalled, setIsInstalled] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<InstallStep>("offer");
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    const currentPlatform = getInstallPlatform();
    const isMobileLayout = window.matchMedia("(max-width: 767px)").matches;
    const installed = isStandaloneApp();

    setPlatform(currentPlatform);
    setIsInstalled(installed);

    if ("serviceWorker" in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Installation remains available in browsers that block service workers.
      });
    }

    const isAuthenticationFlow =
      /^\/(login|register|forgot-password|reset-password|onboarding)(\/|$)/.test(
        window.location.pathname
      );

    if (
      installed ||
      !isMobileLayout ||
      currentPlatform === "unsupported" ||
      isAuthenticationFlow
    ) {
      return;
    }

    const dismissed = readDismissal();
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      deferredPrompt.current = event as BeforeInstallPromptEvent;
    };
    const onAppInstalled = () => {
      deferredPrompt.current = null;
      setIsInstalled(true);
      setIsOpen(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    const autoOpenTimer = dismissed
      ? undefined
      : window.setTimeout(() => setIsOpen(true), 900);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      if (autoOpenTimer !== undefined) window.clearTimeout(autoOpenTimer);
    };
  }, []);

  const openInstallPrompt = useCallback(() => {
    if (isInstalled) return;
    setStep("offer");
    setIsOpen(true);
  }, [isInstalled]);

  const closePrompt = useCallback((remember = true, duration?: number) => {
    if (remember) rememberDismissal(duration);
    setIsOpen(false);
    setIsInstalling(false);
    setStep("offer");
  }, []);

  const installApp = useCallback(async () => {
    if (platform === "ios-safari") {
      setStep("ios-help");
      return;
    }

    if (platform !== "android") {
      setStep("unsupported-help");
      return;
    }

    const installPrompt = deferredPrompt.current;
    if (!installPrompt) {
      setStep("android-help");
      return;
    }

    deferredPrompt.current = null;
    setIsInstalling(true);

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setIsInstalled(true);
        setIsOpen(false);
      } else {
        closePrompt(true, NATIVE_PROMPT_DISMISSAL_MS);
      }
    } catch {
      setStep("android-help");
    } finally {
      setIsInstalling(false);
    }
  }, [closePrompt, platform]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePrompt(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closePrompt, isOpen]);

  return (
    <InstallAppContext.Provider value={{ isInstalled, openInstallPrompt }}>
      {children}
      {isOpen && !isInstalled && (
        <div
          className="fixed inset-0 z-[70] hidden items-end justify-center bg-black/75 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:items-center sm:p-5 max-md:flex"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closePrompt(true);
          }}
        >
          <section
            aria-labelledby="install-app-title"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-brand/30 bg-[#0B120D] p-5 shadow-2xl shadow-black/50 sm:p-6"
            role="dialog"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl border border-brand/20 bg-[#050806] p-2">
                  <Image
                    src="/brand/beyim-battle-logo-dark.png"
                    alt="BEYIM BATTLE logo"
                    width={44}
                    height={44}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.22em] text-brand">
                    BEYIM BATTLE
                  </p>
                  <h2
                    className="font-display text-lg font-black uppercase tracking-wide text-[#F4F7F4]"
                    id="install-app-title"
                  >
                    {step === "offer" ? "PLAY BEYIM BATTLE" : "INSTALL BEYIM BATTLE"}
                  </h2>
                </div>
              </div>
              <button
                aria-label="Maybe later"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[#8EA093] transition-colors hover:bg-white/5 hover:text-white"
                onClick={() => closePrompt(true)}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {step === "offer" && (
              <>
                <p className="mb-6 text-sm leading-6 text-[#8EA093]">
                  Install the app for faster access to tournaments, your wallet and your squad.
                </p>
                <div className="flex flex-col gap-2.5">
                  <button
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#A3FF12] px-4 py-3 text-sm font-black tracking-[0.12em] text-[#050806] transition-colors hover:bg-[#b7ff49] disabled:cursor-wait disabled:opacity-70"
                    disabled={isInstalling}
                    onClick={() => void installApp()}
                    type="button"
                  >
                    <ArrowDownToLine className="h-4 w-4" />
                    {isInstalling ? "OPENING INSTALLER…" : "INSTALL APP"}
                  </button>
                  <button
                    className="min-h-11 rounded-lg px-4 py-2 text-sm font-semibold text-[#8EA093] transition-colors hover:bg-white/5 hover:text-[#F4F7F4]"
                    onClick={() => closePrompt(true)}
                    type="button"
                  >
                    Maybe Later
                  </button>
                </div>
              </>
            )}

            {step === "ios-help" && (
              <div className="space-y-4">
                <p className="text-sm leading-6 text-[#8EA093]">
                  Add BEYIM BATTLE to your Home Screen from Safari:
                </p>
                <ol className="space-y-3 text-sm text-[#F4F7F4]">
                  <li className="flex items-center gap-3">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand/10 text-xs font-bold text-brand">1</span>
                    Tap <Share2 className="h-4 w-4 text-brand" aria-label="Share" /> <span>Share</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand/10 text-xs font-bold text-brand">2</span>
                    Choose <span className="font-semibold">Add to Home Screen</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand/10 text-xs font-bold text-brand">3</span>
                    Tap <span className="font-semibold">Add</span> to finish
                  </li>
                </ol>
                <button
                  className="min-h-11 w-full rounded-lg bg-[#A3FF12] px-4 py-3 text-sm font-black tracking-[0.12em] text-[#050806] hover:bg-[#b7ff49]"
                  onClick={() => closePrompt(true)}
                  type="button"
                >
                  DONE
                </button>
              </div>
            )}

            {step === "android-help" && (
              <div className="space-y-4">
                <p className="text-sm leading-6 text-[#8EA093]">
                  Your browser hasn&apos;t opened an install prompt yet. Use its menu to install:
                </p>
                <div className="rounded-xl border border-white/10 bg-[#050806] p-4 text-sm leading-6 text-[#F4F7F4]">
                  Open the browser menu <span className="font-bold text-brand">⋮</span>, then choose
                  <span className="font-semibold"> Install app</span> or
                  <span className="font-semibold"> Add to Home screen</span>.
                </div>
                <button
                  className="min-h-11 w-full rounded-lg bg-[#A3FF12] px-4 py-3 text-sm font-black tracking-[0.12em] text-[#050806] hover:bg-[#b7ff49]"
                  onClick={() => closePrompt(true)}
                  type="button"
                >
                  GOT IT
                </button>
              </div>
            )}

            {step === "unsupported-help" && (
              <div className="space-y-4">
                <p className="text-sm leading-6 text-[#8EA093]">
                  App installation isn&apos;t available in this browser. Open this site in Chrome on Android or Safari on iPhone and iPad to add it to your Home Screen.
                </p>
                <button
                  className="min-h-11 w-full rounded-lg bg-[#A3FF12] px-4 py-3 text-sm font-black tracking-[0.12em] text-[#050806] hover:bg-[#b7ff49]"
                  onClick={() => closePrompt(true)}
                  type="button"
                >
                  GOT IT
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </InstallAppContext.Provider>
  );
}
