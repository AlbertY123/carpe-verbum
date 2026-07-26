/**
 * Offering to install the app.
 *
 * A page that meets the install criteria does not install itself. Chrome fires
 * `beforeinstallprompt` and waits for the site to do something with it; Safari
 * on iOS has no such event at all and requires the reader to find Share and
 * then "Add to Home Screen" unaided. Either way, an app that never mentions it
 * gets used in a browser tab forever, which loses the home screen icon, the
 * full screen window and reliable offline storage.
 *
 * So: a real button where Chrome allows one, short instructions where it does
 * not, and nothing at all once the app is already installed.
 */

let deferred = null;
const listeners = new Set();

/** True when running as an installed app rather than in a browser tab. */
export function isInstalled() {
  return globalThis.matchMedia?.('(display-mode: standalone)').matches
    || globalThis.navigator?.standalone === true;
}

/** iOS gives no install API, so it needs written instructions instead. */
export function isIosSafari() {
  const ua = globalThis.navigator?.userAgent || '';
  const iOS = /iPad|iPhone|iPod/.test(ua)
    // iPadOS reports as a Mac, so touch points are the giveaway.
    || (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1);
  const webkit = /WebKit/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return iOS && webkit;
}

/** What the app should show, if anything. */
export function installState() {
  if (isInstalled()) return 'installed';
  if (deferred) return 'ready';          // Chrome will let us prompt
  if (isIosSafari()) return 'manual';    // Safari needs instructions
  return 'none';
}

/** Show the browser's install dialog. Resolves to the user's choice. */
export async function promptInstall() {
  if (!deferred) return 'unavailable';
  const event = deferred;
  // The event can only be used once, so it is cleared before awaiting.
  deferred = null;
  event.prompt();
  const { outcome } = await event.userChoice;
  notify();
  return outcome;
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  for (const fn of listeners) fn(installState());
}

export function watch() {
  globalThis.addEventListener?.('beforeinstallprompt', (event) => {
    // Without this Chrome shows its own mini-infobar and the app never gets
    // to choose the moment.
    event.preventDefault();
    deferred = event;
    notify();
  });
  globalThis.addEventListener?.('appinstalled', () => {
    deferred = null;
    notify();
  });
}
