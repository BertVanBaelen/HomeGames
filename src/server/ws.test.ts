import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { apply } from '../shared/changes.ts';
import type { Snapshot } from '../shared/protocol.ts';
import { buildApp } from './app.ts';
import { openDb } from './db.ts';

let app: Awaited<ReturnType<typeof buildApp>>, origin: string;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  const db = openDb(':memory:', ['sam@example.com']);
  db.addPlayer({ id: 's', email: 'sam@example.com', name: 'Sam' });
  db.addPlayer({ id: 'n', email: 'noor@example.com', name: 'Noor' });
  db.addSession(createHash('sha256').update('noor').digest('hex'), 'n', Date.now() + 1e6);
  for (const value of ['secret', 'host']) db.addSession(createHash('sha256').update(value).digest('hex'), 's', Date.now() + 1e6);
  app = await buildApp({ db, emails: ['sam@example.com'], sendCode: null });
  await app.listen({ port: 0 });
  origin = `http://localhost:${(app.server.address() as AddressInfo).port}`;
});
// A connection that stays open would keep the add-on from stopping.
afterAll(async () => {
  const start = performance.now();
  await app.close();
  vi.useRealTimers();
  expect(performance.now() - start).toBeLessThan(1000);
});

const open = (headers: Record<string, string>) => new WebSocket(`${origin.replace('http', 'ws')}/api/ws?changes`, { headers });
/** What a page has on screen now. */
const follow = (ws: WebSocket) => {
  const page = { state: null as Snapshot | null, last: null as any };
  ws.on('message', (d) => {
    page.last = JSON.parse(String(d));
    if (page.last.t === 'state') page.state = page.last;
    if (page.last.t === 'change') page.state = apply(page.state, page.last.change);
  });
  return page;
};
const refused = (ws: WebSocket) => new Promise<number>((done) => { ws.on('unexpected-response', (_, res) => done(res.statusCode!)); ws.on('error', () => {}); });
const cookie = '__Host-hg_session=secret';

test('only a signed-in player from our own page can connect', async () => {
  expect(await refused(open({ origin }))).toBe(401);
  expect(await refused(open({ origin: 'https://evil.example', cookie }))).toBe(403);
  expect(await refused(open({ cookie }))).toBe(403);
});

test('junk and oversized messages do not hurt the server, and flags need their player', async () => {
  const ws = open({ origin, cookie }), page = follow(ws);
  const until = async (ok: () => unknown) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 20)); expect(ok()).toBeTruthy(); };
  await until(() => page.state);
  for (const junk of ['', '{', 'null', '[]', '{"t":"move","move":{"play":{}}}', '\u0000']) ws.send(junk);
  const noor = open({ origin, cookie: '__Host-hg_session=noor' });
  const noors = follow(noor);
  await until(() => page.state!.players[0].status === 'online');
  ws.send(JSON.stringify({ t: 'invite', game: 'vlaggen', to: 'n' }));
  await until(() => noors.state?.invite);
  noor.send('{"t":"answer","yes":true}');
  await until(() => page.state!.room);
  const { flag } = page.state!.room!.view as any;
  const svg = await fetch(`${origin}/api/flag/${flag}`, { headers: { cookie } });
  expect([svg.status, svg.headers.get('content-type'), svg.headers.get('cache-control')]).toEqual([200, 'image/svg+xml', 'no-store']);
  expect((await fetch(`${origin}/api/flag/${flag}`)).status).toBe(404);
  // Otherwise the game waits a minute for them, also in the next test.
  noor.send('{"t":"leave"}');
  await until(() => page.state!.room === null);
  noor.terminate();
  const closed = new Promise((r) => ws.on('close', r));
  ws.send('x'.repeat(40_000));
  await closed;
  expect((await fetch(`${origin}/healthz`)).status).toBe(200);
});

/** Moves the server's clock and gives the network a moment after every step. */
const pass = async (seconds: number) => { for (let s = 0; s < seconds; s++) { vi.advanceTimersByTime(1000); await new Promise((r) => setTimeout(r, 5)); } };
const states = (ws: WebSocket) => { const log = { closed: false, pings: 0 }; ws.on('close', () => (log.closed = true)); ws.on('message', (d) => { if (JSON.parse(String(d)).t === 'ping') log.pings++; }); return log; };

test('a phone that falls silent is noticed within 15 seconds, one that answers stays', async () => {
  const silent = open({ origin, cookie }), alive = open({ origin, cookie }), a = states(silent), b = states(alive);
  alive.on('message', (d) => JSON.parse(String(d)).t === 'ping' && alive.send('{"t":"pong"}'));
  await Promise.all([silent, alive].map((ws) => new Promise((r) => ws.on('open', r))));
  await pass(16);
  expect([a.closed, b.closed]).toEqual([true, false]);
  alive.terminate();
});

test('a player on two devices is busy as long as one of them plays alone', async () => {
  const until = async (ok: () => unknown) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 20)); expect(ok()).toBeTruthy(); };
  const noor = open({ origin, cookie: '__Host-hg_session=noor' }), phone = open({ origin, cookie }), pc = open({ origin, cookie });
  const page = follow(noor), sam = () => page.state?.players.find((p) => p.id === 's')!.status;
  await Promise.all([noor, phone, pc].map((ws) => new Promise((r) => ws.on('open', r))));
  await until(() => sam() === 'online');
  phone.send('{"t":"busy","busy":true}');
  await until(() => sam() === 'playing');
  // The other device is in the lobby, which does not make this one free.
  pc.send('{"t":"busy","busy":false}');
  pc.send('{"t":"busy","busy":"yes"}');
  await new Promise((r) => setTimeout(r, 60));
  expect(sam()).toBe('playing');
  phone.terminate();
  await until(() => sam() === 'online');
  for (const ws of [noor, pc]) ws.terminate();
});

test('with an account the same code brings you to the host, as yourself', async () => {
  const until = async (ok: () => unknown) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 20)); expect(ok()).toBeTruthy(); };
  const noor = open({ origin, cookie: '__Host-hg_session=noor' }), sam = open({ origin, cookie }), hers = follow(noor), his = follow(sam);
  await until(() => hers.state && his.state);
  noor.send('{"t":"share"}');
  await until(() => hers.state!.code);
  const enter = (code: string) => fetch(`${origin}/api/guest`, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' }, body: JSON.stringify({ code, name: 'Iemand anders' }) });
  expect(await (await enter('x')).json()).toEqual({ error: 'code' });
  const res = await enter(hers.state!.code!);
  // The session stays the one of the account.
  expect([await res.json(), res.headers.get('set-cookie')]).toEqual([{ player: { id: 's', name: 'Sam' } }, null]);
  await until(() => his.state!.host?.name === 'Noor');
  for (let i = 0; i < 9; i++) await enter('x');
  expect((await enter(hers.state!.code!)).status).toBe(429);
  noor.send('{"t":"unshare"}');
  await until(() => !his.state!.host);
  for (const ws of [noor, sam]) ws.terminate();
});
test('a guest comes in with a code, only ten wrong ones a minute, and hears why it is over', async () => {
  const until = async <T>(get: () => T) => { for (let i = 0; i < 100 && !get(); i++) await new Promise((r) => setTimeout(r, 20)); expect(get()).toBeTruthy(); return get()!; };
  const enter = (code: string, name: string, ip: string) => fetch(`${origin}/api/guest`, { method: 'POST', headers: { origin, 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify({ code, name }) });
  const session = async (cookie: string) => (await fetch(`${origin}/api/session`, { headers: { cookie } })).json();
  const mine = '__Host-hg_session=host', host = open({ origin, cookie: mine }), page = follow(host);
  await new Promise((r) => host.on('open', r));
  host.send('{"t":"share"}');
  const code: string = await until(() => page.state?.code);

  const wrong = await enter(code === '000000' ? '111111' : '000000', 'Tim', '203.0.113.1');
  expect([wrong.status, await wrong.json(), wrong.headers.get('set-cookie')]).toEqual([400, { error: 'code' }, null]);
  for (const name of ['', '  ', 'x'.repeat(21)]) expect(await (await enter(code, name, '203.0.113.1')).json()).toEqual({ error: 'name' });
  for (let i = 0; i < 9; i++) expect((await enter('x', 'Tim', '203.0.113.1')).status).toBe(400);
  expect((await enter(code, 'Tim', '203.0.113.1')).status).toBe(429);
  // A whole party comes in through one address.
  const party = await Promise.all(Array.from({ length: 70 }, (_, i) => enter(code, i ? `Gast ${i}` : 'Sam', '203.0.113.3')));
  expect(party.map((r) => r.status)).toEqual(Array(70).fill(200));
  expect(await party[0].json()).toMatchObject({ player: { name: 'Sam 2' } });
  // One IPv6 connection has countless addresses that start the same.
  const tries = await Promise.all(Array.from({ length: 11 }, (_, i) => enter('x', 'Tim', i % 2 ? `2001:db8::${i}` : `2001:0DB8:0:0:${i}::1`)));
  expect(tries.map((r) => r.status).sort()).toEqual([...Array(10).fill(400), 429]);
  expect((await enter('x', 'Tim', '2001:db8:0:1::1')).status).toBe(400);

  const come = async (name: string) => {
    const res = await enter(code, name, '203.0.113.2'), set = res.headers.get('set-cookie')!;
    expect(await res.json()).toEqual({ player: { id: expect.any(String), name: name.trim() } });
    expect(set).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    return set.split(';')[0];
  };
  const tim = await come(' Tim '), jan = await come('Jan');
  expect(await session(tim)).toMatchObject({ player: { name: 'Tim' }, ended: false });
  const guest = open({ origin, cookie: tim }), theirs = follow(guest);
  await until(() => theirs.state?.host?.name === 'Sam');

  expect((await fetch(`${origin}/api/logout`, { method: 'POST', headers: { origin, cookie: jan, 'content-type': 'application/json' }, body: '{}' })).headers.get('set-cookie')).toMatch(/^__Host-hg_session=;/);
  await until(() => !JSON.stringify(page.state!.players).includes('Jan'));
  expect((await fetch(`${origin}/api/logout`, { method: 'POST', headers: { origin, cookie: mine, 'content-type': 'application/json' }, body: '{}' })).status).toBe(204);
  await until(() => theirs.last.t === 'bye');
  expect(await session(tim)).toMatchObject({ player: null, ended: true });
  expect(await refused(open({ origin, cookie: tim }))).toBe(401);
  expect(await session('__Host-hg_session=unknown')).toMatchObject({ player: null, ended: false });
  for (const ws of [host, guest]) ws.terminate();
});

test('logging out also ends the game in other tabs', async () => {
  const ws = open({ origin, cookie }), log = states(ws);
  ws.on('message', (d) => JSON.parse(String(d)).t === 'ping' && ws.send('{"t":"pong"}'));
  await new Promise((r) => ws.on('open', r));
  expect((await fetch(`${origin}/api/logout`, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: '{}' })).status).toBe(204);
  await pass(6);
  expect(log.closed).toBe(true);
});

test('a page from before the changes hears everything once, and is not confused by what it does not know', async () => {
  const old = new WebSocket(`${origin.replace('http', 'ws')}/api/ws`, { headers: { origin, cookie: '__Host-hg_session=noor' } }), kinds: string[] = [];
  old.on('message', (d) => kinds.push(JSON.parse(String(d)).t));
  await new Promise((r) => old.on('open', r));
  old.send('{"t":"share"}');
  await new Promise((r) => setTimeout(r, 200));
  expect(kinds).toEqual(['state']);
  old.terminate();
});
