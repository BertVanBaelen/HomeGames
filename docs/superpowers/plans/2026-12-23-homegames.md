# HomeGames Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playful two-player games website that runs as a Home Assistant add-on, with sign-in by emailed code and passkey.

**Architecture:** One Fastify process serves the built website, the auth API, the flag images and one WebSocket. Game rules are pure modules behind one `Game` interface; a transport-free `Lobby` class owns presence, invites, rooms and timers, and sends each player a full snapshot on every change. The website renders that snapshot and leaves all rules to the server.

**Tech Stack:** Node 26 (runs the server's TypeScript directly, `node:sqlite`), Fastify, SimpleWebAuthn, React, Vite, Tailwind + daisyUI, Motion, canvas-confetti, flag-icons, Vitest, playwright-core.

**Spec:** `docs/superpowers/specs/2026-12-23-homegames-design.md`; look: `docs/mockup/`.

## Global Constraints

- Server TypeScript must be erasable (no enums or parameter properties) and import with `.ts` extensions.
- All text players see is Dutch. Code, comments and commits are English.
- The repo is public: no real addresses, domains or keys. Tests use `@example.com`.
- Tests never call Resend; `fetch` or the mail function is injected.
- No email address of a player ever reaches another player's browser.
- Port 8080 in the container, 8095 proposed on the host. Architectures `amd64` and `aarch64`.

## Review Focus

- Double tap on a card or answer: the second tap must not play another card or answer the next flag (moves carry a card id or flag id). Tests in Tasks 1 and 2.
- Phone locks during a turn: the game waits, and the clock restarts when the player is back. Test in Task 4.
- Two people invite each other at the same moment: one invite wins, the other gets a notice. Test in Task 4.
- A new code is requested within a minute: the first code still works. Test in Task 3.
- Junk or oversized WebSocket messages: ignored, the server keeps running. Tests in Tasks 1 and 4.

## Files

| File | Responsibility |
|---|---|
| `src/shared/protocol.ts` | Message, snapshot and view types |
| `src/server/games/{types,grid,oxo,vier,uno,vlaggen,index}.ts` | Rules, views and computer moves |
| `src/server/countries.ts` | Country codes, Dutch names, look-alikes, scrubbed SVG |
| `src/server/{options,db,mail,auth,lobby,app,main}.ts` | Settings, storage, Resend, sign-in, rooms, HTTP, start |
| `src/web/*` | Login, lobby, game frame and the four boards |
| `homegames/*`, `repository.yaml`, `.github/workflows/*` | Add-on and release |
| `e2e/play.test.ts` | Two browsers with virtual passkeys |

---

### Task 1: Project and the grid and card games

**Produces:**
```ts
type Seat = 0 | 1;
type Result = Seat | 'draw' | 'done';               // 'done' = solo Vlaggen
interface Game<S> {
  start(first: Seat, solo: boolean): S;
  turn(s: S): Seat | null;                          // null: both may act, or over
  move(s: S, seat: Seat, move: unknown): S | null;  // null: illegal, state unchanged
  view(s: S, seat: Seat): unknown;                  // only what this seat may see
  result(s: S): Result | null;
  bot?(s: S): unknown;                              // move for seat 1
  timer?(s: S): { ms: number; next: () => S } | null;
}
lines(w: number, h: number, n: number): number[][];
winningLine(board: (Seat | null)[], ls: number[][]): number[] | null;
```

- [ ] Scaffold `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitattributes`, `.gitignore`.
- [ ] Write failing tests. **OXO/Vier:** row, column and both diagonals win; full board is `'draw'`; wrong turn, taken cell, full column and junk (`null`, `'x'`, `9.5`, `-1`) return `null`; the bot takes a win, else blocks; Vier's bot never hands over an immediate win when it can avoid it. **Uno:** 108 cards; 7 each; first card is a number; skip and reverse keep the turn; +2/+4 make the other draw and lose the turn; +4 refused while holding the current colour; a card id not in hand is refused; drawing offers only the drawn card or pass; an empty stock reshuffles all but the top; an empty stock and pile passes the turn; `view` has no card of the opponent. **All:** 300 random games end, and the total of Uno cards stays 108.
- [ ] Implement until `npx vitest run src/server/games` passes; commit.

### Task 2: Vlaggen raden

**Consumes:** `Game`. **Produces:** `countryName(code)`, `flagSvg(code): string`, `flagCode(state, flagId): string | null`; move `{ flag: string, pick: 0..3 }`.

- [ ] Write failing tests: 195 countries, each with an SVG and a Dutch name (`ps` is `Palestina`); no scrubbed SVG contains `flag-icons` or an id with the code; 10 different flags; 4 different options including the answer; look-alike pairs never share a question; a pick with an old flag id returns `null`; duo hides the answer and the other's pick until both answered or 20 s passed; solo has no time limit; `view` never contains a country code.
- [ ] Implement until green; commit.

### Task 3: Settings, storage, mail and sign-in

**Produces:** `loadOptions(file)`, `openDb(file)`, `resendMailer(key, from, fetch?)`, `buildApp({ db, options, mail, webDir }): FastifyInstance`, `sessionPlayer(req)`.

Routes: `GET /api/session`, `POST /api/code`, `/api/code/check`, `/api/passkey/options`, `/api/passkey`, `/api/login/options`, `/api/login`, `/api/logout`, `GET /healthz`.

- [ ] Write failing tests with `app.inject`: unreadable options throw and remove nothing; removed addresses lose passkeys and sessions, others keep them; same answer for listed and unlisted addresses, mail only for listed; wrong code five times kills it; expired, reused and other-browser codes fail; second request within a minute sends nothing and the first code still works; at most five per hour; Resend error is logged without key or full address; plain http and wrong `Origin` get 403, `/healthz` does not; passkey options without a checked code get 403.
- [ ] Implement until green; commit.

### Task 4: Lobby, rooms and WebSocket

**Produces:** `new Lobby(players: () => Player[], send: (id, msg) => void)` with `connect(id)`, `disconnect(id)`, `handle(id, msg: unknown)`, `flag(playerId, flagId)`.

- [ ] Write failing tests with fake timers: invite, accept, decline, cancel, 60 s expiry, busy, crossing invites; solo bot answers after a second; moves of outsiders and junk are ignored; away 60 s ends a duo without a winner, back in time continues; away 30 min ends a solo; flag clock stops and restarts; "again" needs both and alternates who starts; leaving tells the other; snapshots hold no email address.
- [ ] Implement, plus the `/api/ws` and `/api/flag/:id` routes with a 25 s ping and 60 s silence limit; commit.

### Task 5: Website

- [ ] Build `Login`, `Lobby`, `Room` and the four boards after the mockup, with Motion (`layoutId` for cards from hand to pile, springs for discs and marks), confetti on a win, `MotionConfig reducedMotion="user"`, reconnect with the notice "Verbinding kwijt, ik probeer opnieuw", and the desktop layout.
- [ ] `npm run build` and `npm run typecheck` pass; commit.

### Task 6: Two browsers

- [ ] `e2e/play.test.ts` with `playwright-core`, installed Chrome and virtual authenticators: sign up two players by code, sign out and in with the passkey, invite, play OXO to a result, drop and restore a connection, play a round of each other game, and check there are no console or CSP errors. Take screenshots at phone and desktop size and look at them.
- [ ] Commit.

### Task 7: Add-on and release

- [ ] `repository.yaml`, `homegames/{config.yaml,Dockerfile,DOCS.md,CHANGELOG.md,icon.png,logo.png,translations}`, CI (typecheck, tests, e2e, image, `/healthz`) and release on tag `v*` that checks the tag against `config.yaml`; commit.
- [ ] Whole-branch review by a fresh reviewer; fix what is real.
