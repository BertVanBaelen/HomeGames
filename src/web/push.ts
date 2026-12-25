import { useEffect, useState } from 'react';
import { useInApp } from './device.ts';
import { APPLE } from './Install.tsx';
import { post, request } from './server.ts';

/** What can be done about notifications on this device. */
export type PushState = 'unsupported' | 'install' | 'denied' | 'off' | 'on';

/** This device's sign-up, if any. Unlike `ready`, this also answers where there is no service worker. */
export const subscription = async (): Promise<PushSubscription | null> =>
  (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription() ?? null;

export function usePush() {
  const inApp = useInApp();
  const [key, setKey] = useState<string | null>(null);
  const [state, setState] = useState<PushState | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // An iPhone or iPad only gets notifications in the app on the home screen.
    if (APPLE && !inApp) return setState('install');
    if (!('PushManager' in window) || !('Notification' in window) || !navigator.serviceWorker) return setState('unsupported');
    let gone = false;
    const find = async () => {
      const { key } = await request('/api/push');
      const mine = key && Notification.permission !== 'denied' ? await subscription() : null;
      if (gone) return;
      setKey(key);
      setState(!key ? 'unsupported' : Notification.permission === 'denied' ? 'denied' : mine ? 'on' : 'off');
      // Said again at every visit: the server may have forgotten, or someone else may be signed in now.
      if (mine) await post('/api/device', mine.toJSON());
    };
    void find().catch(() => {});
    return () => void (gone = true);
  }, [inApp]);

  const toggle = async () => {
    setFailed(false);
    try {
      if (state === 'on') {
        const mine = await subscription();
        if (mine) {
          await post('/api/device/off', { endpoint: mine.endpoint });
          await mine.unsubscribe();
        }
        setState('off');
      } else {
        // Safari only asks when this is the first thing a tap does.
        if ((await Notification.requestPermission()) !== 'granted') return setState(Notification.permission === 'denied' ? 'denied' : 'off');
        const registration = await navigator.serviceWorker.ready;
        const mine = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        await post('/api/device', mine.toJSON());
        setState('on');
      }
    } catch {
      setFailed(true);
    }
  };
  return { state, failed, toggle: () => void toggle() };
}
