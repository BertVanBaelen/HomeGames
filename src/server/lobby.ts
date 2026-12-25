import { randomInt, randomUUID } from 'node:crypto';
import { games } from '../shared/games/index.ts';
import { CLASSIC, other } from '../shared/games/types.ts';
import { DELAYS, WITH_REGION, type Choice, type GameId, type PlanView, type Presence, type Seat, type Snapshot, type ToClient } from '../shared/protocol.ts';
import { REGIONS, WORLD } from '../shared/regions.ts';
import type { Plan } from './db.ts';
import type { Plans } from './plans.ts';

const INVITE_MS = 60_000, AWAY_MS = 60_000;
const VISIT_MS = 60 * 60_000, MAX_GUESTS = 10;
/** All a guest may ask for. Stopping goes through `signOut`. */
const GUEST_MAY: unknown[] = ['answer', 'move', 'again', 'leave'];

interface Person {
  id: string;
  name: string;
  /** Has a device that gets notifications. */
  push?: boolean;
}
/** Someone without an account, who only plays with the host. */
interface Guest extends Person {
  host: string;
  /** The hash of the cookie. */
  session: string;
}
interface Invite {
  from: string;
  to: string;
  choice: Choice;
  timeout: NodeJS.Timeout;
}
interface Room {
  id: string;
  choice: Choice;
  seats: [string, string];
  state: any;
  round: number;
  wins: [number, number];
  again: [boolean, boolean];
  clock: { key: string; due: number; ms: number; timeout: NodeJS.Timeout } | null;
  away: Map<string, NodeJS.Timeout>;
}

/** Who is here, who invites whom and which games are running. Knows nothing about sockets. */
export class Lobby {
  #players: () => Person[];
  #send: (id: string, msg: ToClient) => void;
  #online = new Set<string>();
  /** Who plays alone, which happens on their own device. */
  #busy = new Set<string>();
  /** Both players of an invite or a room point to the same object. */
  #invites = new Map<string, Invite>();
  #rooms = new Map<string, Room>();
  /** The code each host shares. It ends by itself when nobody plays with a guest. */
  #visits = new Map<string, { code: string; timeout?: NodeJS.Timeout }>();
  /** Only in memory, so nothing about a guest is kept. */
  #guests = new Map<string, Guest>();

  #plans?: Plans;

  constructor(players: () => Person[], send: (id: string, msg: ToClient) => void, plans?: Plans) {
    this.#players = players;
    this.#send = send;
    this.#plans = plans;
  }

  connect(id: string) {
    this.#online.add(id);
    const room = this.#rooms.get(id);
    if (room) {
      clearTimeout(room.away.get(id));
      room.away.delete(id);
      this.#wind(room);
    }
    this.#syncAll();
  }

  disconnect(id: string) {
    this.#online.delete(id);
    this.#busy.delete(id);
    this.#endInvite(id);
    const room = this.#rooms.get(id);
    if (room) {
      room.away.set(id, setTimeout(() => this.#close(room, id, 'is weg, het spel is gestopt'), AWAY_MS));
      this.#wind(room);
    }
    this.#syncAll();
  }

  busy(id: string, busy: boolean) {
    if (this.#busy.has(id) === busy || !this.#person(id) || this.#guests.has(id)) return;
    if (busy) this.#busy.add(id);
    else this.#busy.delete(id);
    // This invite and the start of the game crossed each other.
    if (busy && this.#invites.get(id)?.to === id) this.handle(id, { t: 'answer', yes: false });
    this.#syncAll();
  }

  /** Lets a guest in, or returns null when nobody shares this code or the host has enough guests. Someone who is away makes room. */
  join(code: string, name: string, session: string): Person | null {
    const host = [...this.#visits].find(([, visit]) => visit.code === code)?.[0];
    if (!host) return null;
    const guests = this.#guestsOf(host);
    if (guests.length >= MAX_GUESTS) {
      const away = guests.find((g) => !this.#online.has(g.id) && !this.#rooms.has(g.id));
      if (!away) return null;
      this.#remove(away.id);
    }
    const guest = { id: randomUUID(), name, host, session };
    this.#guests.set(guest.id, guest);
    if (!this.#guestIn(this.#rooms.get(host))) this.#rest(host);
    this.#notice(host, `${name} is er`, true);
    this.#sync([host]);
    return guest;
  }

  guest = (session: string): Person | undefined => [...this.#guests.values()].find((g) => g.session === session);

  /** A guest who logs out is gone, and a host takes the guests along. */
  signOut(id: string) {
    const guest = this.#guests.get(id);
    if (!guest) return this.#endVisit(id);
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
      case 'cancel':
        if (invite?.from === id) this.#endInvite(id);
        break;
      case 'share':
        this.#share(id);
        break;
      case 'unshare':
        this.#endVisit(id);
        break;
      case 'answer':
        if (invite?.to !== id || typeof m.yes !== 'boolean') break;
        this.#endInvite(id);
        if (m.yes) this.#open(invite.choice, [invite.from, id]);
        else this.#notice(invite.from, `${this.#name(id)} wil nu niet spelen`);
        break;
      case 'move':
        if (room) this.#update(room, this.#rules(room).move(room.state, this.#seat(room, id), m.move));
        break;
      case 'again':
        if (room) this.#again(room, this.#seat(room, id));
        break;
      case 'leave':
        if (room) this.#close(room, id, 'is gestopt met spelen');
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
    this.#syncAll();
  }

  /** The country behind a flag this player is looking at. */
  flag(id: string, flag: string): string | null {
    const room = this.#rooms.get(id);
    return (room && this.#rules(room).flag?.(room.state, flag)) ?? null;
  }

  #rules = (room: Room) => games[room.choice.game];
  #person = (id: string): Person | undefined => this.#guests.get(id) ?? this.#players().find((p) => p.id === id);
  #name = (id: string) => this.#person(id)?.name ?? 'Iemand';
  #guestsOf = (host: string) => [...this.#guests.values()].filter((g) => g.host === host);
  /** A guest never starts a game, so always has the second seat. */
  #guestIn = (room?: Room) => this.#guests.get(room?.seats[1] ?? '');
  /** Everyone this person can see and invite. */
  #around = (id: string): Person[] => (this.#guests.has(id) ? [] : [...this.#guestsOf(id), ...this.#players().filter((p) => p.id !== id)]);
  #status = (id: string): Presence => (!this.#online.has(id) ? 'offline' : this.#rooms.has(id) || this.#busy.has(id) ? 'playing' : 'online');
  #seat = (room: Room, id: string): Seat => (room.seats[0] === id ? 0 : 1);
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

  /** Starts the time a visit lasts without a game with a guest. */
  #rest(host: string) {
    const visit = this.#visits.get(host);
    if (!visit) return;
    clearTimeout(visit.timeout);
    visit.timeout = setTimeout(() => {
      this.#endVisit(host);
      this.#notice(host, 'Het delen met gasten is gestopt', true);
    }, VISIT_MS);
  }

  #endVisit(host: string) {
    const visit = this.#visits.get(host);
    if (!visit) return;
    clearTimeout(visit.timeout);
    this.#visits.delete(host);
    for (const { id } of this.#guestsOf(host)) {
      this.#remove(id);
      this.#send(id, { t: 'bye' });
    }
    this.#sync([host]);
  }

  #remove(guest: string) {
    this.#endInvite(guest);
    const room = this.#rooms.get(guest);
    if (room) this.#close(room, guest, 'is gestopt met spelen');
    this.#guests.delete(guest);
  }

  /** Unlike an invite for now, this reaches someone who is away or busy. */
  #plan(from: string, to: unknown, choice: Choice, minutes: unknown) {
    const friend = this.#players().find((p) => p.id === to && p.id !== from);
    if (!this.#plans || !friend || !(DELAYS as readonly unknown[]).includes(minutes)) return;
    if (this.#plans.add(from, friend.id, choice, minutes as number)) this.#sync([from, friend.id]);
    else this.#notice(from, `Je hebt al een afspraak met ${friend.name}`);
  }

  #startPlan(by: string, id: string) {
    const plan = this.#plans?.ready(by, id);
    if (!plan || this.#blocked(by, plan.from === by ? plan.to : plan.from)) return;
    // Both agreed already, so a question for right now that is still open gives way.
    this.#endInvite(plan.from);
    this.#endInvite(plan.to);
    this.#plans!.remove(plan.id);
    this.#open({ game: plan.game, region: plan.region, type: plan.type }, [plan.from, plan.to]);
  }

  #blocked = (me: string, friend: string): PlanView['blocked'] =>
    this.#status(me) === 'playing' ? 'self' : this.#status(friend) === 'offline' ? 'away' : this.#status(friend) === 'playing' ? 'busy' : null;

  #planFor({ id, from, to, game, region, type, at, state }: Plan, me: string): PlanView {
    const friend = from === me ? to : from;
    return { id, game, region, type, at, state, dir: to === me ? 'in' : 'out', name: this.#name(friend), blocked: this.#blocked(me, friend) };
  }

  #invite(from: string, to: unknown, choice: Choice) {
    const pending = this.#invites.get(from);
    if (pending) return void (pending.to === from && this.#notice(from, `${this.#name(pending.from)} daagde jou net uit`));
    if (typeof to !== 'string' || !this.#around(from).some((p) => p.id === to)) return;
    if (!this.#online.has(to)) return void this.#notice(from, `${this.#name(to)} is niet meer online`);
    if (this.#status(to) === 'playing' || this.#invites.has(to)) return void this.#notice(from, `${this.#name(to)} is net bezet`);
    const timeout = setTimeout(() => {
      this.#endInvite(from);
      this.#notice(from, `${this.#name(to)} heeft niet geantwoord`);
    }, INVITE_MS);
    const invite = { from, to, choice, timeout };
    this.#invites.set(from, invite).set(to, invite);
    this.#sync([from, to]);
  }

  #endInvite(id: string) {
    const invite = this.#invites.get(id);
    if (!invite) return;
    clearTimeout(invite.timeout);
    this.#invites.delete(invite.from);
    this.#invites.delete(invite.to);
    this.#sync([invite.from, invite.to]);
  }

  #start = ({ game, region, type }: Choice, first: Seat) => games[game].start(first, false, region ? REGIONS[region] : undefined, type);

  #open(choice: Choice, seats: Room['seats']) {
    const room: Room = { id: randomUUID(), choice, seats, state: this.#start(choice, 0), round: 1, wins: [0, 0], again: [false, false], clock: null, away: new Map() };
    for (const id of seats) this.#rooms.set(id, room);
    const guest = this.#guestIn(room);
    if (guest) clearTimeout(this.#visits.get(guest.host)?.timeout);
    this.#wind(room);
    this.#syncAll();
  }

  #close(room: Room, by: string, why: string) {
    clearTimeout(room.clock?.timeout);
    for (const timeout of room.away.values()) clearTimeout(timeout);
    const guest = this.#guestIn(room);
    if (guest) this.#rest(guest.host);
    for (const id of room.seats) {
      this.#rooms.delete(id);
      if (id !== by) this.#notice(id, `${this.#name(by)} ${why}`);
    }
    this.#syncAll();
  }

  #update(room: Room, state: any) {
    if (state === null) return;
    room.state = state;
    const result = this.#rules(room).result(state);
    if (result === 0 || result === 1) room.wins[result]++;
    this.#wind(room);
    this.#sync(room.seats);
  }

  #again(room: Room, seat: Seat) {
    if (this.#rules(room).result(room.state) === null) return;
    room.again[seat] = true;
    if (room.again[other(seat)]) {
      room.round++;
      room.again = [false, false];
      room.state = this.#start(room.choice, room.round % 2 === 0 ? 1 : 0);
      this.#wind(room);
    }
    this.#sync(room.seats);
  }

  /** What the game does next by itself. It waits for a player who is away. */
  #next = (room: Room) => (room.away.size ? null : (this.#rules(room).timer?.(room.state) ?? null));

  /** Sets the clock for what comes next, or leaves it running when that has not changed. */
  #wind(room: Room) {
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

  #syncAll = () => this.#sync(this.#online);

  #sync(ids: Iterable<string>) {
    for (const id of ids) {
      const me = this.#online.has(id) && this.#person(id);
      if (me) this.#send(me.id, { t: 'state', ...this.#snapshot(me) });
    }
  }

  #snapshot(me: Person): Snapshot {
    const invite = this.#invites.get(me.id), room = this.#rooms.get(me.id), host = this.#guests.get(me.id)?.host;
    return {
      me: { id: me.id, name: me.name },
      players: this.#around(me.id).map(({ id, name, push }) => ({ id, name, status: this.#status(id), guest: this.#guests.has(id), push: !!push })),
      plans: (this.#plans?.of(me.id) ?? []).map((p) => this.#planFor(p, me.id)),
      code: this.#visits.get(me.id)?.code ?? null,
      host: host ? { name: this.#name(host), status: this.#status(host) } : null,
      invite: invite ? { dir: invite.to === me.id ? 'in' : 'out', ...invite.choice, name: this.#name(invite.to === me.id ? invite.from : invite.to) } : null,
      room: room ? this.#roomFor(room, this.#seat(room, me.id)) : null,
    };
  }

  #roomFor(room: Room, seat: Seat): Snapshot['room'] {
    const game = this.#rules(room), result = game.result(room.state), opponent = room.seats[other(seat)];
    return {
      id: room.id,
      ...room.choice,
      seat,
      opponent: { name: this.#name(opponent), away: room.away.has(opponent) },
      wins: room.wins,
      round: room.round,
      result: result === null || typeof result === 'string' ? result : result === seat ? 'win' : 'lose',
      again: room.again,
      timer: room.clock && { left: Math.max(0, room.clock.due - Date.now()), total: room.clock.ms },
      view: game.view(room.state, seat),
    };
  }
}
