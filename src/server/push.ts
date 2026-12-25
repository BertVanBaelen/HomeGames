import { generateVAPIDKeys, sendNotification } from 'web-push';
import type { PushMessage } from '../shared/protocol.ts';
import type { Db, Device } from './db.ts';
import { KEEP_MS } from './plans.ts';

export interface Push {
  /** The public key a browser needs to sign up. */
  key: string;
  /** Resolves with the status the push service answered with. */
  send: (device: Device, message: PushMessage) => Promise<number>;
}

const HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com'];
const DOMAINS = ['.push.apple.com', '.notify.windows.com'];

/** A browser tells us where to send, so only the services that browsers use: we really do call what it says. */
export function pushService(endpoint: string): boolean {
  const url = URL.parse(endpoint);
  if (url?.protocol !== 'https:' || url.port || url.username || url.password) return false;
  return HOSTS.includes(url.hostname) || DOMAINS.some((domain) => url.hostname.endsWith(domain));
}

/** The keys are made at the first start and kept, because every signed-up device belongs to them. */
export function webPush(db: Db): Push {
  let keys = db.pushKeys();
  if (!keys) db.savePushKeys((keys = generateVAPIDKeys()));
  const { publicKey, privateKey } = keys;
  return {
    key: publicKey,
    async send({ endpoint, p256dh, auth, origin }, message) {
      // Apple refuses localhost as a contact address, which only comes up while developing.
      const subject = origin.startsWith('https:') ? origin : 'mailto:homegames@localhost';
      const TTL = Math.max(60, Math.ceil((message.at + KEEP_MS - Date.now()) / 1000));
      try {
        const options = { vapidDetails: { subject, publicKey, privateKey }, TTL, urgency: 'high' as const, timeout: 10_000 };
        return (await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), options)).statusCode;
      } catch (err) {
        const { statusCode } = err as { statusCode?: number };
        if (statusCode) return statusCode;
        throw err;
      }
    },
  };
}
