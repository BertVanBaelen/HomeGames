import type { BrowserContext } from 'playwright-core';
import { expect, test } from 'vitest';
import { button, problems, shot, site } from './site.ts';

const KEY = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
const PUSH = { key: KEY, send: async () => 201 };
const BYTES = [...Buffer.from(KEY, 'base64url')];

/** A test browser has no push service, so the browser's side of signing up is played. `signedUpWith` is a sign-up from before. */
const playPush = (context: BrowserContext, { endpoint = 'https://fcm.googleapis.com/fcm/send/test', signedUpWith = null as number[] | null } = {}) =>
  context.addInitScript(
    ({ endpoint, signedUpWith }) => {
      let mine: object | null = null;
      const make = (key: number[] | null) => ({
        endpoint,
        options: { applicationServerKey: key && new Uint8Array(key).buffer },
        toJSON: () => ({ endpoint, keys: { p256dh: 'abc', auth: 'def' } }),
        unsubscribe: async () => (((window as any).unsubscribed = true), (mine = null), true),
      });
      if (signedUpWith) mine = make(signedUpWith);
      PushManager.prototype.subscribe = async () => (mine = make(null)) as any;
      PushManager.prototype.getSubscription = async () => mine as any;
      Object.defineProperty(Notification, 'permission', { get: () => 'default' });
      Notification.requestPermission = async () => 'granted';
    },
    { endpoint, signedUpWith },
  );

/** Needs a build and an installed Chrome, like the other browser tests. */
test('plan a game for later, accept it and start', async () => {
  const s = await site(), noor = (await s.visit('noor')).page, sam = (await s.visit('sam')).page;
  await button(noor, 'Uno').click();
  await noor.getByRole('radio', { name: '15' }).check();
  // The picture waits until the animation is over.
  await noor.waitForTimeout(900);
  await shot(noor, 'plan-when');
  await button(noor, /Nodig Sam uit/).click();
  await noor.getByText('Wacht op antwoord').waitFor();
  await sam.getByText(/Noor wil om \d\d:\d\d Uno spelen/).waitFor();
  await sam.waitForTimeout(900);
  await shot(sam, 'plan-incoming');
  await button(sam, 'Accepteren').click();
  await button(noor, 'Start').waitFor();
  await shot(noor, 'plan-card');
  await button(noor, 'Start').click();
  for (const page of [noor, sam]) await page.getByRole('heading', { name: 'Uno' }).waitFor();
  expect(problems).toEqual([]);
});

test('notifications go on with the button and off by logging out', async () => {
  const s = await site({ push: PUSH });
  const { page: noor, context } = await s.visit('noor');
  await playPush(context);
  await noor.reload();
  await button(noor, 'Meldingen aanzetten').waitFor();
  await shot(noor, 'plan-notifications-off');
  await button(noor, 'Meldingen aanzetten').click();
  await noor.getByText('Meldingen staan aan').waitFor();
  expect(await button(noor, 'Meldingen aanzetten').count()).toBe(0);
  expect(s.db.devices('noor')).toHaveLength(1);
  await button(noor, 'Uitloggen').click();
  await button(noor, 'Inloggen met passkey').waitFor();
  expect(s.db.devices('noor')).toEqual([]);
  expect(problems).toEqual([]);
});

test('the button only goes away when notifications can really arrive', async () => {
  const s = await site({ push: PUSH });
  const noor = await s.visit('noor'), sam = await s.visit('sam');
  // A sign-up from before the keys changed, as after a reinstall.
  await playPush(noor.context, { signedUpWith: [1, 2, 3] });
  await noor.page.reload();
  await button(noor.page, 'Meldingen aanzetten').waitFor({ timeout: 5000 });
  expect(await noor.page.evaluate(() => (window as any).unsubscribed)).toBe(true);
  expect(s.db.devices('noor')).toEqual([]);
  // A sign-up with the current key stays.
  await playPush(noor.context, { signedUpWith: BYTES });
  await noor.page.reload();
  await expect.poll(() => s.db.devices('noor').length).toBe(1);
  await noor.page.waitForTimeout(300);
  expect(await button(noor.page, 'Meldingen aanzetten').count()).toBe(0);
  expect(await noor.page.evaluate(() => (window as any).unsubscribed)).toBeUndefined();
  // The server refuses the address of this browser.
  await playPush(sam.context, { endpoint: 'https://push.example.com/x' });
  await sam.page.reload();
  await button(sam.page, 'Meldingen aanzetten').click();
  await sam.page.getByText('Meldingen lukken nu niet').waitFor();
  await button(sam.page, 'Meldingen aanzetten').waitFor();
  expect(await sam.page.evaluate(() => (window as any).unsubscribed)).toBe(true);
  expect(problems).toEqual([]);
});

test('without a connection there is nothing to answer', async () => {
  const s = await site(), noor = (await s.visit('noor')).page, sam = (await s.visit('sam')).page;
  await button(noor, 'Uno').click();
  await noor.getByRole('radio', { name: '15' }).check();
  await button(noor, /Nodig Sam uit/).click();
  await button(sam, 'Accepteren').waitFor();
  await s.offline();
  await expect.poll(() => button(sam, 'Accepteren').count(), { timeout: 10_000 }).toBe(0);
  await s.online();
  await button(sam, 'Accepteren').waitFor();
});
