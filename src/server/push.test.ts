import { createECDH, createHash, randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import type { PushMessage } from '../shared/protocol.ts';
import { buildApp } from './app.ts';
import { openDb, type Db } from './db.ts';
import { pushService, webPush } from './push.ts';

test.each(['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://db5p.notify.windows.com/w/x'])('a push service: %s', (url) => expect(pushService(url)).toBe(true));
test.each(['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:444/x', 'https://a@fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://127.0.0.1/x', 'nonsense'])('not one: %s', (url) => expect(pushService(url)).toBe(false));

test('the keys are made once', () => {
  const db = openDb(':memory:', []);
  expect(webPush(db).key).toBe(webPush(db).key);
  expect(webPush(db).key.length).toBeGreaterThan(80);
});

test('a message is encrypted and signed and then really goes out', async () => {
  const browser = createECDH('prime256v1');
  browser.generateKeys();
  // Nothing listens on port 1, so getting refused there means everything before it worked.
  const device = { endpoint: 'https://127.0.0.1:1/x', player: 's', p256dh: browser.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url'), origin: 'https://games.example.com' };
  const message: PushMessage = { kind: 'invite', plan: 'p1', name: 'Noor', title: 'Uno', at: Date.now() + 60_000 };
  await expect(webPush(openDb(':memory:', [])).send(device, message)).rejects.toMatchObject({ code: 'ECONNREFUSED' });
});

const PEOPLE = [{ id: 'n', name: 'Noor', email: 'noor@example.com' }, { id: 's', name: 'Sam', email: 'sam@example.com' }];
const PHONE = 'https://fcm.googleapis.com/fcm/send/noors-phone';
let db: Db, app: Awaited<ReturnType<typeof buildApp>>, sent: [string, PushMessage][], outcome: () => Promise<number>;

beforeEach(async () => {
  sent = [];
  outcome = async () => 201;
  db = openDb(':memory:', PEOPLE.map((p) => p.email));
  for (const p of PEOPLE) {
    db.addPlayer(p);
    db.addSession(createHash('sha256').update(p.name).digest('hex'), p.id, Date.now() + 1e6);
  }
  app = await buildApp({ db, emails: [], sendCode: null, push: { key: 'public-key', send: (device, message) => (sent.push([device.endpoint, message]), outcome()) } });
});
afterEach(() => app.close());

/** A request as a browser behind the tunnel makes it. A body makes it a POST. */
const call = (who: string | null, url: string, payload?: object) =>
  app.inject({ method: payload ? 'POST' : 'GET', url, payload, cookies: who ? { '__Host-hg_session': who } : {}, headers: { host: 'games.example.com', origin: 'https://games.example.com', 'x-forwarded-proto': 'https' } });
const register = (who: string | null, endpoint = PHONE) => call(who, '/api/device', { endpoint, keys: { p256dh: 'abc_-123', auth: 'def' } });
/** Noor asked Sam for a game of Uno. */
const invite = () => db.savePlan({ id: 'p1', from: 'n', to: 's', game: 'uno', region: null, type: 'klassiek', at: Date.now() + 600_000, state: 'open', reminded: false, viewer: null });

test('registering, answering and logging out', async () => {
  expect((await call('Noor', '/api/push')).json()).toEqual({ key: 'public-key' });
  expect((await register('Noor')).statusCode).toBe(204);
  expect(db.players().map((p) => p.push)).toEqual([true, false]);
  expect(db.devices('n')[0].origin).toBe('https://games.example.com');
  invite();
  expect((await call('Sam', '/api/plan/answer', { plan: 'p1', yes: true })).statusCode).toBe(204);
  expect(sent).toMatchObject([[PHONE, { kind: 'accepted', plan: 'p1', name: 'Sam', title: 'Uno' }]]);
  expect((await call('Sam', '/api/plan/answer', { plan: 'p1', yes: true })).statusCode).toBe(409);
  await call('Noor', '/api/logout', { device: PHONE });
  expect(db.devices('n')).toEqual([]);
});

test('a guest and a stranger get nothing', async () => {
  await app.listen({ port: 0 });
  const origin = `http://localhost:${(app.server.address() as AddressInfo).port}`;
  const host = new WebSocket(`${origin.replace('http', 'ws')}/api/ws`, { headers: { origin, cookie: '__Host-hg_session=Noor' } });
  const code = await new Promise<string>((done) =>
    host.on('message', (data) => {
      const state = JSON.parse(String(data));
      if (state.t === 'state') state.code ? done(state.code) : host.send('{"t":"share"}');
    }),
  );
  const entry = await fetch(`${origin}/api/guest`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ code, name: 'Gast' }) });
  const guest = entry.headers.get('set-cookie')!.split(';')[0].split('=')[1];
  invite();
  for (const who of [guest, null]) {
    const answers = await Promise.all([call(who, '/api/push'), register(who), call(who, '/api/device/off', { endpoint: PHONE }), call(who, '/api/plan/answer', { plan: 'p1', yes: true })]);
    expect(answers.map((a) => a.statusCode)).toEqual([401, 401, 401, 401]);
  }
  expect((await register('Noor', 'https://evil.example/x')).statusCode).toBe(400);
  expect(db.plans()[0].state).toBe('open');
  host.terminate();
});

test('a shared device follows who signed in last', async () => {
  await register('Noor');
  await register('Sam');
  expect([db.devices('n').length, db.devices('s').length]).toEqual([0, 1]);
  await call('Noor', '/api/device/off', { endpoint: PHONE });
  expect(db.devices('s')).toHaveLength(1);
  await call('Sam', '/api/device/off', { endpoint: PHONE });
  expect(db.devices('s')).toEqual([]);
});

test('a push service that fails hurts nothing, and a device it forgot is removed', async () => {
  await register('Noor');
  outcome = () => Promise.reject(new Error('down'));
  invite();
  expect((await call('Sam', '/api/plan/answer', { plan: 'p1', yes: true })).statusCode).toBe(204);
  expect((await call(null, '/healthz')).statusCode).toBe(200);
  expect(db.devices('n')).toHaveLength(1);
  outcome = async () => 410;
  invite();
  await call('Sam', '/api/plan/answer', { plan: 'p1', yes: false });
  await vi.waitFor(() => expect(db.devices('n')).toEqual([]));
});
