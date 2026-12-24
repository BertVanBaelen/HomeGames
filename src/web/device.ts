import { useEffect, useMemo, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import type { GameId, Snapshot } from '../shared/protocol.ts';
import { nextSolo, playSolo, readSolo, soloRoom, startSolo, type Solo } from '../shared/solo.ts';
import type { Send } from './server.ts';

/** What this device keeps, so you can play here without a connection. */
type Me = Snapshot['me'];
const ME = 'me', SOLO = 'solo';
export const remember = (me: Me) => localStorage.setItem(ME, JSON.stringify(me));
export const recall = (): Me | null => JSON.parse(localStorage.getItem(ME) ?? 'null');
export const forget = () => [ME, SOLO].forEach((key) => localStorage.removeItem(key));

/** The game you play alone. It goes on after closing the page, until it is finished. */
export function useSolo() {
  const [solo, setSolo] = useState<Solo | null>(() => readSolo(localStorage.getItem(SOLO)));
  const room = useMemo(() => solo && soloRoom(solo), [solo]);
  useEffect(() => {
    if (!solo || room!.result) return localStorage.removeItem(SOLO);
    localStorage.setItem(SOLO, JSON.stringify(solo));
    const next = nextSolo(solo);
    if (!next) return;
    const wait = setTimeout(() => setSolo(next.next()), next.ms);
    return () => clearTimeout(wait);
  }, [solo]);
  const start = (game: GameId, region: string) => setSolo(startSolo(game, region));
  const play: Send = (msg) => setSolo((s) => s && playSolo(s, msg));
  return { room, start, play };
}

let registered: Promise<ServiceWorkerRegistration | undefined> | null = null;
/** Puts the whole website on this device, or looks for a newer version. The page reloads by itself after an update. */
export function keepOffline() {
  if (registered) return void registered.then((r) => r?.update()).catch(() => {});
  registered = new Promise((done) => registerSW({ immediate: true, onRegisteredSW: (_url, r) => done(r) }));
}

/** True inside the installed app. */
export const inApp = matchMedia('(display-mode: standalone)').matches;
// Otherwise the device may throw everything away when it runs out of space.
if (inApp) void navigator.storage?.persist?.();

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
