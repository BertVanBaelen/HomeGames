import { randomInt, randomUUID } from 'node:crypto';
import { games } from '../shared/games/index.ts';
import { other } from '../shared/games/types.ts';
import { flagCode } from '../shared/games/vlaggen.ts';
import { WITH_REGION, type GameId, type Presence, type Seat, type Snapshot, type ToClient } from '../shared/protocol.ts';
import { REGIONS, WORLD } from '../shared/regions.ts';

const INVITE_MS = 60_000, AWAY_MS = 60_000, AWAY_SOLO_MS = 30 * 60_000, BOT_MS = 1_000;
const VISIT_MS = 60 * 60_000, MAX_GUESTS = 10;
/** All a guest may ask for. Stopping goes through `signOut`. */
const GUEST_MAY: unknown[] = ['answer', 'move', 'again', 'leave'];

interface Person {
  id: string;
  name: string;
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
  game: GameId;
  region: string | null;
  timeout: NodeJS.Timeout;
}
interface Room {
  id: string;
  game: GameId;
  /** Null for games that have nothing to do with countries. */
  region: string | null;
  /** The second seat is null when the computer plays. */
  seats: [string, string | null];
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
  /** Both players of an invite or a room point to the same object. */
  #invites = new Map<string, Invite>();
  #rooms = new Map<string, Room>();
  /** The code each host shares. It ends by itself when nobody plays with a guest. */
  #visits = new Map<string, { code: string; timeout?: NodeJS.Timeout }>();
  /** Only in memory, so nothing about a guest is kept. */
  #guests = new Map<string, Guest>();

  constructor(players: () => Person[], send: (id: string, msg: ToClient) => void) {
    this.#players = players;
    this.#send = send;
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
    this.#endInvite(id);
    const room = this.#rooms.get(id);
    if (room) {
      room.away.set(id, setTimeout(() => this.#close(room, id, 'is weg, het spel is gestopt'), room.seats[1] === null ? AWAY_SOLO_MS : AWAY_MS));
      this.#wind(room);
    }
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
    const room = this.#rooms.get(id), invite = this.#invites.get(id);
    switch (m.t) {
      case 'solo':
        if (!game || room) break;
        if (!invite) this.#open(game, region, [id, null]);
        else if (invite.to === id) this.#invitedFirst(invite);
        break;
      case 'invite':
        if (game && !room) this.#invite(id, m.to, game, region);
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
        if (m.yes) this.#open(invite.game, invite.region, [invite.from, id]);
        else this.#notice(invite.from, `${this.#name(id)} wil nu niet spelen`);
        break;
      case 'move':
        if (room) this.#update(room, games[room.game].move(room.state, this.#seat(room, id), m.move));
        break;
      case 'again':
        if (room) this.#again(room, this.#seat(room, id));
        break;
      case 'leave':
        if (room) this.#close(room, id, 'is gestopt met spelen');
    }
  }

  /** The country behind a flag this player is looking at. */
  flag(id: string, flag: string): string | null {
    const room = this.#rooms.get(id);
    return room?.game === 'vlaggen' ? flagCode(room.state, flag) : null;
  }

  #person = (id: string): Person | undefined => this.#guests.get(id) ?? this.#players().find((p) => p.id === id);
  #name = (id: string) => this.#person(id)?.name ?? 'Iemand';
  #guestsOf = (host: string) => [...this.#guests.values()].filter((g) => g.host === host);
  /** A guest never starts a game, so always has the second seat. */
  #guestIn = (room?: Room) => this.#guests.get(room?.seats[1] ?? '');
  /** Everyone this person can see and invite. */
  #around = (id: string): Person[] => (this.#guests.has(id) ? [] : [...this.#guestsOf(id), ...this.#players().filter((p) => p.id !== id)]);
  #status = (id: string): Presence => (!this.#online.has(id) ? 'offline' : this.#rooms.has(id) ? 'playing' : 'online');
  #seat = (room: Room, id: string): Seat => (room.seats[0] === id ? 0 : 1);
  #notice = (id: string, text: string, info?: true) => this.#online.has(id) && this.#send(id, { t: 'notice', text, info });

  #invitedFirst = (invite: Invite) => this.#notice(invite.to, `${this.#name(invite.from)} daagde jou net uit`);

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

  #invite(from: string, to: unknown, game: GameId, region: string | null) {
    const pending = this.#invites.get(from);
    if (pending) return void (pending.to === from && this.#invitedFirst(pending));
    if (typeof to !== 'string' || !this.#around(from).some((p) => p.id === to)) return;
    if (!this.#online.has(to)) return void this.#notice(from, `${this.#name(to)} is niet meer online`);
    if (this.#rooms.has(to) || this.#invites.has(to)) return void this.#notice(from, `${this.#name(to)} is net bezet`);
    const timeout = setTimeout(() => {
      this.#endInvite(from);
      this.#notice(from, `${this.#name(to)} heeft niet geantwoord`);
    }, INVITE_MS);
    const invite = { from, to, game, region, timeout };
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

  #start = (game: GameId, region: string | null, first: Seat, solo: boolean) => games[game].start(first, solo, region ? REGIONS[region] : undefined);

  #open(game: GameId, region: string | null, seats: Room['seats']) {
    const room: Room = { id: randomUUID(), game, region, seats, state: this.#start(game, region, 0, seats[1] === null), round: 1, wins: [0, 0], again: [false, false], clock: null, away: new Map() };
    for (const id of seats) if (id) this.#rooms.set(id, room);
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
      if (!id) continue;
      this.#rooms.delete(id);
      if (id !== by) this.#notice(id, `${this.#name(by)} ${why}`);
    }
    this.#syncAll();
  }

  #update(room: Room, state: any) {
    if (state === null) return;
    room.state = state;
    const result = games[room.game].result(state);
    if (result === 0 || result === 1) room.wins[result]++;
    this.#wind(room);
    this.#sync(room.seats);
  }

  #again(room: Room, seat: Seat) {
    if (games[room.game].result(room.state) === null) return;
    room.again[seat] = true;
    if (room.seats[1] === null || room.again[other(seat)]) {
      room.round++;
      room.again = [false, false];
      room.state = this.#start(room.game, room.region, room.round % 2 === 0 ? 1 : 0, room.seats[1] === null);
      this.#wind(room);
    }
    this.#sync(room.seats);
  }

  /** What the game does next by itself: its own clock, or the computer's move. */
  #next(room: Room) {
    const game = games[room.game], { state } = room;
    if (room.away.size) return null;
    if (game.timer) return game.timer(state);
    if (room.seats[1] !== null || game.turn(state) !== 1) return null;
    return { key: 'bot', ms: BOT_MS, next: () => game.move(state, 1, game.bot!(state)) };
  }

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

  #sync(ids: Iterable<string | null>) {
    for (const id of ids) {
      const me = id && this.#online.has(id) && this.#person(id);
      if (me) this.#send(me.id, { t: 'state', ...this.#snapshot(me) });
    }
  }

  #snapshot(me: Person): Snapshot {
    const invite = this.#invites.get(me.id), room = this.#rooms.get(me.id), host = this.#guests.get(me.id)?.host;
    return {
      me: { id: me.id, name: me.name },
      players: this.#around(me.id).map(({ id, name }) => ({ id, name, status: this.#status(id), guest: this.#guests.has(id) })),
      code: this.#visits.get(me.id)?.code ?? null,
      host: host ? { name: this.#name(host), status: this.#status(host) } : null,
      invite: invite ? { dir: invite.to === me.id ? 'in' : 'out', game: invite.game, region: invite.region, name: this.#name(invite.to === me.id ? invite.from : invite.to) } : null,
      room: room ? this.#roomFor(room, this.#seat(room, me.id)) : null,
    };
  }

  #roomFor(room: Room, seat: Seat): Snapshot['room'] {
    const game = games[room.game], result = game.result(room.state), opponent = room.seats[other(seat)];
    return {
      id: room.id,
      game: room.game,
      region: room.region,
      seat,
      opponent: opponent ? { name: this.#name(opponent), away: room.away.has(opponent) } : null,
      wins: room.wins,
      round: room.round,
      result: result === null || typeof result === 'string' ? result : result === seat ? 'win' : 'lose',
      again: room.again,
      timer: room.clock && { left: Math.max(0, room.clock.due - Date.now()), total: room.clock.ms },
      view: game.view(room.state, seat),
    };
  }
}
