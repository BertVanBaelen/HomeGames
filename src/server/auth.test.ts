import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildApp } from './app.ts';
import { openDb } from './db.ts';
import { resendMailer } from './mail.ts';
import { loadOptions } from './options.ts';

const SAM = 'sam@example.com', LOTTE = 'lotte@example.com';
let sent: { to: string; code: string }[], logs: string[], failMail: boolean, app: Awaited<ReturnType<typeof buildApp>>, ip = 0;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  sent = []; logs = []; failMail = false; ip++;
  app = await buildApp({
    db: openDb(':memory:', [SAM, LOTTE]),
    emails: [SAM, LOTTE],
    sendCode: async (to, code) => { if (failMail) throw new Error('Resend answered 403 (invalid_api_key)'); sent.push({ to, code }); },
    logger: { level: 'info', stream: { write: (l: string) => void logs.push(l) } },
  });
});
afterEach(async () => { vi.useRealTimers(); await app.close(); });

/** A browser with its own cookies, behind the tunnel. */
function browser(headers: Record<string, string> = {}) {
  const jar: Record<string, string> = {};
  return {
    jar,
    async post(url: string, payload: object = {}, extra: Record<string, string> = {}) {
      const res = await app.inject({ method: 'POST', url, payload, cookies: jar, headers: { host: 'games.example.com', origin: 'https://games.example.com', 'x-forwarded-proto': 'https', 'cf-connecting-ip': `203.0.113.${ip}`, ...headers, ...extra } });
      for (const c of res.cookies) jar[c.name] = c.value;
      return res;
    },
  };
}
const wrongFor = (code: string) => (code === '000000' ? '111111' : '000000');
const forward = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe('settings', () => {
  const file = (text: string) => { const f = join(mkdtempSync(join(tmpdir(), 'hg-')), 'options.json'); writeFileSync(f, text); return f; };
  test('addresses are trimmed and lower case', () => {
    expect(loadOptions(file('{"emails":[" Sam@Example.com "],"resend_api_key":"re_x","mail_from":"a@example.com"}'))).toEqual({ emails: [SAM], resendKey: 're_x', mailFrom: 'a@example.com' });
  });
  test.each(['', '{', '{}', '{"emails":"x"}', '{"emails":[1]}'])('unreadable settings stop the start: %j', (text) => {
    expect(() => loadOptions(file(text))).toThrow();
  });
  test('a key that was pasted with stray characters is trimmed or refused, and never shown', () => {
    expect(loadOptions(file('{"emails":[],"resend_api_key":" re_x\\n"}')).resendKey).toBe('re_x');
    const load = () => loadOptions(file('{"emails":[],"resend_api_key":"re_sec\\nret"}'));
    expect(load).toThrow('resend_api_key');
    expect(load).not.toThrow(/sec|ret$/);
  });
  test('a removed address loses its player, passkeys and sessions; others keep them', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'hg-')), 'db');
    const db = openDb(path, [SAM, LOTTE]);
    for (const [id, email] of [['s', SAM], ['l', LOTTE]]) {
      db.addPlayer({ id, email, name: id });
      db.addPasskey({ id: `key-${id}`, player: id, rpId: 'games.example.com', publicKey: new Uint8Array([1]), counter: 0, transports: [] });
      db.addSession(`hash-${id}`, id, Date.now() + 1e6);
    }
    db.close();
    const again = openDb(path, [LOTTE]);
    expect(again.players().map((p) => p.id)).toEqual(['l']);
    expect([again.passkey('key-s'), again.passkey('key-l')?.player]).toEqual([undefined, 'l']);
    expect([again.sessionPlayer('hash-s'), again.sessionPlayer('hash-l')?.name]).toEqual([undefined, 'l']);
    again.close();
  });
});

describe('the emailed code', () => {
  test('a listed and an unlisted address get the same answer, only the listed one gets mail', async () => {
    const [a, b] = [browser(), browser()];
    const [ra, rb] = [await a.post('/api/code', { email: ` ${SAM.toUpperCase()} ` }), await b.post('/api/code', { email: 'mallory@example.com' })];
    expect([ra.statusCode, ra.body]).toEqual([rb.statusCode, rb.body]);
    expect(ra.statusCode).toBe(204);
    expect(Object.keys(a.jar)).toEqual(Object.keys(b.jar));
    expect(sent.map((m) => m.to)).toEqual([SAM]);
    expect(sent[0].code).toMatch(/^\d{6}$/);
    const [ca, cb] = [await a.post('/api/code/check', { code: wrongFor(sent[0].code) }), await b.post('/api/code/check', { code: '123456' })];
    expect([ca.statusCode, ca.body]).toEqual([cb.statusCode, cb.body]);
  });
  test('the right code allows making a passkey, once', async () => {
    const b = browser();
    await b.post('/api/code', { email: SAM });
    expect((await b.post('/api/passkey/options', { name: 'Sam' })).statusCode).toBe(403);
    expect((await b.post('/api/code/check', { code: sent[0].code })).json()).toEqual({ name: null });
    expect((await b.post('/api/code/check', { code: sent[0].code })).statusCode).toBe(400);
    for (const name of ['', '   ', 'x'.repeat(21)]) expect((await b.post('/api/passkey/options', { name })).statusCode).toBe(400);
    const options = (await b.post('/api/passkey/options', { name: 'Sam' })).json();
    expect(options).toMatchObject({ rp: { id: 'games.example.com' }, authenticatorSelection: { residentKey: 'required', userVerification: 'required' } });
    expect((await b.post('/api/passkey', { response: { id: 'x' } })).statusCode).toBe(400);
  });
  test('five wrong codes end it', async () => {
    const b = browser();
    await b.post('/api/code', { email: SAM });
    for (let i = 0; i < 5; i++) expect((await b.post('/api/code/check', { code: wrongFor(sent[0].code) })).statusCode).toBe(400);
    expect((await b.post('/api/code/check', { code: sent[0].code })).statusCode).toBe(400);
  });
  test('it expires after 10 minutes and only works in the browser that asked for it', async () => {
    const [a, other] = [browser(), browser()];
    await a.post('/api/code', { email: SAM });
    await other.post('/api/code', { email: LOTTE });
    expect((await other.post('/api/code/check', { code: sent[0].code === sent[1].code ? 'x' : sent[0].code })).statusCode).toBe(400);
    forward(10 * 60_000 + 1);
    expect((await a.post('/api/code/check', { code: sent[0].code })).statusCode).toBe(400);
  });
  test('a second request within a minute sends nothing and the first code still works', async () => {
    const b = browser();
    await b.post('/api/code', { email: SAM });
    forward(30_000);
    expect((await b.post('/api/code', { email: SAM })).statusCode).toBe(204);
    expect(sent).toHaveLength(1);
    expect((await b.post('/api/code/check', { code: sent[0].code })).statusCode).toBe(200);
  });
  test('at most five codes an hour per address', async () => {
    for (let i = 0; i < 8; i++) { await browser().post('/api/code', { email: SAM }); forward(61_000); }
    expect(sent).toHaveLength(5);
    forward(60 * 60_000);
    await browser().post('/api/code', { email: SAM });
    expect(sent).toHaveLength(6);
  });
  test('a failing mail is logged without the full address, and the player sees the usual answer', async () => {
    failMail = true;
    expect((await browser().post('/api/code', { email: SAM })).statusCode).toBe(204);
    await vi.waitFor(() => expect(logs.join('')).toContain('invalid_api_key'));
    expect(logs.join('')).not.toContain(SAM);
  });
  test('without mail settings it says so', async () => {
    const bare = await buildApp({ db: openDb(':memory:', [SAM]), emails: [SAM], sendCode: null });
    const headers = { host: 'games.example.com', origin: 'https://games.example.com', 'x-forwarded-proto': 'https' };
    expect((await bare.inject({ url: '/api/session', headers })).json()).toEqual({ player: null, signup: false, ended: false });
    expect((await bare.inject({ method: 'POST', url: '/api/code', payload: { email: SAM }, headers })).statusCode).toBe(503);
    await bare.close();
  });
});

describe('Resend', () => {
  test('sends one mail with only the code', async () => {
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response('{}'));
    await resendMailer('re_key', 'HomeGames <games@example.com>', fetch)(SAM, '123456');
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init!.headers).toMatchObject({ authorization: 'Bearer re_key', 'user-agent': 'HomeGames' });
    const body = JSON.parse(init!.body as string);
    expect(body).toMatchObject({ from: 'HomeGames <games@example.com>', to: [SAM] });
    expect(body.text).toContain('123456');
    expect(body.text).not.toMatch(/https?:/);
  });
  test('the mail shows the code in one piece, and loads or links to nothing', async () => {
    let mail = { text: '', html: '' };
    await resendMailer('re_key', 'a@example.com', async (_url, init) => { mail = JSON.parse(init!.body as string); return new Response('{}'); })(SAM, '123456');
    expect(mail.text).toContain('123456');
    expect(mail.html).toMatch(/>123456</);
    expect(mail.html).toContain('10 minuten geldig');
    expect(mail.html).not.toMatch(/https?:|<a\b|<img|src=|url\(/);
  });
  test('an error names the reason but not the key or the address', async () => {
    const fetch = async () => new Response(JSON.stringify({ name: 'validation_error', message: `only to ${SAM}` }), { status: 403 });
    await expect(resendMailer('re_key', 'a@example.com', fetch)(SAM, '123456')).rejects.toThrow(/^Resend answered 403 \(validation_error\)$/);
  });
});

describe('where requests come from', () => {
  test('plain http is refused, except for the health check', async () => {
    const lan = { host: '192.0.2.10:8095' };
    expect((await app.inject({ url: '/', headers: lan })).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/session', headers: lan })).statusCode).toBe(403);
    expect((await app.inject({ url: '/healthz', headers: lan })).statusCode).toBe(200);
  });
  test('another origin is refused', async () => {
    for (const origin of ['https://evil.example', 'http://games.example.com', 'null', '']) expect((await browser().post('/api/code', { email: SAM }, { origin })).statusCode).toBe(403);
    expect(sent).toHaveLength(0);
  });
  test('more than 60 tries a minute are stopped', async () => {
    const b = browser(), codes: number[] = [];
    for (let i = 0; i < 61; i++) codes.push((await b.post('/api/login', { response: {} })).statusCode);
    expect(codes.slice(0, 60)).toEqual(Array(60).fill(400));
    expect(codes[60]).toBe(429);
  });
  test('every answer has a content security policy', async () => {
    const res = await app.inject({ url: '/api/session', headers: { host: 'games.example.com', 'x-forwarded-proto': 'https' } });
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).not.toContain('unsafe');
    expect(res.headers['cache-control']).toBe('no-store');
  });
  test('a made-up session is nobody', async () => {
    const res = await app.inject({ url: '/api/session', headers: { host: 'games.example.com', 'x-forwarded-proto': 'https' }, cookies: { '__Host-hg_session': 'x' } });
    expect(res.json()).toEqual({ player: null, signup: true, ended: false });
  });
});
