import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import type { ToClient } from '../shared/protocol.ts';
import { buildApp } from './app.ts';
import { openDb } from './db.ts';

let app: Awaited<ReturnType<typeof buildApp>>, origin: string;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  const db = openDb(':memory:', ['sam@example.com']);
  db.addPlayer({ id: 's', email: 'sam@example.com', name: 'Sam' });
  db.addSession(createHash('sha256').update('secret').digest('hex'), 's', Date.now() + 1e6);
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

const open = (headers: Record<string, string>) => new WebSocket(`${origin.replace('http', 'ws')}/api/ws`, { headers });
const refused = (ws: WebSocket) => new Promise<number>((done) => { ws.on('unexpected-response', (_, res) => done(res.statusCode!)); ws.on('error', () => {}); });
const cookie = '__Host-hg_session=secret';

test('only a signed-in player from our own page can connect', async () => {
  expect(await refused(open({ origin }))).toBe(401);
  expect(await refused(open({ origin: 'https://evil.example', cookie }))).toBe(403);
  expect(await refused(open({ cookie }))).toBe(403);
});

test('junk and oversized messages do not hurt the server, and flags need their player', async () => {
  const ws = open({ origin, cookie }), seen: ToClient[] = [];
  ws.on('message', (d) => seen.push(JSON.parse(String(d))));
  const until = async (ok: () => unknown) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 20)); expect(ok()).toBeTruthy(); };
  await until(() => seen.length);
  for (const junk of ['', '{', 'null', '[]', '{"t":"move","move":{"play":{}}}', '\u0000']) ws.send(junk);
  ws.send(JSON.stringify({ t: 'solo', game: 'vlaggen' }));
  await until(() => (seen.at(-1) as any).room);
  const { flag } = (seen.at(-1) as any).room.view;
  const svg = await fetch(`${origin}/api/flag/${flag}`, { headers: { cookie } });
  expect([svg.status, svg.headers.get('content-type'), svg.headers.get('cache-control')]).toEqual([200, 'image/svg+xml', 'no-store']);
  expect((await fetch(`${origin}/api/flag/${flag}`)).status).toBe(404);
  const closed = new Promise((r) => ws.on('close', r));
  ws.send('x'.repeat(5000));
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

test('logging out also ends the game in other tabs', async () => {
  const ws = open({ origin, cookie }), log = states(ws);
  ws.on('message', (d) => JSON.parse(String(d)).t === 'ping' && ws.send('{"t":"pong"}'));
  await new Promise((r) => ws.on('open', r));
  expect((await fetch(`${origin}/api/logout`, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: '{}' })).status).toBe(204);
  await pass(6);
  expect(log.closed).toBe(true);
});
