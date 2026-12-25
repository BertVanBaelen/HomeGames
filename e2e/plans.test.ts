import { expect, test } from 'vitest';
import { button, problems, shot, site } from './site.ts';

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
  const s = await site({ push: { key: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U', send: async () => 201 } });
  const { page: noor, context } = await s.visit('noor');
  // A test browser has no push service, so the browser's side of signing up is played.
  await context.addInitScript(() => {
    let mine: object | null = null;
    const made = { endpoint: 'https://fcm.googleapis.com/fcm/send/test', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys: { p256dh: 'abc', auth: 'def' } }), unsubscribe: async () => ((mine = null), true) };
    PushManager.prototype.subscribe = async () => (mine = made) as any;
    PushManager.prototype.getSubscription = async () => mine as any;
    Object.defineProperty(Notification, 'permission', { get: () => 'default' });
    Notification.requestPermission = async () => 'granted';
  });
  await noor.reload();
  await button(noor, 'Meldingen aanzetten').click();
  await button(noor, 'Meldingen uitzetten').waitFor();
  await shot(noor, 'plan-notifications-on');
  expect(s.db.devices('noor')).toHaveLength(1);
  await button(noor, 'Uitloggen').click();
  await button(noor, 'Inloggen met passkey').waitFor();
  expect(s.db.devices('noor')).toEqual([]);
  expect(problems).toEqual([]);
});
