import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { games } from '../shared/games/index.ts';
import type { Choice, Snapshot } from '../shared/protocol.ts';
import { nextSolo, playSolo, readSolo, resumeSolo, soloRoom, startSolo, stopSolo, type Solo } from '../shared/solo.ts';
import type { Send } from './server.ts';

/** What this device keeps, so you can play here without a connection. */
type Me = Snapshot['me'];
const ME = 'me', SOLO = 'solo';
export const remember = (me: Me) => localStorage.setItem(ME, JSON.stringify(me));
export const recall = (): Me | null => JSON.parse(localStorage.getItem(ME) ?? 'null');
export const forget = () => [ME, SOLO].forEach((key) => localStorage.removeItem(key));

/** Throws away the saved game when it breaks the page, for example because an update changed how it is saved. */
export function dropSolo(): boolean {
  const saved = localStorage.getItem(SOLO) !== null;
  localStorage.removeItem(SOLO);
  return saved;
}

const useHidden = () =>
  useSyncExternalStore((changed) => {
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, () => document.hidden);

/** The game you play alone. It goes on after closing the page, until it is finished. While it `waits` its clock stands still, and that of a race also while nobody can see it. */
export function useSolo(waits: boolean) {
  const [solo, setSolo] = useState<Solo | null>(() => {
    const saved = readSolo(localStorage.getItem(SOLO));
    return saved && resumeSolo(saved);
  });
  const hidden = useHidden(), still = waits || (hidden && solo !== null && !!games[solo.game].resume);
  const room = useMemo(() => solo && soloRoom(solo), [solo]);
  useEffect(() => {
    if (!solo || room!.result) return localStorage.removeItem(SOLO);
    // Right here and not through another render, because the page may be gone after this.
    localStorage.setItem(SOLO, JSON.stringify(still ? stopSolo(solo) : solo));
    const next = nextSolo(solo);
    if (!next || still) return;
    const wait = setTimeout(() => {
      const then = next.next();
      // Starting again after a stop goes first.
      setSolo((s) => (s === solo ? then : s));
    }, next.ms);
    return () => clearTimeout(wait);
  }, [solo, still]);
  useEffect(() => {
    if (!still) return;
    const stopped = Date.now();
    return () => setSolo((s) => s && resumeSolo(stopSolo(s, stopped)));
  }, [still]);
  const start = (choice: Choice) => setSolo(startSolo(choice));
  const play: Send = (msg) => setSolo((s) => s && playSolo(s, msg));
  return { room, start, play };
}

/** Puts the whole website on this device, or looks for a newer version. Also starts again after a download that broke off. */
export const keepOffline = () => void navigator.serviceWorker?.register('/sw.js').then((r) => r.update()).catch(() => {});

let mayReload = false, outdated = false, controlled = !!navigator.serviceWorker?.controller;
const refresh = () => mayReload && outdated && location.reload();
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  // The very first time it is the same version.
  outdated = controlled;
  controlled = true;
  refresh();
});
/** Loads the page again after an update, but only while this is on screen: nobody should lose what they typed to log in. */
export const useUpdates = () =>
  useEffect(() => {
    mayReload = true;
    refresh();
    return () => void (mayReload = false);
  }, []);

/** Keeps the screen on, because a phone that goes to sleep loses its connection and holds up the others. */
export function useAwake(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let lock: WakeLockSentinel | undefined, stopped = false;
    // The browser lets go by itself when the page is hidden.
    const hold = () => {
      if (document.hidden) return;
      navigator.wakeLock?.request('screen').then((l) => (stopped ? l.release() : void (lock = l))).catch(() => {});
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}

const APP = matchMedia('(display-mode: standalone)');
/** True inside the installed app. On a computer the open page can become the app. */
export function useInApp() {
  const inApp = useSyncExternalStore((changed) => {
    APP.addEventListener('change', changed);
    return () => APP.removeEventListener('change', changed);
  }, () => APP.matches);
  // Otherwise the device may throw everything away when it runs out of space.
  useEffect(() => void (inApp && navigator.storage?.persist?.()), [inApp]);
  return inApp;
}

export function useReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => void navigator.serviceWorker?.ready.then(() => setReady(true)), []);
  return ready;
}

interface InstallOffer extends Event {
  prompt: () => Promise<unknown>;
}
/** Chrome and Edge offer this early, and it works only once. */
let offer: InstallOffer | null = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  offer = e as InstallOffer;
});
/** False when the browser has no install screen of its own. */
export function install(): boolean {
  if (!offer) return false;
  void offer.prompt().catch(() => {});
  offer = null;
  return true;
}
