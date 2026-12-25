import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { countryName } from '../shared/countries.ts';
import type { FlagsView, GridView, MapView, Snapshot, ToClient } from '../shared/protocol.ts';
import { REGIONS } from '../shared/regions.ts';
import { openDb } from './db.ts';
import { Lobby } from './lobby.ts';
import { Plans } from './plans.ts';

const PLAYERS = [{ id: 'n', name: 'Noor' }, { id: 's', name: 'Sam' }, { id: 'l', name: 'Lotte' }].map((p) => ({ ...p, email: `${p.name.toLowerCase()}@example.com` }));
let lobby: Lobby, inbox: Record<string, ToClient[]>;

beforeEach(() => {
  vi.useFakeTimers();
  inbox = { n: [], s: [], l: [] };
  lobby = new Lobby(() => PLAYERS, (id, msg) => void (inbox[id] ??= []).push(msg));
  lobby.connect('n');
  lobby.connect('s');
});
afterEach(() => vi.useRealTimers());

const last = (id: string) => inbox[id].filter((m) => m.t === 'state').at(-1) as Snapshot;
const room = (id: string) => last(id).room;
const flags = (id: string) => room(id)!.view as FlagsView;
const notices = (id: string) => inbox[id].flatMap((m) => (m.t === 'notice' ? [m.text] : []));
const status = (id: string, of: string) => last(id).players.find((p) => p.id === of)!.status;
const duo = (game = 'oxo') => { lobby.handle('n', { t: 'invite', game, to: 's' }); lobby.handle('s', { t: 'answer', yes: true }); };
const oxoWin = () => [['n', 0], ['s', 3], ['n', 1], ['s', 4], ['n', 2]].forEach(([id, move]) => lobby.handle(id as string, { t: 'move', move }));

describe('inviting', () => {
  test('accepting starts the same game for both', () => {
    lobby.handle('n', { t: 'invite', game: 'vier', to: 's' });
    expect([last('n').invite, last('s').invite]).toEqual([{ dir: 'out', game: 'vier', region: null, type: 'klassiek', name: 'Sam' }, { dir: 'in', game: 'vier', region: null, type: 'klassiek', name: 'Noor' }]);
    lobby.handle('s', { t: 'answer', yes: true });
    expect([room('n'), room('s')]).toMatchObject([{ game: 'vier', seat: 0, opponent: { name: 'Sam' } }, { game: 'vier', seat: 1, opponent: { name: 'Noor' } }]);
    expect(room('n')!.id).toBe(room('s')!.id);
    expect(last('n').invite).toBeNull();
    expect(status('n', 's')).toBe('playing');
  });
  test('declining, cancelling and 60 seconds of silence free both', () => {
    lobby.handle('n', { t: 'invite', game: 'oxo', to: 's' });
    lobby.handle('s', { t: 'answer', yes: false });
    expect(notices('n')).toEqual(['Sam wil nu niet spelen']);
    lobby.handle('n', { t: 'invite', game: 'oxo', to: 's' });
    lobby.handle('n', { t: 'cancel' });
    lobby.handle('n', { t: 'invite', game: 'oxo', to: 's' });
    vi.advanceTimersByTime(60_000);
    expect(notices('n').at(-1)).toBe('Sam heeft niet geantwoord');
    expect([last('n').invite, last('s').invite, room('n')]).toEqual([null, null, null]);
    vi.advanceTimersByTime(60_000);
    expect(notices('n')).toHaveLength(2);
  });
  test('only free players who are online can be invited', () => {
    lobby.handle('n', { t: 'invite', game: 'oxo', to: 'l' });
    lobby.handle('n', { t: 'invite', game: 'oxo', to: 'n' });
    lobby.handle('n', { t: 'invite', game: 'oxo', to: 'nobody' });
    expect(last('n').invite).toBeNull();
    lobby.connect('l');
    duo();
    lobby.handle('l', { t: 'invite', game: 'oxo', to: 's' });
    expect(notices('l')).toEqual(['Sam is net bezet']);
  });
  test('two people inviting each other: the first one counts', () => {
    lobby.handle('n', { t: 'invite', game: 'oxo', to: 's' });
    lobby.handle('s', { t: 'invite', game: 'uno', to: 'n' });
    expect(last('s').invite).toEqual({ dir: 'in', game: 'oxo', region: null, type: 'klassiek', name: 'Noor' });
    expect(notices('s')).toEqual(['Noor daagde jou net uit']);
  });
  test('an invite ends when one of them leaves', () => {
    lobby.handle('n', { t: 'invite', game: 'oxo', to: 's' });
    lobby.disconnect('n');
    expect(last('s').invite).toBeNull();
    lobby.handle('s', { t: 'answer', yes: true });
    expect(room('s')).toBeNull();
  });
});

describe('playing', () => {
  test('a win counts, "again" needs both and the other player starts', () => {
    duo();
    oxoWin();
    expect([room('n')!.result, room('s')!.result, room('s')!.wins]).toEqual(['win', 'lose', [1, 0]]);
    lobby.handle('n', { t: 'again' });
    expect([room('s')!.result, room('s')!.again]).toEqual(['lose', [true, false]]);
    lobby.handle('s', { t: 'again' });
    expect(room('n')).toMatchObject({ result: null, again: [false, false], wins: [1, 0], round: 2, view: { turn: 1 } });
  });
  test('outsiders and junk change nothing', () => {
    lobby.connect('l');
    duo();
    const before = JSON.stringify(room('n'));
    lobby.handle('l', { t: 'move', move: 0 });
    for (const junk of [null, 1, 'x', [], {}, { t: 'x' }, { t: 'invite', game: 'toString', to: 's' }, { t: 'invite', to: 's' }, { t: 'invite', game: 'oxo' }, { t: 'answer' }, { t: 'again' }, { t: 'move' }]) for (const id of ['n', 's', 'l']) lobby.handle(id, junk);
    lobby.connect('n');
    expect(JSON.stringify(room('n'))).toBe(before);
    expect(room('l')).toBeNull();
  });
  test('leaving tells the other player', () => {
    duo();
    lobby.handle('n', { t: 'leave' });
    expect([room('n'), room('s'), notices('s')]).toEqual([null, null, ['Noor is gestopt met spelen']]);
  });
});

describe('playing alone, which happens on the device', () => {
  test('others see that you play and cannot invite you', () => {
    lobby.busy('s', true);
    expect(status('n', 's')).toBe('playing');
    lobby.handle('n', { t: 'invite', game: 'oxo', to: 's' });
    expect([last('s').invite, notices('n')]).toEqual([null, ['Sam is net bezet']]);
    lobby.busy('s', false);
    expect(status('n', 's')).toBe('online');
    lobby.handle('n', { t: 'invite', game: 'oxo', to: 's' });
    expect(last('s').invite).not.toBeNull();
  });
  test('an invite that crosses the start of a game alone is declined, not left hanging', () => {
    lobby.handle('n', { t: 'invite', game: 'oxo', to: 's' });
    lobby.busy('s', true);
    expect([last('n').invite, last('s').invite, notices('n')]).toEqual([null, null, ['Sam wil nu niet spelen']]);
  });
  test('it ends with the connection', () => {
    lobby.busy('s', true);
    lobby.disconnect('s');
    lobby.connect('s');
    expect(status('n', 's')).toBe('online');
  });
  test('nothing is sent when nothing changes', () => {
    const before = inbox.n.length;
    lobby.busy('s', false);
    expect(inbox.n).toHaveLength(before);
  });
});

describe('a lost connection', () => {
  test('together the game waits 60 seconds and then stops without a winner', () => {
    duo();
    lobby.disconnect('s');
    expect(room('n')!.opponent!.away).toBe(true);
    vi.advanceTimersByTime(59_000);
    lobby.connect('s');
    vi.advanceTimersByTime(59_000);
    expect(room('n')!.opponent!.away).toBe(false);
    lobby.disconnect('s');
    vi.advanceTimersByTime(60_000);
    expect([room('n'), notices('n')]).toEqual([null, ['Sam is weg, het spel is gestopt']]);
  });
  test('the flag clock stops and starts again from the beginning', () => {
    duo('vlaggen');
    vi.advanceTimersByTime(15_000);
    lobby.disconnect('s');
    vi.advanceTimersByTime(30_000);
    expect([flags('n').phase, room('n')!.timer]).toEqual(['ask', null]);
    lobby.connect('s');
    expect(room('n')!.timer).toEqual({ left: 20_000, total: 20_000 });
    vi.advanceTimersByTime(19_999);
    expect(flags('n').phase).toBe('ask');
    vi.advanceTimersByTime(1);
    expect(flags('n').phase).toBe('reveal');
  });
});

describe('choosing a version', () => {
  test('the invite, the game and every next round are that version', () => {
    lobby.handle('n', { t: 'invite', game: 'oxo', type: 'groot', to: 's' });
    expect(last('s').invite).toEqual({ dir: 'in', game: 'oxo', region: null, type: 'groot', name: 'Noor' });
    lobby.handle('s', { t: 'answer', yes: true });
    for (let round = 1; round <= 3; round++) {
      expect(room('n')).toMatchObject({ type: 'groot', round });
      const view = () => room('n')!.view as GridView;
      expect(view().board).toHaveLength(25);
      // The first player makes a row at the top, the other one stays at the bottom.
      const first = view().turn === room('n')!.seat ? ['n', 's'] : ['s', 'n'];
      for (const [i, move] of [0, 24, 1, 23, 2, 21, 3].entries()) lobby.handle(first[i % 2], { t: 'move', move });
      for (const id of ['n', 's']) lobby.handle(id, { t: 'again' });
    }
  });
  test('an unknown version, one of another game or none at all is the classic one', () => {
    for (const type of [undefined, 'gek', 'toString', 5]) {
      lobby.handle('n', { t: 'invite', game: 'oxo', type, to: 's' });
      lobby.handle('s', { t: 'answer', yes: true });
      expect([room('n')!.type, (room('n')!.view as GridView).board.length]).toEqual(['klassiek', 9]);
      lobby.handle('n', { t: 'leave' });
    }
  });
  test('only the players get the pictures that are on screen', () => {
    lobby.handle('n', { t: 'invite', game: 'vlaggen', type: 'omgekeerd', to: 's' });
    lobby.handle('s', { t: 'answer', yes: true });
    const { flag, flags: four } = flags('n');
    for (const f of four!) expect([lobby.flag('n', f), lobby.flag('l', f)]).toEqual([expect.stringMatching(/^[a-z]{2}$/), null]);
    expect([lobby.flag('n', flag), flags('n').codes]).toEqual([null, undefined]);
    lobby.handle('n', { t: 'leave' });
    duo('oxo');
    expect(lobby.flag('n', four![0])).toBeNull();
  });
});

describe('choosing a region', () => {
  test('it is shown in the invite and stays for the next round', () => {
    lobby.handle('n', { t: 'invite', game: 'landen', region: 'Europa', to: 's' });
    expect(last('s').invite).toEqual({ dir: 'in', game: 'landen', region: 'Europa', type: 'klassiek', name: 'Noor' });
    lobby.handle('s', { t: 'answer', yes: true });
    expect(room('n')!.region).toBe('Europa');
    const europe = REGIONS.Europa.map(countryName);
    for (let round = 1; round <= 3; round++) {
      while (!room('n')!.result) {
        const v = room('n')!.view as MapView;
        expect(europe).toContain(v.name);
        for (const id of ['n', 's']) lobby.handle(id, { t: 'move', move: { at: v.number - 1, pick: 'be' } });
        vi.advanceTimersByTime(5000);
      }
      for (const id of ['n', 's']) lobby.handle(id, { t: 'again' });
      expect(room('n')).toMatchObject({ region: 'Europa', round: round + 1 });
    }
  });
  test('without a valid one it is the whole world, and other games have none', () => {
    for (const region of [undefined, 'Atlantis', 'toString', 5]) {
      lobby.handle('n', { t: 'invite', game: 'vlaggen', region, to: 's' });
      lobby.handle('s', { t: 'answer', yes: true });
      expect(room('n')!.region).toBe('Hele wereld');
      lobby.handle('n', { t: 'leave' });
    }
    lobby.handle('n', { t: 'invite', game: 'oxo', region: 'Europa', to: 's' });
    expect(last('s').invite!.region).toBeNull();
  });
});

test('one answer does not give the other player more time, and still counts when the time is up', () => {
  duo('vlaggen');
  vi.advanceTimersByTime(15_000);
  lobby.handle('n', { t: 'move', move: { flag: flags('n').flag, pick: 2 } });
  expect(room('s')!.timer!.left).toBe(5_000);
  vi.advanceTimersByTime(5_000);
  expect(flags('s')).toMatchObject({ phase: 'reveal', theirs: 2, mine: null });
});

test('a flag can only be looked up by its players while it is on screen', () => {
  lobby.connect('l');
  duo('vlaggen');
  const { flag, codes } = flags('n');
  // That would be the answer.
  expect(codes).toBeUndefined();
  expect(lobby.flag('n', flag)).toMatch(/^[a-z]{2}$/);
  expect([lobby.flag('l', flag), lobby.flag('n', 'x')]).toEqual([null, null]);
});

test('nothing sent to a browser holds an email address', () => {
  duo('uno');
  expect(JSON.stringify(inbox)).not.toContain('@');
});

describe('guests', () => {
  const HOUR = 60 * 60_000;
  const share = () => { lobby.handle('n', { t: 'share' }); return last('n').code!; };
  /** Comes in with Noor's code and opens the page. */
  const join = (name: string) => { const { id } = lobby.join(last('n').code!, name, `hash-${name}`)!; lobby.connect(id); return id; };
  const play = (guest: string, game = 'oxo') => { lobby.handle('n', { t: 'invite', game, to: guest }); lobby.handle(guest, { t: 'answer', yes: true }); };
  const gone = (guest: string, name: string) => expect([inbox[guest].at(-1), lobby.guest(`hash-${name}`)]).toEqual([{ t: 'bye' }, undefined]);

  test('one code lets in several friends, who play one after the other', () => {
    const code = share();
    expect(code).toMatch(/^\d{6}$/);
    expect(share()).toBe(code);
    const tim = join('Tim'), jan = join('Jan');
    expect(notices('n')).toEqual(['Tim is er', 'Jan is er']);
    expect(last('n').players).toMatchObject([{ id: tim, name: 'Tim', status: 'online', guest: true }, { id: jan, guest: true }, { id: 's', guest: false }, { id: 'l', guest: false }]);
    expect(lobby.guest('hash-Tim')).toMatchObject({ id: tim, name: 'Tim' });
    // Another round needs both, as always.
    play(tim);
    [['n', 0], [tim, 3], ['n', 1], [tim, 4], ['n', 2]].forEach(([id, move]) => lobby.handle(id as string, { t: 'move', move }));
    for (const id of [tim, 'n']) lobby.handle(id, { t: 'again' });
    expect(room(tim)).toMatchObject({ round: 2, result: null });
    lobby.handle('n', { t: 'leave' });
    for (const [guest, name, game, leaver] of [[tim, 'Tim', 'oxo', 'n'], [tim, 'Tim', 'vier', tim], [jan, 'Jan', 'vlaggen', jan]]) {
      play(guest, game);
      expect([room('n'), room(guest)]).toMatchObject([{ game, opponent: { name } }, { game, opponent: { name: 'Noor' } }]);
      lobby.handle(leaver, { t: 'leave' });
      expect([room('n'), room(guest)]).toEqual([null, null]);
    }
  });
  test('a guest sees only the host, and only the host sees the guest', () => {
    lobby.connect('l');
    const code = share(), tim = join('Tim'), jan = join('Jan');
    expect(last(tim)).toMatchObject({ players: [], code: null, host: { name: 'Noor', status: 'online' } });
    play(jan);
    lobby.handle('s', { t: 'invite', game: 'oxo', to: 'l' });
    lobby.handle('l', { t: 'answer', yes: true });
    expect(last(tim).host).toEqual({ name: 'Noor', status: 'playing' });
    for (const secret of ['Sam', 'Lotte', 'Jan', jan, code]) expect(JSON.stringify(inbox[tim])).not.toContain(secret);
    for (const secret of ['Tim', 'Jan', tim, jan, code]) expect(JSON.stringify([inbox.s, inbox.l])).not.toContain(secret);
    expect(JSON.stringify(inbox)).not.toContain('hash-');
    lobby.disconnect('n');
    expect(last(tim).host!.status).toBe('offline');
  });
  test('a guest can only answer, play and stop, and only the host can invite', () => {
    share();
    const tim = join('Tim'), jan = join('Jan');
    for (const msg of [{ t: 'share' }, { t: 'unshare' }, ...['n', 's', jan].map((to) => ({ t: 'invite', game: 'oxo', to }))]) lobby.handle(tim, msg);
    lobby.handle('s', { t: 'invite', game: 'oxo', to: tim });
    expect([room(tim), last(tim).code]).toEqual([null, null]);
    for (const id of ['n', 's', tim, jan]) expect(last(id).invite).toBeNull();
    expect(notices(tim)).toEqual([]);
    lobby.busy(tim, true);
    expect(status('n', tim)).toBe('online');
  });
  test('a wrong or stopped code and an eleventh guest get no further, unless someone is away', () => {
    const code = share();
    expect([lobby.join(code === '000000' ? '111111' : '000000', 'Tim', 'x'), lobby.join('', 'Tim', 'x')]).toEqual([null, null]);
    const ten = Array.from({ length: 10 }, (_, i) => join(`Gast ${i}`));
    expect(lobby.join(code, 'Tim', 'x')).toBeNull();
    // Someone who came in twice, or left without a word, makes room.
    lobby.disconnect(ten[3]);
    join('Tim');
    expect(last('n').players.filter((p) => p.guest).map((p) => p.name)).toEqual([0, 1, 2, 4, 5, 6, 7, 8, 9].map((i) => `Gast ${i}`).concat('Tim'));
    expect(lobby.guest('hash-Gast 3')).toBeUndefined();
    lobby.handle('n', { t: 'unshare' });
    expect([last('n').code, last('n').players.some((p) => p.guest), lobby.join(code, 'Tim', 'x')]).toEqual([null, false, null]);
  });
  test('an hour without a guest to play with ends the visit, but never a game', () => {
    share();
    const tim = join('Tim');
    vi.advanceTimersByTime(HOUR - 1);
    play(tim);
    vi.advanceTimersByTime(3 * HOUR);
    expect(room(tim)).not.toBeNull();
    lobby.handle('n', { t: 'leave' });
    vi.advanceTimersByTime(HOUR / 2);
    // Playing without a guest does not count.
    duo();
    lobby.handle('n', { t: 'leave' });
    vi.advanceTimersByTime(HOUR / 2 - 1);
    expect(last('n').code).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect([last('n').code, notices('n').at(-1)]).toEqual([null, 'Het delen met gasten is gestopt']);
    gone(tim, 'Tim');
  });
  test('the hour starts again when someone comes in, and when sharing starts again', () => {
    share();
    vi.advanceTimersByTime(HOUR - 1);
    join('Tim');
    vi.advanceTimersByTime(HOUR - 1);
    expect(last('n').code).not.toBeNull();
    lobby.handle('n', { t: 'unshare' });
    share();
    vi.advanceTimersByTime(HOUR - 1);
    expect(last('n').code).not.toBeNull();
    // Coming in during a game does not start it.
    play(join('Jan'));
    join('Eva');
    vi.advanceTimersByTime(2 * HOUR);
    expect(last('n').code).not.toBeNull();
  });
  test('an invite that is still open ends with the visit', () => {
    share();
    const tim = join('Tim');
    lobby.handle('n', { t: 'invite', game: 'oxo', to: tim });
    lobby.handle('n', { t: 'unshare' });
    expect(last('n').invite).toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(notices('n')).toEqual(['Tim is er']);
  });
  test.each([['stops sharing', () => lobby.handle('n', { t: 'unshare' })], ['logs out', () => lobby.signOut('n')]])('everything ends when the host %s, also in the middle of a game', (_, stop) => {
    share();
    const tim = join('Tim'), jan = join('Jan');
    play(tim);
    stop();
    expect(room('n')).toBeNull();
    gone(tim, 'Tim');
    gone(jan, 'Jan');
    // Their connection is still open for a moment.
    for (const msg of [{ t: 'invite', game: 'oxo', to: 's' }, { t: 'share' }]) lobby.handle(tim, msg);
    expect([inbox[tim].at(-1), last('s').invite]).toEqual([{ t: 'bye' }, null]);
    lobby.disconnect(tim);
    expect(inbox[tim].at(-1)).toEqual({ t: 'bye' });
  });
  test('a guest who stops is gone, and the others stay', () => {
    const code = share(), tim = join('Tim'), jan = join('Jan');
    play(tim);
    lobby.signOut(tim);
    expect([room('n'), notices('n').at(-1), last('n').code]).toEqual([null, 'Tim is gestopt met spelen', code]);
    expect(last('n').players.filter((p) => p.guest).map((p) => p.id)).toEqual([jan]);
    expect(lobby.guest('hash-Tim')).toBeUndefined();
  });
  test('a guest whose phone went to sleep can come back', () => {
    share();
    const tim = join('Tim');
    play(tim);
    lobby.disconnect(tim);
    vi.advanceTimersByTime(60_000);
    expect([room('n'), last('n').players[0]]).toMatchObject([null, { id: tim, status: 'offline' }]);
    lobby.connect(tim);
    expect([last(tim).host!.name, status('n', tim)]).toEqual(['Noor', 'online']);
  });
});

describe('planning', () => {
  beforeEach(() => {
    const db = openDb(':memory:', PLAYERS.map((p) => p.email));
    PLAYERS.forEach(db.addPlayer);
    lobby = new Lobby(() => PLAYERS, (id, msg) => void (inbox[id] ??= []).push(msg), new Plans(db, () => {}));
    lobby.connect('n');
    lobby.connect('s');
  });
  const plan = (to: string, minutes: unknown = 15) => lobby.handle('n', { t: 'plan', game: 'uno', to, in: minutes });
  const first = (id: string) => last(id).plans[0];

  test('an invite for later reaches someone who is away', () => {
    plan('l');
    expect(last('n').plans).toMatchObject([{ dir: 'out', name: 'Lotte', game: 'uno', state: 'open' }]);
    lobby.connect('l');
    expect(last('l').plans).toMatchObject([{ dir: 'in', name: 'Noor' }]);
    plan('l');
    expect(notices('n')).toEqual(['Je hebt al een afspraak met Lotte']);
  });
  test('junk, strangers and guests plan nothing', () => {
    for (const [to, minutes] of [['s', 7], ['s', '15'], ['n', 15], ['nobody', 15]] as const) plan(to, minutes);
    lobby.handle('n', { t: 'share' });
    const guest = lobby.join(last('n').code!, 'Gast', 'h')!.id;
    lobby.connect(guest);
    plan(guest);
    lobby.handle(guest, { t: 'plan', game: 'uno', to: 'n', in: 15 });
    expect(last('n').plans).toEqual([]);
  });
  test('Start waits for both and then opens one game for both', () => {
    plan('s');
    lobby.handle('s', { t: 'plan-answer', plan: first('s').id, yes: true });
    expect(first('n').blocked).toBeNull();
    lobby.disconnect('s');
    expect(first('n').blocked).toBe('away');
    lobby.connect('s');
    lobby.busy('s', true);
    expect([first('n').blocked, first('s').blocked]).toEqual(['busy', 'self']);
    const planned = first('n').id;
    lobby.handle('n', { t: 'plan-start', plan: planned });
    expect(room('n')).toBeNull();
    lobby.busy('s', false);
    lobby.handle('n', { t: 'plan-start', plan: planned });
    lobby.handle('s', { t: 'plan-start', plan: planned });
    expect([room('n'), room('s')]).toMatchObject([{ game: 'uno', seat: 0, round: 1 }, { game: 'uno', seat: 1 }]);
    expect(room('n')!.id).toBe(room('s')!.id);
    expect([last('n').plans, last('s').plans]).toEqual([[], []]);
  });
  test('cancelling and dismissing reach both screens', () => {
    plan('s');
    lobby.handle('n', { t: 'plan-cancel', plan: first('n').id });
    expect([last('n').plans, first('s').state]).toEqual([[], 'cancelled']);
    lobby.handle('s', { t: 'plan-dismiss', plan: first('s').id });
    expect(last('s').plans).toEqual([]);
  });
});
