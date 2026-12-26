import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { FlagsView, MapView, UnoView } from '../shared/protocol.ts';
import { Lobby } from './lobby.ts';
import { screens } from './screens.ts';

const PLAYERS = [{ id: 'n', name: 'Noor' }, { id: 's', name: 'Sam' }, { id: 'b', name: 'Bas' }];
let lobby: Lobby, all: ReturnType<typeof screens>, asked: number;
beforeEach(() => {
  vi.useFakeTimers();
  all = screens();
  asked = 0;
  lobby = new Lobby(() => (asked++, PLAYERS), all.send);
  lobby.connect('n');
  lobby.handle('n', { t: 'share' });
});
afterEach(() => vi.useRealTimers());

const last = (id: string) => all.last(id), room = (id: string) => last(id).room!, notices = (id: string) => all.notices(id);
const join = (name: string) => { const { id } = lobby.join(last('n').code!, name, `hash-${name}`)!; lobby.connect(id); return id; };
const say = (id: string, yes: boolean) => lobby.handle(id, { t: 'answer', yes });
const invite = (to: string[], game = 'vlaggen') => lobby.handle('n', { t: 'invite', game, to });
/** Everyone has heard everything. */
const settle = () => vi.advanceTimersByTime(300);
const names = (id: string) => last(id).invite!.people!.map((p) => [p.name, p.joins]);
/** A game for Noor and these guests. */
const play = (guests: string[], game?: string) => { invite(guests, game); guests.forEach((id) => say(id, true)); settle(); };
const flags = (id: string) => room(id).view as FlagsView, uno = (id: string) => room(id).view as UnoView;
const pick = (id: string, choice = 0) => lobby.handle(id, { t: 'move', move: { flag: flags(id).flag, pick: choice } });
/** Whose turn it is in Uno. */
const turn = (seats: string[]) => seats[uno(seats.find((id) => last(id).room)!).turn!];
let tim: string, jan: string, eva: string;
beforeEach(() => ([tim, jan, eva] = ['Tim', 'Jan', 'Eva'].map(join)));

describe('gathering a group', () => {
  test('it starts by itself when everyone said yes, with who asked in the first seat', () => {
    invite([tim, jan, eva]);
    expect(last('n').invite).toMatchObject({ dir: 'out', others: 2, people: [{ name: 'Noor', joins: true, me: true }, { name: 'Tim', joins: null, me: false }, { name: 'Jan' }, { name: 'Eva' }] });
    say(tim, true);
    say(jan, true);
    expect([names('n'), room('n')]).toEqual([[['Noor', true], ['Tim', true], ['Jan', true], ['Eva', null]], null]);
    say(eva, true);
    expect(['n', tim, jan, eva].map((id) => [room(id).seat, room(id).opponent, last(id).invite])).toEqual([0, 1, 2, 3].map((seat) => [seat, null, null]));
    expect(room(eva).group).toEqual(['Noor', 'Tim', 'Jan', 'Eva'].map((name) => ({ name, presence: 'here' })));
  });
  test('who says no is left out, and may change a yes into a no', () => {
    invite([tim, jan, eva]);
    say(tim, true);
    say(jan, false);
    say(tim, false);
    expect(names('n')).toEqual([['Noor', true], ['Tim', false], ['Jan', false], ['Eva', null]]);
    expect([last(tim).invite, last(jan).invite]).toEqual([null, null]);
    // A no is final.
    say(jan, true);
    say(eva, true);
    expect([room('n').opponent!.name, last(jan).room]).toEqual(['Eva', null]);
  });
  test('the host starts with who said yes, and the others hear why the question is gone', () => {
    invite([tim, jan, eva]);
    lobby.handle('n', { t: 'start' });
    expect(room('n')).toBeNull();
    say(tim, true);
    lobby.handle(tim, { t: 'start' });
    expect(room('n')).toBeNull();
    say(jan, true);
    lobby.handle('n', { t: 'start' });
    expect([room('n').group!.length, last(eva).invite, last(eva).room, notices(eva)]).toEqual([3, null, null, ['Noor is al begonnen']]);
  });
  test('after a minute it starts with who said yes, or tells that nobody can', () => {
    invite([tim, jan, eva]);
    say(tim, true);
    say(jan, true);
    vi.advanceTimersByTime(60_000);
    expect(room(jan).group!.map((m) => m.name)).toEqual(['Noor', 'Tim', 'Jan']);
    lobby.handle('n', { t: 'leave' });
    invite([tim, jan]);
    vi.advanceTimersByTime(60_000);
    invite([tim, jan]);
    for (const id of [tim, jan]) say(id, false);
    expect([last('n').invite, last('n').room, notices('n').slice(-2)]).toEqual([null, null, ['Niemand kan nu meespelen', 'Niemand kan nu meespelen']]);
  });
  test('a phone that goes to sleep after saying yes stays in, one that did not answer does not', () => {
    invite([tim, jan, eva]);
    say(tim, true);
    lobby.disconnect(tim);
    lobby.disconnect(eva);
    lobby.connect(tim);
    expect(last(tim).invite!.people).toHaveLength(4);
    lobby.disconnect(tim);
    say(jan, true);
    expect(room(jan).group).toEqual([{ name: 'Noor', presence: 'here' }, { name: 'Tim', presence: 'away' }, { name: 'Jan', presence: 'here' }]);
    lobby.connect(tim);
    settle();
    expect([room(tim).seat, room(jan).group![1].presence]).toEqual([1, 'here']);
    // Without coming back the place is lost after a minute.
    lobby.disconnect(tim);
    vi.advanceTimersByTime(60_300);
    expect(room(jan).group![1].presence).toBe('gone');
  });
  test('busy people, strangers, doubles and games for two are no problem', () => {
    lobby.connect('s');
    lobby.busy('s', true);
    lobby.disconnect(eva);
    invite([tim, tim, 's', eva, 'nobody', 'n']);
    expect([last('n').invite, notices('n').slice(-2).sort()]).toMatchObject([{ name: 'Tim', others: 0, people: null }, ['Eva is niet meer online', 'Sam is net bezet']]);
    lobby.handle('n', { t: 'cancel' });
    for (const to of [[tim, jan], [], [null], {}, 5]) lobby.handle('n', { t: 'invite', game: 'oxo', to });
    expect(last('n').invite).toBeNull();
    invite([tim], 'oxo');
    expect(last('n').invite).toMatchObject({ game: 'oxo', name: 'Tim' });
  });
  test('cancelling, or the host going away, ends it for everyone', () => {
    for (const stop of [() => lobby.handle('n', { t: 'cancel' }), () => lobby.disconnect('n')]) {
      invite([tim, jan]);
      say(tim, true);
      stop();
      expect([last(tim).invite, last(jan).invite]).toEqual([null, null]);
      say(jan, true);
      expect([last(tim).room, last(jan).room]).toEqual([null, null]);
      vi.advanceTimersByTime(60_000);
      lobby.connect('n');
    }
  });
  test('a guest only learns the names of a group after joining it', () => {
    invite([tim, jan]);
    expect(last(tim).invite).toMatchObject({ dir: 'in', name: 'Noor', others: 1, people: null });
    expect(JSON.stringify(all.inbox[tim])).not.toContain('Jan');
    say(tim, true);
    expect(names(tim)).toEqual([['Noor', true], ['Tim', true], ['Jan', null]]);
    say(jan, false);
    expect(JSON.stringify(all.inbox[jan])).not.toContain('Tim');
    // Eva was not asked at all.
    expect(JSON.stringify(all.inbox[eva])).not.toMatch(/Tim|Jan/);
  });
  test('who logs out while the others still think keeps the name', () => {
    invite([tim, jan, eva]);
    say(tim, true);
    lobby.signOut(jan);
    expect([names('n'), names(tim)]).toEqual(Array(2).fill([['Noor', true], ['Tim', true], ['Jan', false], ['Eva', null]]));
  });
  test('two guests with the same name can be told apart', () => {
    for (const name of ['Tim', 'Noor', 'Tim']) join(name);
    expect(last('n').players.filter((p) => p.guest).map((p) => p.name)).toEqual(['Tim', 'Jan', 'Eva', 'Tim 2', 'Noor 2', 'Tim 3']);
  });
});

describe('playing with a group', () => {
  test('a question waits for everyone, but not for who is away', () => {
    play([tim, jan, eva]);
    for (const id of ['n', tim, jan]) pick(id);
    settle();
    expect(flags(eva)).toMatchObject({ phase: 'ask', answered: [true, true, true, false], counts: null });
    lobby.disconnect(eva);
    settle();
    expect(flags('n')).toMatchObject({ phase: 'reveal', counts: { 0: 3 } });
    // The next one goes on without Eva, who can still come back.
    vi.advanceTimersByTime(2_000);
    for (const id of ['n', tim, jan]) pick(id);
    settle();
    expect(flags('n')).toMatchObject({ phase: 'reveal', number: 2 });
    lobby.connect(eva);
    expect(flags(eva)).toMatchObject({ number: 2, log: [false, false] });
  });
  test('when nobody is there the game waits', () => {
    play([tim, jan]);
    for (const id of ['n', tim, jan]) lobby.disconnect(id);
    vi.advanceTimersByTime(30_000);
    lobby.connect(tim);
    settle();
    expect([flags(tim).number, flags(tim).phase]).toEqual([1, 'ask']);
  });
  test('whoever stops or stays away is out, and the rest plays on until one is left', () => {
    play([tim, jan, eva]);
    lobby.handle(tim, { t: 'leave' });
    settle();
    expect([last(tim).room, room(jan).group!.map((m) => m.presence), notices(jan)]).toEqual([null, ['here', 'gone', 'here', 'here'], ['Tim is gestopt met spelen']]);
    expect(last('n').players.find((p) => p.id === tim)!.status).toBe('online');
    for (const id of ['n', jan, eva]) pick(id);
    settle();
    expect(flags(jan).phase).toBe('reveal');
    lobby.disconnect(eva);
    vi.advanceTimersByTime(60_300);
    expect([room(jan).group![3].presence, notices(jan).at(-1)]).toEqual(['gone', 'Eva is weg']);
    lobby.connect(eva);
    expect(last(eva).room).toBeNull();
    lobby.handle(jan, { t: 'leave' });
    expect([last('n').room, notices('n').at(-1)]).toEqual([null, 'Jan is gestopt met spelen']);
  });
  test('when the host stops it ends for everyone, but losing the connection does not', () => {
    play([tim, jan, eva]);
    lobby.disconnect('n');
    vi.advanceTimersByTime(60_300);
    expect(room(tim).group![0].presence).toBe('gone');
    lobby.connect('n');
    expect([last('n').room, last('n').players.map((p) => p.status)]).toEqual([null, ['playing', 'playing', 'playing', 'offline', 'offline']]);
    for (const id of [tim, jan, eva]) lobby.handle(id, { t: 'leave' });
    play([tim, jan]);
    lobby.handle('n', { t: 'leave' });
    expect([last(tim).room, last(jan).room, notices(jan).at(-1)]).toEqual([null, null, 'Noor is gestopt met spelen']);
  });
  test('Uno goes on without who left: their turn, their cards and their place', () => {
    const seats = ['n', tim, jan, eva];
    play(seats.slice(1), 'uno');
    lobby.handle('n', { t: 'move', move: { draw: true } });
    lobby.handle('n', { t: 'move', move: { pass: true } });
    settle();
    expect(turn(seats)).toBe(tim);
    lobby.handle(tim, { t: 'leave' });
    settle();
    expect([turn(seats), uno('n').scores[1]]).toEqual([jan, 0]);
    // Away is two seconds, and thinking too long half a minute.
    lobby.disconnect(jan);
    vi.advanceTimersByTime(2_300);
    expect([turn(seats), uno('n').scores[2]]).toEqual([eva, 7]);
    vi.advanceTimersByTime(30_300);
    expect([turn(seats), uno('n').scores[3], uno('n').event]).toEqual(['n', 8, { seat: 3, kind: 'late', n: 1 }]);
  });
  test('only the host starts another one, for who is still there, and the next player begins', () => {
    const end = () => { while (!room('n').result) vi.advanceTimersByTime(5_000); };
    play([tim, jan, eva]);
    lobby.handle('n', { t: 'again' });
    expect(room('n').round).toBe(1);
    lobby.handle(tim, { t: 'leave' });
    end();
    for (const id of [jan, eva]) lobby.handle(id, { t: 'again' });
    settle();
    expect(room('n').round).toBe(1);
    lobby.handle('n', { t: 'again' });
    settle();
    expect(room(eva)).toMatchObject({ round: 2, seat: 2, result: null, again: [false, false, false], group: [{ name: 'Noor' }, { name: 'Jan' }, { name: 'Eva' }] });
    // After the end nobody needs to hear that someone leaves.
    end();
    const before = notices(eva).length;
    lobby.handle(jan, { t: 'leave' });
    expect(notices(eva)).toHaveLength(before);
    // With two left it is a game for two, in which both have to agree.
    lobby.handle('n', { t: 'again' });
    settle();
    expect(room(eva)).toMatchObject({ round: 3, seat: 1, group: null, opponent: { name: 'Noor' } });
    end();
    lobby.handle('n', { t: 'again' });
    expect(room(eva).round).toBe(3);
  });
  test('when leaving decides the game, that win counts as well', () => {
    const seats = ['n', tim, jan];
    play([tim, jan], 'uno');
    while (!uno('n').out.length) {
      const id = turn(seats), v = uno(id), card = v.hand.find((c) => c.ok);
      lobby.handle(id, { t: 'move', move: card ? { play: card.id, colour: 'rood' } : v.drawn ? { pass: true } : { draw: true } });
      settle();
    }
    const [first] = uno('n').out, [leaves, stays] = [jan, tim, 'n'].filter((id) => id !== seats[first]);
    lobby.handle(leaves, { t: 'leave' });
    settle();
    expect([room(stays).result, room(stays).wins]).toEqual(['lose', seats.map((_, seat) => Number(seat === first))]);
  });
  test('the first player changes every round', () => {
    const seats = ['n', tim, jan];
    play([tim, jan], 'uno');
    const first = [turn(seats)];
    for (let round = 2; round <= 4; round++) {
      while (!room('n').result) {
        const id = turn(seats), v = uno(id), card = v.hand.find((c) => c.ok);
        lobby.handle(id, { t: 'move', move: card ? { play: card.id, colour: 'rood' } : v.drawn ? { pass: true } : { draw: true } });
        settle();
      }
      lobby.handle('n', { t: 'again' });
      settle();
      first.push(turn(seats));
    }
    expect(first).toEqual(['n', tim, jan, 'n']);
  });
  test('a guest who logs out or whose visit ends is gone, and keeps the name in the ranking', () => {
    play([tim, jan, eva]);
    lobby.signOut(tim);
    settle();
    expect(room(jan).group![1]).toEqual({ name: 'Tim', presence: 'gone' });
    lobby.handle('n', { t: 'unshare' });
    expect([last('n').room, all.inbox[jan].at(-1), all.inbox[eva].at(-1)]).toEqual([null, { t: 'bye' }, { t: 'bye' }]);
  });
  test('an hour without a game ends the visit, but a group that plays is a game', () => {
    play([tim, jan]);
    vi.advanceTimersByTime(3 * 60 * 60_000);
    expect(last('n').code).not.toBeNull();
    lobby.handle('n', { t: 'leave' });
    vi.advanceTimersByTime(60 * 60_000);
    expect(last('n').code).toBeNull();
  });
  test('the hour also starts when the last guest leaves a group with others who play on', () => {
    lobby.connect('s');
    play([tim, 's']);
    expect(room('n').group).toHaveLength(3);
    lobby.handle(tim, { t: 'leave' });
    vi.advanceTimersByTime(60 * 60_000);
    expect([last('n').code, room('n').group!.length]).toEqual([null, 3]);
  });
  test('who did something sees it at once, the others within a quarter of a second', () => {
    play([tim, jan, eva]);
    pick(tim);
    pick(jan);
    expect([flags(jan).mine, flags(eva).answered]).toEqual([0, [false, true, false, false]]);
    vi.advanceTimersByTime(250);
    expect(flags(eva).answered).toEqual([false, true, true, false]);
  });
  test('the answer of someone else is not sent before it is shown', () => {
    play([tim, jan, eva], 'landen');
    const { number } = room(tim).view as MapView, from = all.inbox[jan].length;
    lobby.handle(tim, { t: 'move', move: { at: number - 1, pick: 'ch' } });
    settle();
    expect(JSON.stringify(all.inbox[jan].slice(from))).not.toContain('"ch"');
  });
});

describe('coming along with a code', () => {
  const code = () => last('n').code!;
  beforeEach(() => lobby.connect('s'));

  test('with an account you wait for the host as yourself, until you go home', () => {
    expect([last('s').host, last('s').guest, last(tim).guest]).toEqual([null, false, true]);
    expect(lobby.visit(code(), 's')).toMatchObject({ id: 's', name: 'Sam' });
    expect(last('s')).toMatchObject({ guest: false, host: { name: 'Noor', status: 'online' } });
    expect([last('s').players.map((p) => p.name), notices('n').at(-1)]).toEqual([['Noor', 'Bas'], 'Sam is er']);
    expect(last('n').players.map((p) => [p.name, p.guest, p.visits])).toEqual([['Tim', true, true], ['Jan', true, true], ['Eva', true, true], ['Sam', false, true], ['Bas', false, false]]);
    play([tim, 's']);
    expect(room('s').group).toHaveLength(3);
    lobby.handle('n', { t: 'leave' });
    expect(last('s').host).toMatchObject({ name: 'Noor', status: 'online' });
    // A phone that sleeps for a moment is still there.
    lobby.disconnect('s');
    lobby.connect('s');
    expect(last('s').host).not.toBeNull();
    lobby.handle('s', { t: 'home' });
    expect([last('s').host, last('n').players.at(-2)!.visits]).toEqual([null, false]);
    // A guest has no other home.
    lobby.handle(tim, { t: 'home' });
    expect(last(tim).host).not.toBeNull();
  });
  test('a game alone that is still open in another tab does not pull you away', () => {
    invite([tim, jan]);
    lobby.visit(code(), 's');
    lobby.busy('s', true);
    expect([names('s').at(-1), last('n').players.find((p) => p.id === 's')!.status]).toEqual([['Sam', true], 'online']);
    say('s', false);
    lobby.handle('s', { t: 'home' });
    lobby.busy('s', true);
    expect(last('n').players.find((p) => p.id === 's')!.status).toBe('playing');
  });
  test('coming in is a yes for who was asked already, and may be the last answer', () => {
    invite([tim, 's']);
    lobby.visit(code(), 's');
    expect(names('n')).toEqual([['Noor', true], ['Tim', null], ['Sam', true]]);
    say(tim, true);
    lobby.handle('n', { t: 'leave' });
    lobby.handle('s', { t: 'home' });
    invite([tim, 's']);
    say(tim, true);
    lobby.visit(code(), 's');
    expect(room('s').group).toHaveLength(3);
  });
  test('a guest does not get the name of someone who came with an account', () => {
    lobby.visit(code(), 's');
    expect(lobby.join(code(), 'Sam', 'x')!.name).toBe('Sam 2');
  });
  test('the code lives as long as you play with someone who used it, and an hour after that', () => {
    const hour = 60 * 60_000;
    for (const id of [tim, jan, eva]) lobby.signOut(id);
    lobby.visit(code(), 's');
    play(['s'], 'oxo');
    vi.advanceTimersByTime(3 * hour);
    expect(last('n').code).not.toBeNull();
    lobby.handle('n', { t: 'leave' });
    vi.advanceTimersByTime(hour - 1000);
    expect(last('n').code).not.toBeNull();
    vi.advanceTimersByTime(1000);
    expect([last('n').code, last('s').host]).toEqual([null, null]);
    // A game with someone who did not use it does not count.
    lobby.handle('n', { t: 'share' });
    play(['s'], 'oxo');
    vi.advanceTimersByTime(hour);
    expect(last('n').code).toBeNull();
  });
  test('two who come to each other do not both wait', () => {
    lobby.handle('s', { t: 'share' });
    lobby.visit(code(), 's');
    lobby.visit(last('s').code!, 'n');
    expect([last('s').host, last('n').host!.name]).toEqual([null, 'Sam']);
  });
  test('everyone hears it when someone moves on, stops a game alone for it, or logs out', () => {
    lobby.connect('b');
    lobby.handle('b', { t: 'share' });
    const sam = (id: string) => { const p = last(id).players.find((p) => p.id === 's')!; return [p.status, p.visits]; };
    lobby.busy('s', true);
    lobby.visit(code(), 's');
    expect([sam('n'), sam('b')]).toEqual([['online', true], ['online', false]]);
    lobby.visit(last('b').code!, 's');
    expect([sam('n'), sam('b')]).toEqual([['online', false], ['online', true]]);
    lobby.signOut('s');
    expect([sam('b'), last('s').host]).toEqual([['online', false], null]);
  });
  test('a wrong code and your own code lead nowhere', () => {
    expect([lobby.visit('000000x', 's'), lobby.visit(code(), 'n')]).toEqual([null, null]);
    expect([last('s').host, last('n').host]).toEqual([null, null]);
  });
  test('when the sharing stops, someone with an account is back in their own lobby and stays logged in', () => {
    lobby.visit(code(), 's');
    lobby.handle('n', { t: 'unshare' });
    expect([last('s').host, notices('s').at(-1), all.inbox.s.some((m) => m.t === 'bye')]).toEqual([null, 'Noor is gestopt met delen', false]);
  });
  test('who comes in while the host gathers a group plays along right away, with or without an account', () => {
    invite([tim, jan]);
    say(tim, true);
    lobby.visit(code(), 's');
    const lien = join('Lien');
    expect(names('n')).toEqual([['Noor', true], ['Tim', true], ['Jan', null], ['Sam', true], ['Lien', true]]);
    expect([names('s'), names(lien)]).toEqual([names('n').map(([name, joins]) => [name, joins]), names('n')]);
    say(jan, false);
    settle();
    expect(room('s').group!.map((m) => m.name)).toEqual(['Noor', 'Tim', 'Sam', 'Lien']);
  });
  test('a question to one becomes a group, but a game for two does not', () => {
    invite([tim], 'uno');
    lobby.visit(code(), 's');
    expect(names('n')).toEqual([['Noor', true], ['Tim', null], ['Sam', true]]);
    say(tim, true);
    settle();
    expect(room('s').group).toHaveLength(3);
    lobby.handle('n', { t: 'leave' });
    invite([tim], 'oxo');
    const lien = join('Lien');
    expect([last(lien).invite, last(lien).host!.name]).toEqual([null, 'Noor']);
    say(tim, true);
    expect(room('n').opponent!.name).toBe('Tim');
  });
  test('someone who plays or is asked by another is not pulled along, and a game alone gives way', () => {
    lobby.busy('s', true);
    invite([tim, jan]);
    lobby.visit(code(), 's');
    expect(names('s')).toHaveLength(4);
    say('s', false);
    // A no can still become a yes with the code.
    lobby.visit(code(), 's');
    expect(names('s').at(-1)).toEqual(['Sam', true]);
    say(tim, true);
    say(jan, true);
    settle();
    const { id } = room('s');
    lobby.visit(code(), 's');
    expect(room('s').id).toBe(id);
  });
});

test('fifty players: half a megabyte for a question at most, and nobody asks the database who they are', () => {
  const guests = [tim, jan, eva, ...Array.from({ length: 46 }, (_, i) => join(`Gast ${i}`))], everyone = ['n', ...guests];
  play(guests);
  const answer = () => {
    // The answers come in over ten seconds.
    for (const id of everyone) {
      pick(id, Math.floor(Math.random() * 4));
      vi.advanceTimersByTime(200);
    }
    vi.advanceTimersByTime(2_500);
  };
  answer();
  const before = { ...all.sent };
  asked = 0;
  answer();
  const size = all.sent.size - before.size, messages = all.sent.messages - before.messages;
  expect(flags('n').number).toBe(3);
  expect(size, `${size} characters in ${messages} messages`).toBeLessThan(500_000);
  expect(asked).toBe(0);
  // And everyone still has the same picture as someone who opens the page now.
  for (const id of everyone) {
    const { timer: _, ...mine } = room(id);
    lobby.connect(id);
    const { timer: _t, ...fresh } = room(id);
    expect(mine).toEqual(fresh);
  }
});
