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
type InstallStep =
  | "offer"
  | "ios-help"
  | "android-unavailable"
  | "unsupported-help";

interface InstallAppContextValue {
  isInstalled: boolean;
  installApp: () => void;
}

declare global {
  interface Window {
    __beyimDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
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

function openCurrentPageInChrome() {
  const currentUrl = new URL(window.location.href);
  const chromeIntent =
    `intent://${currentUrl.host}${currentUrl.pathname}${currentUrl.search}` +
    "#Intent;scheme=https;package=com.android.chrome;end";
  window.location.assign(chromeIntent);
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
  const [installIssue, setInstallIssue] = useState<
    "event-unavailable" | "prompt-failed" | null
  >(null);
  const [serviceWorkerStatus, setServiceWorkerStatus] = useState<
    "checking" | "registered" | "unavailable" | "failed"
  >("checking");

  useEffect(() => {
    const currentPlatform = getInstallPlatform();
    const isMobileLayout = window.matchMedia("(max-width: 767px)").matches;
    const displayMode = window.matchMedia("(display-mode: standalone)");

    setPlatform(currentPlatform);
    setIsInstalled(isStandaloneApp());

    if (window.__beyimDeferredInstallPrompt) {
      deferredPrompt.current = window.__beyimDeferredInstallPrompt;
    }

    if ("serviceWorker" in navigator && window.isSecureContext) {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then(() => setServiceWorkerStatus("registered"))
        .catch(() => setServiceWorkerStatus("failed"));
    } else {
      setServiceWorkerStatus("unavailable");
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const installEvent = event as BeforeInstallPromptEvent;
      deferredPrompt.current = installEvent;
      window.__beyimDeferredInstallPrompt = installEvent;
      setInstallIssue(null);
    };
    const onAppInstalled = () => {
      deferredPrompt.current = null;
      window.__beyimDeferredInstallPrompt = null;
      setIsInstalled(true);
      setIsOpen(false);
    };
    const syncInstalledState = () => {
      if (isStandaloneApp()) {
        setIsInstalled(true);
        setIsOpen(false);
      }
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    window.addEventListener("pageshow", syncInstalledState);
    displayMode.addEventListener("change", syncInstalledState);
    document.addEventListener("visibilitychange", syncInstalledState);

    const isAuthenticationFlow =
      /^\/(login|register|forgot-password|reset-password|onboarding)(\/|$)/.test(
        window.location.pathname
      );
    const shouldOfferInstall =
      isMobileLayout &&
      !isStandaloneApp() &&
      currentPlatform !== "unsupported" &&
      !isAuthenticationFlow &&
      !readDismissal();

    const autoOpenTimer = shouldOfferInstall
      ? window.setTimeout(() => setIsOpen(true), 900)
      : undefined;

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      window.removeEventListener("pageshow", syncInstalledState);
      displayMode.removeEventListener("change", syncInstalledState);
      document.removeEventListener("visibilitychange", syncInstalledState);
      if (autoOpenTimer !== undefined) window.clearTimeout(autoOpenTimer);
    };
  }, []);

  const closePrompt = useCallback((remember = true, duration?: number) => {
    if (remember) rememberDismissal(duration);
    setIsOpen(false);
    setIsInstalling(false);
    setStep("offer");
  }, []);

  const installApp = useCallback(async () => {
    if (isInstalled) return;

    if (platform === "ios-safari") {
      setInstallIssue(null);
      setStep("ios-help");
      setIsOpen(true);
      return;
    }

    if (platform !== "android") {
      setStep("unsupported-help");
      setIsOpen(true);
      return;
    }

    const installPrompt =
      deferredPrompt.current ?? window.__beyimDeferredInstallPrompt ?? null;
    if (!installPrompt) {
      setInstallIssue("event-unavailable");
      setStep("android-unavailable");
      setIsOpen(true);
      return;
    }

    deferredPrompt.current = null;
    window.__beyimDeferredInstallPrompt = null;
    setInstallIssue(null);
    setIsInstalling(true);

    try {
      // Call prompt() synchronously from this user gesture; do not await other work first.
      const promptResult = installPrompt.prompt();
      await promptResult;
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setIsInstalled(true);
        setIsOpen(false);
      } else {
        closePrompt(true, NATIVE_PROMPT_DISMISSAL_MS);
      }
    } catch {
      setInstallIssue("prompt-failed");
      setStep("android-unavailable");
      setIsOpen(true);
    } finally {
      setIsInstalling(false);
    }
  }, [closePrompt, isInstalled, platform]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePrompt(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closePrompt, isOpen]);

  return (
    <InstallAppContext.Provider value={{ isInstalled, installApp }}>
      {children}
      {isOpen && !isInstalled && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:items-center sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closePrompt(true);
          }}
        >
          <section
            aria-labelledby="install-app-title"
            aria-modal="true"
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-brand/30 bg-[#0B120D] p-5 shadow-2xl shadow-black/50 sm:p-6"
            role="dialog"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl border border-brand/20 bg-[#050806] p-2">
                  <Image
                    src="/icons/app-v2-512.png"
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
                    MAYBE LATER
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

            {step === "android-unavailable" && (
              <div className="space-y-4">
                <p className="text-sm leading-6 text-[#8EA093]">
                  {installIssue === "prompt-failed"
                    ? "The browser rejected the native installation request. No installation was started."
                    : !window.isSecureContext
                      ? "A secure HTTPS context is required for web app installation. This page is not currently in a secure context."
                      : serviceWorkerStatus === "failed"
                        ? "The browser could not register this app’s service worker, which may prevent installation eligibility."
                        : serviceWorkerStatus === "unavailable"
                          ? "This browser context does not support secure service workers, which may prevent installation eligibility."
                          : "This browser has not provided its native installation event for this page, so a direct install prompt is not currently available."}
                </p>
                <div className="rounded-xl border border-white/10 bg-[#050806] p-4 text-sm leading-6 text-[#F4F7F4]">
                  <p>
                    Browser install-event status: <span className="font-semibold">{installIssue === "prompt-failed" ? "received, but prompt failed" : "not received"}</span>.
                    Service worker: <span className="font-semibold">{serviceWorkerStatus}</span>.
                  </p>
                  <p className="mt-2 text-[#8EA093]">
                    If the native event is missing, the browser does not expose its specific eligibility decision. Embedded browser tabs can also suppress installation events. The app cannot open a native prompt until the browser sends that event; try the full Chrome browser or retry once BEYIM BATTLE is eligible.
                  </p>
                </div>
                <button
                  className="min-h-11 w-full rounded-lg border border-brand/40 bg-brand/10 px-4 py-3 text-sm font-black tracking-[0.12em] text-brand hover:bg-brand/15"
                  onClick={openCurrentPageInChrome}
                  type="button"
                >
                  OPEN IN CHROME
                </button>
                <button
                  className="min-h-11 w-full rounded-lg bg-[#A3FF12] px-4 py-3 text-sm font-black tracking-[0.12em] text-[#050806] hover:bg-[#b7ff49]"
                  onClick={() => void installApp()}
                  type="button"
                >
                  TRY AGAIN
                </button>
                <button
                  className="min-h-10 w-full rounded-lg px-4 py-2 text-sm font-semibold text-[#8EA093] hover:bg-white/5 hover:text-[#F4F7F4]"
                  onClick={() => closePrompt(false)}
                  type="button"
                >
                  CLOSE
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
