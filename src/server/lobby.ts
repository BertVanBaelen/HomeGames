import { randomInt, randomUUID } from 'node:crypto';
import { changes } from '../shared/changes.ts';
import { games } from '../shared/games/index.ts';
import { CLASSIC, other } from '../shared/games/types.ts';
import { DELAYS, WITH_GROUP, WITH_REGION, type Choice, type GameId, type PlanView, type Presence, type Seat, type Snapshot, type ToClient } from '../shared/protocol.ts';
import { REGIONS, WORLD } from '../shared/regions.ts';
import type { Plan } from './db.ts';
import type { Plans } from './plans.ts';

const INVITE_MS = 60_000, AWAY_MS = 60_000;
const VISIT_MS = 60 * 60_000;
/** A group hears news at most this often. */
const BUNDLE_MS = 250;
/** All a guest may ask for. Stopping goes through `signOut`. */
const GUEST_MAY: unknown[] = ['answer', 'move', 'again', 'leave'];

interface Person {
  id: string;
  name: string;
  /** Has a device that gets notifications. */
  push?: boolean;
}
/** Someone without an account, who only plays with the host and the other guests. */
interface Guest extends Person {
  host: string;
  /** The hash of the cookie. */
  session: string;
}
interface Invite {
  from: string;
  /** Everyone who is asked, with the answer; null while they think. */
  asked: Map<string, boolean | null>;
  /** Also of guests who logged out meanwhile. */
  names: Map<string, string>;
  choice: Choice;
  timeout: NodeJS.Timeout;
}
interface Room {
  id: string;
  choice: Choice;
  /** Whoever started the game sits first. */
  seats: string[];
  /** Also of guests who are no longer here. */
  names: Map<string, string>;
  state: any;
  round: number;
  wins: number[];
  again: boolean[];
  clock: { key: string; due: number; ms: number; timeout: NodeJS.Timeout } | null;
  away: Map<string, NodeJS.Timeout>;
  /** Since when its clock stands still because of who is away. */
  still: number | null;
  /** Who left a group. The seat stays empty until the next game. */
  gone: Set<string>;
  /** There while a group heard something just now, with whether there is more to tell. */
  bundle: { more: boolean } | null;
}
const isGroup = (room: Room) => room.seats.length > 2;
const present = (room: Room) => room.seats.filter((id) => !room.gone.has(id));
const absent = (room: Room) => new Set(room.seats.flatMap((id, seat) => (room.away.has(id) || room.gone.has(id) ? [seat] : [])));
/** With two a game waits for who is away, and a group only when nobody is there. */
const waits = (room: Room) => { const { size } = absent(room); return size > 0 && (!isGroup(room) || size === room.seats.length); };

/** Who is here, who invites whom and which games are running. Knows nothing about sockets. */
export class Lobby {
  #players: () => Person[];
  #send: (id: string, msg: ToClient) => void;
  #online = new Set<string>();
  /** Who plays alone, which happens on their own device. */
  #busy = new Set<string>();
  /** Everyone in an invite or a room points to the same object. Whoever says no is no longer in the invite. */
  #invites = new Map<string, Invite>();
  #rooms = new Map<string, Room>();
  /** The code each host shares. It ends by itself when nobody plays with a guest. */
  #visits = new Map<string, { code: string; timeout?: NodeJS.Timeout }>();
  /** Only in memory, so nothing about a guest is kept. */
  #guests = new Map<string, Guest>();
  /** Who came with a code but has an account, with the host. They can still go home. */
  #visitors = new Map<string, string>();
  /** What everyone who is online has on screen, so only what changed has to be sent. */
  #sent = new Map<string, { state: Snapshot; clock: Room['clock'] }>();
  /** Everyone with an account, until someone comes in. */
  #accounts: Person[] | null = null;

  #plans?: Plans;

  constructor(players: () => Person[], send: (id: string, msg: ToClient) => void, plans?: Plans) {
    this.#players = players;
    this.#send = send;
    this.#plans = plans;
  }

  connect(id: string) {
    this.#online.add(id);
    // This device has nothing yet, and it may be someone who just signed up.
    this.#sent.delete(id);
    this.#accounts = null;
    const room = this.#rooms.get(id);
    if (room) {
      clearTimeout(room.away.get(id));
      room.away.delete(id);
      this.#wind(room);
    }
    this.#sync(this.#watchers(id));
    if (room) this.#tell(room);
  }

  disconnect(id: string) {
    this.#online.delete(id);
    this.#busy.delete(id);
    this.#sent.delete(id);
    // Who said yes stays in: a phone may go to sleep while the others still think.
    if (this.#invites.get(id)?.asked.get(id) !== true) this.#withdraw(id, 'is niet meer online');
    const room = this.#rooms.get(id);
    if (room) {
      this.#miss(room, id);
      this.#wind(room);
    }
    this.#sync(this.#watchers(id));
    if (room) this.#tell(room);
  }

  busy(id: string, busy: boolean) {
    // With someone else's code a game alone waits, also when another tab still shows it.
    if (this.#busy.has(id) === busy || !this.#person(id) || this.#hostOf(id)) return;
    if (busy) this.#busy.add(id);
    else this.#busy.delete(id);
    // This invite and the start of the game crossed each other.
    if (busy && this.#invites.get(id)?.asked.has(id)) this.handle(id, { t: 'answer', yes: false });
    this.#syncAll();
  }

  /** Lets a guest in, or returns null when nobody shares this code. */
  join(code: string, name: string, session: string): Person | null {
    const host = this.#hostWith(code);
    if (!host) return null;
    // In a group nobody could tell two guests with the same name apart.
    const taken = [host, ...this.#guests.keys(), ...this.#visitors.keys()].filter((id) => id === host || this.#hostOf(id) === host).map(this.#name);
    let own = name;
    for (let n = 2; taken.includes(own); n++) own = `${name} ${n}`;
    const guest = { id: randomUUID(), name: own, host, session };
    this.#guests.set(guest.id, guest);
    this.#arrive(guest, host);
    return guest;
  }

  /** Someone with an account comes along with this code, or null when nobody else shares it. */
  visit(code: string, id: string): Person | null {
    const host = this.#hostWith(code), me = this.#person(id);
    if (!host || !me || host === id) return null;
    this.#visitors.set(id, host);
    // Or the two would wait for each other.
    if (this.#visitors.get(host) === id) this.#visitors.delete(host);
    // A game alone waits on the device.
    this.#busy.delete(id);
    this.#arrive(me, host);
    // Also for the host this person was with, and for who saw them play alone.
    this.#syncAll();
    return me;
  }

  #hostWith = (code: string) => [...this.#visits].find(([, visit]) => visit.code === code)?.[0];

  /** Whoever comes in while the host gathers a group plays along right away: that is what the code is for. */
  #arrive({ id, name }: Person, host: string) {
    this.#rest(host);
    this.#notice(host, `${name} is er`, true);
    const invite = this.#invites.get(host);
    if (invite?.from === host && WITH_GROUP.includes(invite.choice.game) && (this.#invites.get(id) ?? invite) === invite && !this.#rooms.has(id)) {
      invite.asked.set(id, true);
      invite.names.set(id, name);
      this.#invites.set(id, invite);
      this.#settle(invite);
    }
    this.#sync([host, id]);
  }

  guest = (session: string): Person | undefined => [...this.#guests.values()].find((g) => g.session === session);

  /** A guest who logs out is gone, and a host takes the guests along. */
  signOut(id: string) {
    const guest = this.#guests.get(id);
    if (!guest) {
      if (this.#visitors.delete(id)) this.#syncAll();
      return this.#endVisit(id);
    }
    this.#remove(id);
    this.#sync([guest.host]);
  }

  /** Messages come straight from the browser, so anything unexpected is ignored. */
  handle(id: string, msg: unknown) {
    if (typeof msg !== 'object' || msg === null) return;
    const m = msg as Record<string, unknown>;
    // The connection of a guest stays open for a moment after the visit.
    if (!this.#person(id) || (this.#guests.has(id) && !GUEST_MAY.includes(m.t))) return;
    const game = typeof m.game === 'string' && Object.hasOwn(games, m.game) ? (m.game as GameId) : null;
    const region = !game || !WITH_REGION.includes(game) ? null : typeof m.region === 'string' && Object.hasOwn(REGIONS, m.region) ? m.region : WORLD;
    const type = game && typeof m.type === 'string' && Object.hasOwn(games[game].types, m.type) ? m.type : CLASSIC;
    const room = this.#rooms.get(id), invite = this.#invites.get(id);
    switch (m.t) {
      case 'invite':
        if (game && !room) this.#invite(id, m.to, { game, region, type });
        break;
      case 'start':
        if (invite?.from === id && [...invite.asked.values()].includes(true)) this.#begin(invite);
        break;
      case 'cancel':
        if (invite?.from === id) this.#withdraw(id);
        break;
      case 'share':
        this.#share(id);
        break;
      case 'unshare':
        this.#endVisit(id);
        break;
      case 'home':
        if (this.#visitors.delete(id)) this.#syncAll();
        break;
      case 'answer':
        if (!invite?.asked.has(id) || typeof m.yes !== 'boolean') break;
        if (!m.yes) return this.#withdraw(id, 'wil nu niet spelen');
        invite.asked.set(id, true);
        this.#settle(invite);
        break;
      case 'move':
        // A game that starts again after a stop would forget what happened during it.
        if (room && (room.still === null || !this.#rules(room).resume)) this.#update(room, this.#rules(room).move(room.state, room.seats.indexOf(id), m.move), id);
        break;
      case 'again':
        if (room) this.#again(room, id);
        break;
      case 'leave':
        if (room) this.#drop(room, id);
        break;
      case 'plan':
        if (game) this.#plan(id, m.to, { game, region, type }, m.in);
        break;
      case 'plan-answer':
        if (typeof m.plan === 'string' && typeof m.yes === 'boolean') this.answerPlan(id, m.plan, m.yes);
        break;
      case 'plan-cancel':
        if (typeof m.plan === 'string') this.#sync(this.#plans?.cancel(id, m.plan) ?? []);
        break;
      case 'plan-dismiss':
        if (typeof m.plan === 'string') this.#sync(this.#plans?.dismiss(id, m.plan) ?? []);
        break;
      case 'plan-start':
        if (typeof m.plan === 'string') this.#startPlan(id, m.plan);
    }
  }

  /** From the app or from a notification. False when the plan no longer holds. */
  answerPlan(id: string, plan: string, yes: boolean): boolean {
    const changed = this.#plans?.answer(id, plan, yes);
    this.#sync(changed ?? []);
    return Boolean(changed);
  }

  /** Lets the planned games follow the clock. */
  tick() {
    this.#sync(this.#plans?.tick() ?? []);
  }

  /** Something outside the lobby changed what people see. */
  refresh() {
    this.#accounts = null;
    this.#syncAll();
  }

  /** The country behind a flag this player is looking at. */
  flag(id: string, flag: string): string | null {
    const room = this.#rooms.get(id);
    return (room && this.#rules(room).flag?.(room.state, flag)) ?? null;
  }

  #rules = (room: Room) => games[room.choice.game];
  #everyone = () => (this.#accounts ??= this.#players());
  #person = (id: string): Person | undefined => this.#guests.get(id) ?? this.#everyone().find((p) => p.id === id);
  #name = (id: string) => this.#person(id)?.name ?? 'Iemand';
  #hostOf = (id: string) => this.#guests.get(id)?.host ?? this.#visitors.get(id);
  #guestsOf = (host: string) => [...this.#guests.values()].filter((g) => g.host === host);
  /** All guests in a game have the same host. */
  #guestIn = (room?: Room) => room && present(room).flatMap((id) => this.#guests.get(id) ?? [])[0];
  /** Everyone in this game who plays with someone that used their code. */
  #hostsIn = (room?: Room) => {
    const here = room ? present(room) : [];
    return here.flatMap((id) => this.#hostOf(id) ?? []).filter((host) => here.includes(host));
  };
  /** Everyone this person can see and invite. */
  #around = (id: string): Person[] => (this.#guests.has(id) ? [] : [...this.#guestsOf(id), ...this.#everyone().filter((p) => p.id !== id)]);
  /** Everyone who sees whether this person is here. Whoever is in the same game hears it through `tell`. */
  #watchers = (id: string): Iterable<string> => {
    const guest = this.#guests.get(id);
    return guest ? [id, guest.host] : this.#online;
  };
  #status = (id: string): Presence => (!this.#online.has(id) ? 'offline' : this.#rooms.has(id) || this.#busy.has(id) ? 'playing' : 'online');
  #notice = (id: string, text: string, info?: true) => this.#online.has(id) && this.#send(id, { t: 'notice', text, info });

  #share(host: string) {
    if (this.#visits.has(host)) return;
    const taken = [...this.#visits.values()].map((visit) => visit.code);
    let code: string;
    do code = String(randomInt(1_000_000)).padStart(6, '0');
    while (taken.includes(code));
    this.#visits.set(host, { code });
    this.#rest(host);
    this.#sync([host]);
  }

  /** Starts the time a visit lasts without a game with someone who used the code. */
  #rest(host: string) {
    const visit = this.#visits.get(host);
    if (!visit) return;
    clearTimeout(visit.timeout);
    visit.timeout = setTimeout(() => {
      if (this.#hostsIn(this.#rooms.get(host)).includes(host)) return this.#rest(host);
      this.#endVisit(host);
      this.#notice(host, 'Het delen met gasten is gestopt', true);
    }, VISIT_MS);
  }

  #endVisit(host: string) {
    const visit = this.#visits.get(host);
    if (!visit) return;
    // Otherwise the guests would hear one by one that the others left.
    const room = this.#rooms.get(host);
    if (room && this.#guestIn(room)) this.#close(room, host, 'is gestopt met spelen');
    clearTimeout(visit.timeout);
    this.#visits.delete(host);
    for (const { id } of this.#guestsOf(host)) {
      this.#remove(id);
      this.#send(id, { t: 'bye' });
    }
    for (const [id, at] of this.#visitors) {
      if (at !== host) continue;
      this.#visitors.delete(id);
      this.#notice(id, `${this.#name(host)} is gestopt met delen`, true);
      this.#sync([id]);
    }
    this.#sync([host]);
  }

  #remove(guest: string) {
    this.#withdraw(guest);
    const room = this.#rooms.get(guest);
    if (room) this.#drop(room, guest);
    this.#guests.delete(guest);
  }

  /** Unlike an invite for now, this reaches someone who is away or busy. */
  #plan(from: string, to: unknown, choice: Choice, minutes: unknown) {
    const friend = this.#everyone().find((p) => p.id === to && p.id !== from);
    if (!this.#plans || !friend || !(DELAYS as readonly unknown[]).includes(minutes)) return;
    if (this.#plans.add(from, friend.id, choice, minutes as number)) this.#sync([from, friend.id]);
    else this.#notice(from, `Je hebt al een afspraak met ${friend.name}`);
  }

  #startPlan(by: string, id: string) {
    const plan = this.#plans?.ready(by, id);
    if (!plan || this.#blocked(by, plan.from === by ? plan.to : plan.from)) return;
    // Both agreed already, so a question for right now that is still open gives way.
    this.#withdraw(plan.from);
    this.#withdraw(plan.to);
    // Without one of them, a group that includes the other one may have started just now.
    if (this.#rooms.has(plan.from) || this.#rooms.has(plan.to)) return;
    this.#plans!.remove(plan.id);
    this.#open({ game: plan.game, region: plan.region, type: plan.type }, [plan.from, plan.to]);
  }

  #blocked = (me: string, friend: string): PlanView['blocked'] =>
    this.#status(me) === 'playing' ? 'self' : this.#status(friend) === 'offline' ? 'away' : this.#status(friend) === 'playing' ? 'busy' : null;

  #planFor({ id, from, to, game, region, type, at, state }: Plan, me: string): PlanView {
    const friend = from === me ? to : from;
    return { id, game, region, type, at, state, dir: to === me ? 'in' : 'out', name: this.#name(friend), blocked: this.#blocked(me, friend) };
  }

  /** One person for any game, or several for a game in WITH_GROUP. */
  #invite(from: string, to: unknown, choice: Choice) {
    const pending = this.#invites.get(from);
    if (pending) return void (pending.from !== from && this.#notice(from, `${this.#name(pending.from)} daagde jou net uit`));
    const wanted = new Set(Array.isArray(to) ? to : [to]), friends = this.#around(from).filter((p) => wanted.has(p.id));
    if (friends.length > 1 && !WITH_GROUP.includes(choice.game)) return;
    const asked: Invite['asked'] = new Map();
    for (const { id, name } of friends) {
      if (!this.#online.has(id)) this.#notice(from, `${name} is niet meer online`);
      else if (this.#status(id) === 'playing' || this.#invites.has(id)) this.#notice(from, `${name} is net bezet`);
      else asked.set(id, null);
    }
    if (!asked.size) return;
    const names = new Map([from, ...asked.keys()].map((id) => [id, this.#name(id)]));
    const invite: Invite = { from, asked, names, choice, timeout: setTimeout(() => this.#begin(invite, 'heeft niet geantwoord'), INVITE_MS) };
    for (const id of this.#asking(invite)) this.#invites.set(id, invite);
    this.#sync(this.#asking(invite));
  }

  #asking = (invite: Invite) => [invite.from, ...invite.asked.keys()];

  /** Someone does not play after all. When that is who asked, nobody does. */
  #withdraw(id: string, why?: string) {
    const invite = this.#invites.get(id);
    if (!invite) return;
    if (invite.from === id) return this.#sync(this.#endInvite(invite));
    invite.asked.set(id, false);
    this.#invites.delete(id);
    this.#sync([id]);
    this.#settle(invite, why);
  }

  /** Starts as soon as everyone has answered. */
  #settle(invite: Invite, why?: string) {
    if ([...invite.asked.values()].includes(null)) this.#sync(this.#asking(invite));
    else this.#begin(invite, why);
  }

  /** Starts with everyone who said yes. If nobody did, `why` tells what kept the only one who was asked. */
  #begin(invite: Invite, why?: string) {
    const { from, asked, choice } = invite, everyone = this.#endInvite(invite), of = (answer: boolean | null) => [...asked.keys()].filter((id) => asked.get(id) === answer);
    if (of(true).length) {
      for (const id of of(null)) this.#notice(id, `${this.#name(from)} is al begonnen`);
      return this.#open(choice, [from, ...of(true)]);
    }
    this.#sync(everyone);
    if (asked.size > 1) this.#notice(from, 'Niemand kan nu meespelen');
    else if (why) this.#notice(from, `${this.#name(everyone[1])} ${why}`);
  }

  /** Returns who should hear that it is over. */
  #endInvite(invite: Invite): string[] {
    clearTimeout(invite.timeout);
    const everyone = this.#asking(invite);
    // Someone who said no may be in another one by now.
    for (const id of everyone) if (this.#invites.get(id) === invite) this.#invites.delete(id);
    return everyone;
  }

  #start = ({ game, region, type }: Choice, first: Seat, players: number) => games[game].start(first, false, region ? REGIONS[region] : undefined, type, players);

  #open(choice: Choice, seats: string[]) {
    const room: Room = {
      id: randomUUID(),
      choice,
      seats,
      names: new Map(seats.map((id) => [id, this.#name(id)])),
      state: this.#start(choice, 0, seats.length),
      round: 1,
      wins: seats.map(() => 0),
      again: seats.map(() => false),
      clock: null,
      away: new Map(),
      still: null,
      gone: new Set(),
      bundle: null,
    };
    for (const id of seats) {
      this.#rooms.set(id, room);
      if (!this.#online.has(id)) this.#miss(room, id);
    }
    this.#wind(room);
    this.#syncAll();
  }

  /** Someone is away, for at most a minute. */
  #miss(room: Room, id: string) {
    room.away.set(id, setTimeout(() => this.#drop(room, id, true), AWAY_MS));
  }

  /** One player less. That is the end with two, and when the host stops; otherwise the rest plays on. */
  #drop(room: Room, id: string, away = false) {
    const rest = present(room).filter((other) => other !== id);
    if (rest.length < 2 || (room.seats[0] === id && !away)) return this.#close(room, id, away ? 'is weg, het spel is gestopt' : 'is gestopt met spelen');
    const hosts = this.#hostsIn(room);
    clearTimeout(room.away.get(id));
    room.away.delete(id);
    room.gone.add(id);
    this.#rooms.delete(id);
    for (const host of hosts) if (!this.#hostsIn(room).includes(host)) this.#rest(host);
    const rules = this.#rules(room);
    if (rules.result(room.state) === null) {
      for (const other of rest) this.#notice(other, `${room.names.get(id)} ${away ? 'is weg' : 'is gestopt met spelen'}`, true);
      this.#update(room, rules.leave!(room.state, room.seats.indexOf(id), room.still));
    } else this.#tell(room);
    this.#sync(this.#watchers(id));
  }

  #close(room: Room, by: string, why: string) {
    clearTimeout(room.clock?.timeout);
    for (const timeout of room.away.values()) clearTimeout(timeout);
    for (const host of this.#hostsIn(room)) this.#rest(host);
    for (const id of present(room)) {
      this.#rooms.delete(id);
      if (id !== by) this.#notice(id, `${room.names.get(by)} ${why}`);
    }
    this.#syncAll();
  }

  #update(room: Room, state: any, by?: string) {
    if (state === null) return;
    room.state = state;
    const result = this.#rules(room).result(state);
    if (typeof result === 'number') room.wins[result]++;
    this.#wind(room);
    this.#tell(room, by);
  }

  #again(room: Room, id: string) {
    if (this.#rules(room).result(room.state) === null) return;
    room.again[room.seats.indexOf(id)] = true;
    // In a group the host decides, or one phone that sleeps would hold up everyone.
    if (room.again[0] && (room.again[1] || isGroup(room))) {
      const stays = (_: unknown, seat: Seat) => !room.gone.has(room.seats[seat]);
      room.wins = room.wins.filter(stays);
      room.seats = room.seats.filter(stays);
      room.gone.clear();
      room.again = room.seats.map(() => false);
      room.state = this.#start(room.choice, room.round++ % room.seats.length, room.seats.length);
      this.#wind(room);
    }
    this.#tell(room, id);
  }

  /** What the game does next by itself. */
  #next = (room: Room) => (waits(room) ? null : (this.#rules(room).timer?.(room.state, absent(room)) ?? null));

  /** Sets the clock for what comes next, or leaves it running when that has not changed. */
  #wind(room: Room) {
    const was = room.still;
    room.still = waits(room) ? (was ?? Date.now()) : null;
    if (was !== null && room.still === null) room.state = this.#rules(room).resume?.(room.state, was) ?? room.state;
    const next = this.#next(room);
    if (next && next.key === room.clock?.key) return;
    clearTimeout(room.clock?.timeout);
    room.clock = next && {
      key: next.key,
      ms: next.ms,
      due: Date.now() + next.ms,
      timeout: setTimeout(() => {
        room.clock = null;
        // Asked again, because the state may have changed while the clock was running.
        this.#update(room, this.#next(room)!.next());
      }, next.ms),
    };
  }

  /** Everyone in the room hears what changed. A group hears it bundled, except for who did something. */
  #tell(room: Room, by?: string) {
    if (!isGroup(room)) return this.#sync(room.seats);
    if (room.bundle) {
      room.bundle.more = true;
      return by && this.#sync([by]);
    }
    this.#sync(present(room));
    room.bundle = { more: false };
    setTimeout(() => {
      const { more } = room.bundle!;
      room.bundle = null;
      if (more) this.#tell(room);
    }, BUNDLE_MS);
  }

  #syncAll = () => this.#sync(this.#online);

  /** Sends everything to a device that has nothing yet, and otherwise only what changed. */
  #sync(ids: Iterable<string>) {
    for (const id of ids) {
      const me = this.#online.has(id) && this.#person(id);
      if (!me) continue;
      const before = this.#sent.get(id), state = this.#snapshot(me), clock = this.#rooms.get(id)?.clock ?? null;
      // Its bar is running on the screen already, so the time that is left is no news.
      if (clock && before?.clock === clock) state.room!.timer = before.state.room!.timer;
      this.#sent.set(id, { state, clock });
      if (!before) this.#send(id, { t: 'state', ...state });
      else {
        const change = changes(before.state, state);
        if (change) this.#send(id, { t: 'change', change });
      }
    }
  }

  #snapshot(me: Person): Snapshot {
    const invite = this.#invites.get(me.id), room = this.#rooms.get(me.id), host = this.#hostOf(me.id), guest = this.#guests.has(me.id);
    return {
      me: { id: me.id, name: me.name },
      guest,
      players: this.#around(me.id).map(({ id, name, push }) => ({ id, name, status: this.#status(id), guest: this.#guests.has(id), visits: this.#hostOf(id) === me.id, push: !!push })),
      plans: (guest ? [] : (this.#plans?.of(me.id) ?? [])).map((p) => this.#planFor(p, me.id)),
      code: this.#visits.get(me.id)?.code ?? null,
      host: host ? { name: this.#name(host), status: this.#status(host) } : null,
      invite: invite ? this.#inviteFor(invite, me.id) : null,
      room: room ? this.#roomFor(room, room.seats.indexOf(me.id)) : null,
    };
  }

  /** The names in a group are only for who is in it. */
  #inviteFor(invite: Invite, me: string): Snapshot['invite'] {
    const { from, asked, names, choice } = invite, mine = from === me, [first] = asked.keys();
    const people = this.#asking(invite).map((id) => ({ name: names.get(id)!, joins: id === from || asked.get(id)!, me: id === me }));
    return { dir: mine ? 'out' : 'in', ...choice, name: names.get(mine ? first : from)!, others: asked.size - 1, people: asked.size > 1 && (mine || asked.get(me)) ? people : null };
  }

  #roomFor(room: Room, seat: Seat): Snapshot['room'] {
    const game = this.#rules(room), result = game.result(room.state), opponent = room.seats[other(seat)];
    return {
      id: room.id,
      ...room.choice,
      seat,
      opponent: isGroup(room) ? null : { name: this.#name(opponent), away: room.away.has(opponent) },
      group: isGroup(room) ? room.seats.map((id) => ({ name: room.names.get(id)!, presence: room.gone.has(id) ? 'gone' : room.away.has(id) ? 'away' : 'here' })) : null,
      // Copies, because these change in place and must differ from what was sent before.
      wins: [...room.wins],
      round: room.round,
      result: typeof result !== 'number' ? result : result === seat ? 'win' : 'lose',
      again: [...room.again],
      timer: room.clock?.ms ? { left: Math.max(0, room.clock.due - Date.now()), total: room.clock.ms } : null,
      view: game.view(room.state, seat),
    };
  }
}
