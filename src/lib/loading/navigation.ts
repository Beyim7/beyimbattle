export interface NavigationIntentOptions {
  target?: string | null;
  download?: boolean;
  button?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

export function isEligibleInternalNavigation(currentHref: string, destinationHref: string, options: NavigationIntentOptions = {}): boolean {
  if (options.button !== undefined && options.button !== 0) return false;
  if (options.metaKey || options.ctrlKey || options.shiftKey || options.altKey || options.download) return false;
  if (options.target && options.target !== "_self") return false;
  const destination = new URL(destinationHref, currentHref);
  const current = new URL(currentHref);
  return destination.origin === current.origin && (destination.pathname !== current.pathname || destination.search !== current.search);
}

export function shouldTrackNavigation(event: MouseEvent, currentHref: string): boolean {
  if (event.defaultPrevented) return false;
  const target = event.target;
  if (!(target instanceof Element)) return false;
  const anchor = target.closest("a[href]");
  if (!(anchor instanceof HTMLAnchorElement)) return false;
  return isEligibleInternalNavigation(currentHref, anchor.href, {
    target: anchor.target,
    download: anchor.hasAttribute("download"),
    button: event.button,
    metaKey: event.metaKey,
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
  });
}
