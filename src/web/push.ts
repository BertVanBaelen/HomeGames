import { useEffect, useState } from 'react';
import { useInApp } from './device.ts';
import { APPLE } from './Install.tsx';
import { post, request } from './server.ts';

/** This device's sign-up, if any. Unlike `ready`, this also answers where there is no service worker. */
export const subscription = async (): Promise<PushSubscription | null> =>
  (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription() ?? null;

/** A sign-up only works with the key it was made with, and a reinstall makes a new one. */
const sameKey = (mine: PushSubscription, key: string) => {
  const used = mine.options?.applicationServerKey;
  return !used || btoa(String.fromCharCode(...new Uint8Array(used))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === key;
};

/** Turns notifications on; null when they are on already or cannot be on here. */
export function usePush(say: (text: string) => void): (() => void) | null {
  const inApp = useInApp();
  /** The key of the server, only while notifications can still be turned on. */
  const [key, setKey] = useState<string | null>(null);

  useEffect(() => {
    // An iPhone or iPad only gets notifications in the app on the home screen.
    if ((APPLE && !inApp) || !('PushManager' in window) || !('Notification' in window) || !navigator.serviceWorker) return;
    let gone = false;
    const find = async () => {
      const { key } = await request('/api/push');
      if (!key || Notification.permission === 'denied') return;
      let mine = await subscription();
      if (mine && !sameKey(mine, key)) {
        await mine.unsubscribe();
        mine = null;
      }
      // Said again at every visit: the server may have forgotten, or someone else may be signed in now.
      const on = mine && (await post('/api/device', mine.toJSON()).then(() => true, () => false));
      if (!gone && !on) setKey(key);
    };
    void find().catch(() => {});
    return () => void (gone = true);
  }, [inApp]);

  const turnOn = async () => {
    try {
      // Safari only asks when this is the first thing a tap does.
      const allowed = await Notification.requestPermission();
      if (allowed === 'denied') {
        setKey(null);
        say('Meldingen zijn geweigerd. Sta ze toe in de instellingen van je browser.');
      }
      if (allowed !== 'granted') return;
      const registration = await navigator.serviceWorker.ready;
      const mine = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      // A sign-up the server does not know about would look "on" at the next visit.
      await post('/api/device', mine.toJSON()).catch(async (err) => {
        await mine.unsubscribe();
        throw err;
      });
      setKey(null);
      say('Meldingen staan aan');
    } catch {
      say('Meldingen lukken nu niet. Probeer het later opnieuw.');
    }
  };
  return key ? () => void turnOn() : null;
}
