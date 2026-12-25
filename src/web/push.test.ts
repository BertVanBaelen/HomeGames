import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { PushMessage } from '../shared/protocol.ts';

const AT = new Date(2026, 0, 1, 20, 15).getTime();
const message = (kind: PushMessage['kind']): PushMessage => ({ kind, plan: 'p1', name: 'Lotte', title: 'Uno', at: AT });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AT - 5 * 60_000);
});
afterEach(() => vi.useRealTimers());

/** Runs push.js with what a service worker gives it, and lets a test send it events. */
function worker({ status = 204 as number | null, windows = 0 } = {}) {
  const code = readFileSync(new URL('./public/push.js', import.meta.url), 'utf8');
  const on: Record<string, (event: object) => void> = {};
  const shown: [string, any][] = [], fetched: [string, object][] = [], opened: string[] = [];
  const counts = { focused: 0, closed: 0 };
  const self = {
    addEventListener: (type: string, listener: (event: object) => void) => void (on[type] = listener),
    registration: { showNotification: async (text: string, options: object) => void shown.push([text, options]) },
    clients: { matchAll: async () => Array.from({ length: windows }, () => ({ focus: async () => void counts.focused++ })), openWindow: async (url: string) => void opened.push(url) },
  };
  const fetch = async (url: string, init: object) => {
    fetched.push([url, init]);
    if (status === null) throw new Error('offline');
    return { status };
  };
  vm.runInNewContext(code, { self, fetch, Date });
  const send = async (type: string, event: object) => {
    let work: Promise<unknown> | undefined;
    on[type]({ ...event, waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
  };
  return {
    shown, fetched, opened, counts,
    push: (m: PushMessage) => send('push', { data: { json: () => m } }),
    tap: (m: PushMessage, action = '') => send('notificationclick', { action, notification: { data: m, close: () => void counts.closed++ } }),
  };
}

test('every kind has its text, and only an invite has buttons', async () => {
  const w = worker();
  for (const kind of ['invite', 'accepted', 'declined', 'unanswered', 'reminder', 'cancelled'] as const) await w.push(message(kind));
  expect(w.shown.map(([text]) => text)).toEqual([
    'Lotte wil om 20:15 Uno spelen',
    'Lotte doet mee: Uno om 20:15',
    'Lotte doet niet mee om 20:15',
    'Lotte heeft niet geantwoord',
    'Over 5 minuten Uno met Lotte',
    'Lotte heeft Uno om 20:15 geannuleerd',
  ]);
  expect(w.shown.map(([, o]) => o.actions.map((a: { action: string }) => a.action))).toEqual([['yes', 'no'], [], [], [], [], []]);
  expect(w.shown[0][1]).toMatchObject({ tag: 'p1', renotify: true, data: message('invite'), icon: '/icon-192.png' });
  vi.setSystemTime(AT - 60_000);
  await w.push(message('reminder'));
  expect(w.shown.at(-1)![0]).toBe('Over 1 minuut Uno met Lotte');
});

test('a tap on a button answers and says how it went', async () => {
  for (const [action, status, body, text] of [
    ['yes', 204, '{"plan":"p1","yes":true}', 'Je doet mee om 20:15'],
    ['no', 204, '{"plan":"p1","yes":false}', 'Je hebt afgewezen'],
    ['yes', 409, '{"plan":"p1","yes":true}', 'Deze uitnodiging geldt niet meer'],
  ] as const) {
    const w = worker({ status });
    await w.tap(message('invite'), action);
    expect(w.fetched).toMatchObject([['/api/plan/answer', { method: 'POST', body }]]);
    expect([w.shown.map(([t]) => t), w.counts.closed, w.opened]).toEqual([[text], 1, []]);
  }
});

test('without a session or connection the app opens', async () => {
  for (const status of [401, null]) {
    const w = worker({ status });
    await w.tap(message('invite'), 'yes');
    expect([w.opened, w.shown]).toEqual([['/'], []]);
  }
});

test('a tap on the notification itself shows the app', async () => {
  const open = worker({ windows: 1 }), closed = worker();
  await open.tap(message('reminder'));
  await closed.tap(message('reminder'));
  expect([open.counts.focused, open.opened, closed.opened, open.fetched]).toEqual([1, [], ['/'], []]);
});
