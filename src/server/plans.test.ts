import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { PushMessage } from '../shared/protocol.ts';
import { openDb, type Db } from './db.ts';
import { Plans } from './plans.ts';

const PEOPLE = ['Noor', 'Sam', 'Lotte'].map((name) => ({ id: name[0].toLowerCase(), name, email: `${name.toLowerCase()}@example.com` }));
const UNO = { game: 'uno', region: null, type: 'klassiek' } as const;
let db: Db, plans: Plans, sent: [string, PushMessage['kind']][];
const fresh = () => new Plans(db, (to, m) => void sent.push([to, m.kind]));

beforeEach(() => {
  vi.useFakeTimers();
  db = openDb(':memory:', PEOPLE.map((p) => p.email));
  PEOPLE.forEach(db.addPlayer);
  sent = [];
  plans = fresh();
});
afterEach(() => vi.useRealTimers());

const pass = (minutes: number) => (vi.advanceTimersByTime(minutes * 60_000), plans.tick());
const id = () => db.plans()[0].id;
const kinds = () => sent.splice(0);

test('accepting gives one reminder to both, 5 minutes ahead', () => {
  plans.add('n', 's', UNO, 15);
  plans.answer('s', id(), true);
  expect(kinds()).toEqual([['s', 'invite'], ['n', 'accepted']]);
  pass(9);
  expect(kinds()).toEqual([]);
  pass(1);
  expect(kinds()).toEqual([['n', 'reminder'], ['s', 'reminder']]);
  pass(1);
  expect(kinds()).toEqual([]);
});

test('no reminder when 5 minutes or less are left', () => {
  plans.add('n', 's', UNO, 5);
  plans.answer('s', id(), true);
  kinds();
  pass(1);
  expect(kinds()).toEqual([]);
});

test('an ended plan stays for the one who has to know, until dismissed', () => {
  plans.add('n', 's', UNO, 15);
  plans.answer('s', id(), false);
  expect([plans.of('n')[0].state, plans.of('s')]).toEqual(['declined', []]);
  expect(plans.dismiss('s', id())).toBeNull();
  plans.dismiss('n', id());
  expect(db.plans()).toEqual([]);
  plans.add('n', 's', UNO, 15);
  plans.answer('s', id(), true);
  plans.cancel('s', id());
  expect([plans.of('n')[0].state, plans.of('s')]).toEqual(['cancelled', []]);
});

test('silence until the hour ends it, and 15 minutes later nothing is left', () => {
  plans.add('n', 's', UNO, 15);
  kinds();
  pass(15);
  expect([plans.of('n')[0].state, plans.of('s'), kinds()]).toEqual(['unanswered', [], [['n', 'unanswered']]]);
  pass(15);
  expect(db.plans()).toEqual([]);
});

test('one running plan per pair, in both directions', () => {
  expect([plans.add('n', 's', UNO, 15), plans.add('s', 'n', UNO, 30), plans.add('n', 'l', UNO, 15)]).toEqual([true, false, true]);
  plans.answer('s', plans.of('s')[0].id, false);
  expect(plans.add('s', 'n', UNO, 30)).toBe(true);
});

test('an old or foreign answer changes nothing', () => {
  plans.add('n', 's', UNO, 15);
  expect([plans.answer('n', id(), true), plans.answer('l', id(), true), plans.cancel('s', id()), plans.cancel('l', id()), plans.dismiss('n', id())]).toEqual([null, null, null, null, null]);
  plans.cancel('n', id());
  expect([plans.answer('s', id(), true), db.plans()[0].state]).toEqual([null, 'cancelled']);
  plans.add('n', 'l', UNO, 15);
  const late = plans.of('l')[0].id;
  vi.advanceTimersByTime(15 * 60_000); // no tick yet
  expect(plans.answer('l', late, true)).toBeNull();
});

test('a restart neither loses nor repeats the reminder', () => {
  plans.add('n', 's', UNO, 15);
  plans.answer('s', id(), true);
  kinds();
  vi.advanceTimersByTime(12 * 60_000);
  fresh().tick();
  fresh().tick();
  expect(kinds()).toEqual([['n', 'reminder'], ['s', 'reminder']]);
});

test('the other player hears the name, the game and the hour', () => {
  const heard: PushMessage[] = [];
  new Plans(db, (_, m) => void heard.push(m)).add('n', 's', { game: 'uno', region: null, type: 'gek' }, 30);
  expect(heard).toEqual([{ kind: 'invite', plan: id(), name: 'Noor', title: 'Uno (Gek)', at: Date.now() + 30 * 60_000 }]);
});

test('a removed address takes its plans along', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'hg-')), 'db');
  db = openDb(path, PEOPLE.map((p) => p.email));
  PEOPLE.forEach(db.addPlayer);
  fresh().add('n', 's', UNO, 15);
  db.close();
  db = openDb(path, [PEOPLE[0].email]);
  expect(db.plans()).toEqual([]);
  db.close();
});
