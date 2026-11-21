// Small safety rules for the admin panel, kept apart from the screens so they
// can be tested without a browser.

/**
 * A link the panel may open. Learners and instructors supply many of the links
 * shown here (assignment links, idea documents, lesson videos, community
 * links), so only plain web addresses are allowed: never javascript:, data:,
 * file: or anything else. Anything else gives undefined, so React renders no
 * href at all.
 */
export function safeHref(value) {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Opens a web link in a new tab without giving that tab access to this one. */
export function openSafe(value) {
  const href = safeHref(value);
  if (!href) throw new Error('That link is not a web address, so it was not opened.');
  window.open(href, '_blank', 'noopener,noreferrer');
}

/** How long an admin session may sit unused before it signs out. */
export const IDLE_LIMIT_MS = 30 * 60 * 1000;

/**
 * Signs out after a quiet spell. [now] and [onIdle] are injected so the rule
 * can be tested with a fake clock. Returns { touch, check }: call touch on
 * activity and check on a timer (and when the tab becomes visible again, since
 * a sleeping laptop may not run timers).
 */
export function createIdleWatch({ limitMs = IDLE_LIMIT_MS, now = () => Date.now(), onIdle }) {
  let last = now();
  let fired = false;
  return {
    touch() { if (!fired) last = now(); },
    check() {
      if (fired || now() - last < limitMs) return false;
      fired = true;
      onIdle();
      return true;
    },
  };
}

/**
 * The admin session used to be kept in localStorage, where it survived browser
 * restarts. It now lives in sessionStorage; this removes any copy left behind
 * by older versions of the panel. Returns how many were removed.
 */
export function clearLegacySessions(storage) {
  if (!storage) return 0;
  const stale = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (/^sb-.+-auth-token(-code-verifier)?$/.test(key || '')) stale.push(key);
  }
  stale.forEach(key => storage.removeItem(key));
  return stale.length;
}
