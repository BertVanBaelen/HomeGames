# Bouwplan: uitnodigen voor later, met meldingen

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Een speler nodigt een andere uit voor over 5, 15, 30 of 60 minuten; die antwoordt vanaf een melding of in de app, en beiden krijgen vooraf een herinnering.

**Architecture:** `plans.ts` bevat de regels en bewaart afspraken in SQLite; `lobby.ts` blijft het enige dat weet wie er is en een spel opent. `push.ts` verstuurt web push; een klein script in de bestaande service worker toont de meldingen en stuurt antwoorden via HTTP terug.

**Tech Stack:** bestaand (Node 26, Fastify, `node:sqlite`, React, vite-plugin-pwa, vitest, playwright-core) plus `web-push@4.0.0` en `@types/web-push` (dev).

**Spec:** [2026-12-25-uitnodigingen-design.md](../specs/2026-12-25-uitnodigingen-design.md). Lees het mee.

## Voor je begint

- Zeeslag wijzigt `protocol.ts`, `games/index.ts` en `Lobby.tsx`. Vertrek van `main` als Zeeslag daar staat, anders van `feat/zeeslag`, en voeg dan pas samen na Zeeslag.
- Maak een aparte werkkopie met branch `feat/uitnodigingen` (skill `superpowers:using-git-worktrees`). Zet er het ontwerp en dit plan in en leg ze als eerste vast.

## Global Constraints

- Tijdstippen: **Nu** (standaard, ongewijzigd), 5, 15, 30, 60 minuten.
- Herinnering 5 minuten vooraf; geen als er bij het aanvaarden 5 minuten of minder zijn. Een kwartier na het uur verdwijnt de afspraak.
- Hoogstens één lopende afspraak per twee spelers.
- Gasten plannen niet, worden niet ingepland en krijgen geen meldingen.
- Alleen https-adressen van de meldingsdiensten van Google, Apple, Mozilla en Microsoft.
- Geen nieuwe verplichte instelling in de add-on.
- Geen e-mailadressen, domeinnamen of geheimen in code, tests of documentatie (`example.com` mag, zoals in de bestaande tests). Geen e-mailadres in een melding.
- Tekst op het scherm in het Nederlands; code, commentaar en commitberichten in het Engels. Uren als `nl-BE`, `HH:MM`, in de tijd van het toestel.
- `web-push` heeft enkel benoemde exports: `import { sendNotification, generateVAPIDKeys } from 'web-push'`.

## Review Focus

1. Meldingsdienst weg, traag of "toestel bestaat niet meer": server en spellen lopen door, dood toestel wordt gewist (taak 3).
2. Antwoord vanaf een oude melding (geannuleerd, verlopen, al beantwoord): niets verandert en de melding zegt het (taak 1 en 4).
3. Herstart of back-up rond het herinneringsmoment: precies één herinnering (taak 1).
4. Gedeeld toestel, een andere speler logt in: meldingen volgen enkel die speler (taak 3).
5. Beiden tikken tegelijk op **Start**: één spel (taak 2).

---

### Task 1: Afspraken: regels en opslag

**Files:**
- Create: `src/server/plans.ts`, `src/server/plans.test.ts`
- Modify: `src/shared/protocol.ts`, `src/server/db.ts`, `src/shared/games/index.ts`, `src/web/ui.tsx`, `src/web/GameRoom.tsx`

**Interfaces:**
- Produces, in `protocol.ts`:

```ts
export const DELAYS = [5, 15, 30, 60] as const;
export type PlanState = 'open' | 'accepted' | 'declined' | 'cancelled' | 'unanswered';
export interface PushMessage {
  kind: 'invite' | 'accepted' | 'declined' | 'unanswered' | 'reminder' | 'cancelled';
  plan: string;
  /** The other player. */
  name: string;
  /** The game, with version and region when they are not the usual ones. */
  title: string;
  at: number;
}
```

- Produces, in `db.ts`: `interface Plan extends Choice { id: string; from: string; to: string; at: number; state: PlanState; reminded: boolean; viewer: string | null }` en `plans(): Plan[]`, `savePlan(p: Plan): void` (invoegen of vervangen), `dropPlan(id: string): void`. Tabel `plans`, kolommen `sender` en `receiver` met `REFERENCES players(id) ON DELETE CASCADE`.
- Produces, in `games/index.ts`: `special(choice: Choice): string` en `title(choice: Choice): string`, verhuisd uit `ui.tsx` (werk de imports bij).
- Produces, in `plans.ts`:

```ts
export type Notify = (to: string, message: PushMessage) => void;
export const REMIND_MS = 5 * 60_000, KEEP_MS = 15 * 60_000;
export class Plans {
  constructor(db: Db, notify: Notify);
  add(from: string, to: string, choice: Choice, minutes: number): boolean; // false: this pair has one already
  answer(by: string, id: string, yes: boolean): string[] | null; // players to update; null: no longer holds
  cancel(by: string, id: string): string[] | null;
  dismiss(by: string, id: string): string[] | null;
  ready(by: string, id: string): Plan | null; // an accepted plan of this player
  remove(id: string): void;
  of(player: string): Plan[]; // what this player sees, earliest first
  tick(): string[]; // players to update
}
```

Overgangen (`viewer` is wie een beëindigde afspraak nog ziet; een lopende ziet wie `from` of `to` is):

| Van | Gebeurtenis | Wie mag | Naar | `viewer` | Melding aan |
|---|---|---|---|---|---|
| (nieuw) | `add` | | `open` | | `to`: `invite` |
| `open` | `answer(true)` vóór `at` | `to` | `accepted` | | `from`: `accepted` |
| `open` | `answer(false)` vóór `at` | `to` | `declined` | `from` | `from`: `declined` |
| `open` | `cancel` | `from` | `cancelled` | `to` | `to`: `cancelled` |
| `accepted` | `cancel` | beiden | `cancelled` | de ander | de ander: `cancelled` |
| `open` | `tick`, `now >= at` | | `unanswered` | `from` | `from`: `unanswered` |
| `accepted` | `tick`, `at - REMIND_MS <= now < at`, niet `reminded` | | `accepted` | | beiden: `reminder` |
| beëindigd | `dismiss` | `viewer` | weg | | |
| elke | `tick`, `now >= at + KEEP_MS` | | weg | | |

- [ ] **Step 1: Write the failing test** (`src/server/plans.test.ts`)

```ts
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
```

- [ ] **Step 2:** `npx vitest run src/server/plans.test.ts` → FAIL (`./plans.ts` bestaat niet).
- [ ] **Step 3:** Schrijf de types, de tabel, `plans.ts` en de verhuizing van `special`/`title`. `reminded` gaat op waar vóór het versturen.
- [ ] **Step 4:** `npx vitest run src/server/plans.test.ts && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `Keep planned invites and their rules`.

---

### Task 2: De lobby

**Files:**
- Modify: `src/server/lobby.ts`, `src/shared/protocol.ts`
- Test: `src/server/lobby.test.ts`

**Interfaces:**
- Consumes: `Plans`, `DELAYS`, `PlanState`.
- Produces, in `protocol.ts`:

```ts
export interface PlanView extends Choice {
  id: string;
  dir: 'in' | 'out';
  name: string;
  at: number;
  state: PlanState;
  /** Why Start cannot be tapped now: I play, the other is not here, or the other plays. */
  blocked: 'self' | 'away' | 'busy' | null;
}
// Snapshot: players: { id; name; status; guest; push: boolean }[]; plans: PlanView[];
// ToServer:
//   | ({ t: 'plan'; to: string; in: number } & Choice)
//   | { t: 'plan-answer'; plan: string; yes: boolean }
//   | { t: 'plan-cancel' | 'plan-dismiss' | 'plan-start'; plan: string }
```

- Produces, in `lobby.ts`: `constructor(players, send, plans?: Plans)`; `Person.push?: boolean`; `answerPlan(id: string, plan: string, yes: boolean): boolean`; `tick(): void`; `refresh(): void` (stuurt iedereen de nieuwe stand).

Regels: `plan` geldt enkel als `in` in `DELAYS` zit en `to` een andere speler met account is (ook afwezig of bezig). Heeft het paar er al een: notice `Je hebt al een afspraak met <naam>`. `plan-start` geldt enkel als de ander `online` is en de aanvrager niet `playing`; het beëindigt wachtende uitnodigingen voor **Nu** van beiden, wist de afspraak en opent het spel met de uitnodiger op stoel 0. Gasten: `GUEST_MAY` blijft zoals het is.

- [ ] **Step 1: Write the failing test** (nieuw `describe('planning')` in `lobby.test.ts`)

```ts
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
```

- [ ] **Step 2:** `npx vitest run src/server/lobby.test.ts` → de nieuwe tests FAIL.
- [ ] **Step 3:** Voeg de berichten, `plans` en `players[].push` toe aan de snapshot en de methodes aan `Lobby`. In `main.tsx` krijgt de lege stand `plans: []`.
- [ ] **Step 4:** `npx vitest run src/server && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `Plan a game for later from the lobby`.

---

### Task 3: Versturen en de routes

**Files:**
- Create: `src/server/push.ts`, `src/server/push.test.ts`
- Modify: `src/server/db.ts`, `src/server/app.ts`, `src/server/auth.ts`, `src/server/main.ts`, `package.json`, `package-lock.json`

**Interfaces:**
- Consumes: `PushMessage`, `Plans`, `KEEP_MS`, `Lobby.answerPlan/tick/refresh`.
- Produces, in `db.ts`: `interface Device { endpoint: string; player: string; p256dh: string; auth: string; origin: string }`; `devices(player): Device[]`, `addDevice(d)` (vervangt op `endpoint`), `dropDevice(endpoint, player?)`, `pushKeys()`, `savePushKeys(keys)`; `players()` geeft ook `push: boolean`. Tabellen `devices` (cascade op speler) en `settings (key, value)`.
- Produces, in `push.ts`:

```ts
export interface Push {
  key: string; // the public VAPID key
  send: (device: Device, message: PushMessage) => Promise<number>; // HTTP status of the push service
}
export function webPush(db: Db): Push; // makes the keys once and keeps them
export function pushService(endpoint: string): boolean;
```

- Produces, in `auth.ts`: `account(db, req): Player | undefined` (nooit een gast).
- Produces, `buildApp({ ..., push?: Push | null })`, standaard `null`.

Vastgelegd:
- `pushService`: `https:`, geen poort of gebruikersnaam, host is `fcm.googleapis.com` of `updates.push.services.mozilla.com`, of eindigt op `.push.apple.com` of `.notify.windows.com`.
- `send`: `sendNotification` met `TTL` = seconden tot `at + KEEP_MS` (minstens 60), `urgency: 'high'`, `timeout: 10_000`, `vapidDetails.subject` = `device.origin` als dat met `https:` begint, anders `mailto:homegames@localhost`. Een `WebPushError` geeft zijn `statusCode` terug.
- `notify` stuurt naar elk toestel van de speler; `origin` van een toestel is `req.site.origin` bij het aanmelden.
- In `app.ts` wacht niets op het versturen. 404 of 410 wist het toestel; andere fouten gaan als waarschuwing in het logboek, **zonder** het adres.
- `lobby.tick()` komt in de bestaande `ping`-interval.

| Route | Body | Antwoord |
|---|---|---|
| `GET /api/push` | | `{ key: string \| null }`, 401 zonder account |
| `POST /api/device` | `{ endpoint, keys: { p256dh, auth } }` | 204; 400 als het geen meldingsdienst is; 401 |
| `POST /api/device/off` | `{ endpoint }` | 204, wist enkel een eigen toestel; 401 |
| `POST /api/plan/answer` | `{ plan, yes }` | 204; 409 als het niet meer geldt; 401 |
| `POST /api/logout` | `{ device? }` | zoals nu, en wist dat toestel |

Schema's zoals in `auth.ts`: `endpoint` hoogstens 1000 tekens, `p256dh` en `auth` hoogstens 200 en enkel `[A-Za-z0-9_-]`. `/api/device`, `/api/device/off` en uitloggen met een toestel roepen `lobby.refresh()` aan.

- [ ] **Step 1:** `npm install web-push@4.0.0 && npm install -D @types/web-push`
- [ ] **Step 2: Write the failing test** (`push.test.ts`, met `app.inject` en de koppen van `auth.test.ts`; sessies met `db.addSession`)

```ts
test.each(['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://db5p.notify.windows.com/w/x'])('a push service: %s', (url) => expect(pushService(url)).toBe(true));
test.each(['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:444/x', 'https://a@fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://127.0.0.1/x', 'nonsense'])('not one: %s', (url) => expect(pushService(url)).toBe(false));
test('the keys are made once', () => {
  const db = openDb(':memory:', []);
  expect(webPush(db).key).toBe(webPush(db).key);
  expect(webPush(db).key.length).toBeGreaterThan(80);
});
```

En met een nagebootste `send` (`status` of een fout instelbaar), spelers Noor en Sam, een gast, en een afspraak van Noor aan Sam via `db.savePlan`:

- `registering, answering and logging out`: Noor meldt een toestel aan → 204 en `db.players()` toont `push: true`; Sam antwoordt `yes` → 204, en `send` kreeg `{ kind: 'accepted', name: 'Sam', title: 'Uno' }` voor Noors toestel; nog eens → 409; Noor logt uit met `{ device }` → `db.devices('n')` is leeg.
- `a guest and a stranger get nothing`: elke route met gastcookie en zonder cookie → 401; `/api/device` met `https://evil.example/x` → 400.
- `a shared device follows who signed in last`: Noor en daarna Sam melden hetzelfde adres aan → `devices('n')` leeg, `devices('s')` heeft er één; Noor kan het met `/api/device/off` niet wissen.
- `a push service that fails hurts nothing`: `send` gooit → antwoorden blijft 204 en `/healthz` 200; `send` geeft 410 → na een `await vi.waitFor` is het toestel weg.

- [ ] **Step 3:** `npx vitest run src/server/push.test.ts` → FAIL.
- [ ] **Step 4:** Schrijf `push.ts`, de tabellen en routes; `main.ts` geeft `push: webPush(db)` mee.
- [ ] **Step 5:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 6:** Commit `Send web push and take answers over HTTP`.

---

### Task 4: Meldingen in de service worker

**Files:**
- Create: `src/web/public/push.js`, `src/web/push.test.ts`
- Modify: `vite.config.ts` (`workbox.importScripts: ['push.js']`)

**Interfaces:**
- Consumes: `PushMessage`, `POST /api/plan/answer` (204 of 409).

Teksten (`m` is het bericht, `uur` de `HH:MM` van `m.at`):

| `kind` | Tekst |
|---|---|
| `invite` | `{name} wil om {uur} {title} spelen`, met knoppen `yes` "Accepteren" en `no` "Afwijzen" |
| `accepted` | `{name} doet mee: {title} om {uur}` |
| `declined` | `{name} doet niet mee om {uur}` |
| `unanswered` | `{name} heeft niet geantwoord` |
| `reminder` | `Over {n} minuten {title} met {name}` (`1 minuut`; `n` op het toestel berekend, minstens 1) |
| `cancelled` | `{name} heeft {title} om {uur} geannuleerd` |

Elke push toont een melding: `tag: m.plan`, `renotify: true`, `data: m`, `icon: '/icon-192.png'`. Tik op een knop: sluit, stuur het antwoord; 204 → `Je doet mee om {uur}` of `Je hebt afgewezen`; 409 → `Deze uitnodiging geldt niet meer`; al het andere → open de app. Tik op de melding: focus een open venster, anders `openWindow('/')`.

- [ ] **Step 1: Write the failing test** (`src/web/push.test.ts`): laad `push.js` met `node:vm` in een context met een nagebootste `self` (`addEventListener`, `registration.showNotification`, `clients.matchAll/openWindow`), `fetch`, en de `Date` van de test. `AT = new Date(2026, 0, 1, 20, 15).getTime()`.

  - `every kind has its text`: de zes teksten hierboven letterlijk voor Lotte, Uno, 20:15; enkel `invite` heeft `actions` `['yes', 'no']`; de herinnering op 20:10 zegt `Over 5 minuten Uno met Lotte`, op 20:14 `Over 1 minuut Uno met Lotte`.
  - `a tap on a button answers`: `fetch` kreeg `'/api/plan/answer'` met body `{"plan":"p1","yes":true}`; getoond `Je doet mee om 20:15`. Met status 409: `Deze uitnodiging geldt niet meer`.
  - `without a session or connection the app opens`: status 401 en een `fetch` die gooit → telkens `openWindow('/')`.
  - `a tap on the notification shows the app`: met een venster → `focus()`; zonder → `openWindow('/')`.

- [ ] **Step 2:** `npx vitest run src/web/push.test.ts` → FAIL (bestand bestaat niet).
- [ ] **Step 3:** Schrijf `push.js` en de regel in `vite.config.ts`.
- [ ] **Step 4:** `npx vitest run src/web/push.test.ts && npm run build && grep -c push.js dist/sw.js` → PASS en minstens 1.
- [ ] **Step 5:** Commit `Show notifications and answer from them`.

---

### Task 5: De schermen

**Files:**
- Create: `src/web/push.ts`, `src/web/Plans.tsx`, `e2e/plans.test.ts`
- Modify: `src/web/Lobby.tsx`, `src/web/main.tsx`, `src/web/Install.tsx` (exporteer `APPLE`)

**Interfaces:**
- Consumes: `PlanView`, `DELAYS`, `title`, de berichten uit taak 2, de routes uit taak 3.
- Produces, in `push.ts`: `usePush(): { state: 'unsupported' | 'install' | 'denied' | 'off' | 'on' | null; toggle: () => void }` en `subscription(): Promise<PushSubscription | null>` (via `getRegistration()`, dat ook zonder service worker antwoordt).
- Produces, in `Plans.tsx`: `clock(at: number): string`, `<PushButton />`, `<Appointments plans online send />` (alles behalve binnenkomende `open`), `<Incoming plans send />` (enkel die).

Vastgelegd:
- `install`: `APPLE` en niet in de geïnstalleerde app. `unsupported` (knop verborgen): geen `PushManager` of `key: null`.
- `toggle` roept `Notification.requestPermission()` aan **vóór elke andere `await`**, anders weigert iOS. Daarna `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })` en `POST /api/device`. Haal `key` op bij het laden. Staat het aan, stuur de aanmelding bij elk laden opnieuw.
- Uitloggen (`main.tsx`): `subscription()`, dan `post('/api/logout', { device: sub?.endpoint })`, dan `sub?.unsubscribe()`, dan `onSignedOut`.
- Knopteksten: `Meldingen aanzetten`, `Meldingen uitzetten`, `Zet eerst de app op je beginscherm`, `Meldingen zijn geweigerd. Sta ze toe in de instellingen van je browser.` De knop staat in de lobby bij "Delen met gasten" en "Download de app".
- Spelvenster: `<fieldset>` met legend `Wanneer?` en radio's `Nu`, `5`, `15`, `30`, `60 min`; begint op `Nu`. Daarboven niets veranderd. Bij later: alle spelers behalve gasten, nooit uitgeschakeld, `Nodig {naam} uit`, rechts `om {uur}` of `meldingen uit`; een tik stuurt `plan` en sluit het venster.
- Kaart: `{title} met {naam}`, `om {uur}`, `Nog {n} minuten` of `Het is zover`. `open`: `Wacht op antwoord` en `Annuleren`. `accepted`: `Start` en `Annuleren`; bij `blocked` is `Start` uit met `Start zodra {naam} online is`, `{naam} is nog aan het spelen` of `Stop eerst je spel`. Beëindigd: `{naam} doet niet mee`, `{naam} heeft niet geantwoord` of `{naam} heeft geannuleerd`, met een knop `✕` (`aria-label="Weghalen"`). Zonder verbinding geen knoppen.
- `Incoming` staat in `main.tsx` naast de schermen, `sticky` onderaan, ook tijdens een spel: `{naam} wil om {uur} {title} spelen`, `Accepteren`, `Afwijzen`.

- [ ] **Step 1: Write the failing test** (`e2e/plans.test.ts`, met `site`, `button`, `shot`, `problems` uit `e2e/site.ts`)

```ts
test('plan a game for later, accept it and start', async () => {
  const s = await site(), noor = (await s.visit('noor')).page, sam = (await s.visit('sam')).page;
  await button(noor, 'Uno').click();
  await noor.getByRole('radio', { name: '15' }).check();
  await button(noor, /Nodig Sam uit/).click();
  await noor.getByText('Wacht op antwoord').waitFor();
  await sam.getByText(/Noor wil om \d\d:\d\d Uno spelen/).waitFor();
  await shot(sam, 'plan-incoming');
  await button(sam, 'Accepteren').click();
  await button(noor, 'Start').waitFor();
  await shot(noor, 'plan-card');
  await button(noor, 'Start').click();
  for (const page of [noor, sam]) await page.getByRole('heading', { name: 'Uno' }).waitFor();
  expect(problems).toEqual([]);
});
```

- [ ] **Step 2:** `npm run build && npx vitest run e2e/plans.test.ts` → FAIL (geen radio `15`).
- [ ] **Step 3:** Schrijf `push.ts`, `Plans.tsx` en de wijzigingen.
- [ ] **Step 4:** `npm run typecheck && npm run build && npm run e2e` → PASS. Bekijk `e2e/shots/plan-*.png`.
- [ ] **Step 5:** Commit `Add the screens for planned games`.

---

### Task 6: Versie en uitleg

**Files:**
- Modify: `homegames/config.yaml`, `package.json`, `package-lock.json`, `homegames/CHANGELOG.md`, `homegames/DOCS.md`

- [ ] **Step 1:** Verhoog de minor in `config.yaml` en `package.json` (eerstvolgende vrije na wat er dan staat).
- [ ] **Step 2:** Changelog en DOCS: hoe je meldingen aanzet (iPhone: eerst de app op het beginscherm, geen knoppen op de melding), uitnodigen voor later, wanneer je een melding krijgt, dat de add-on daarvoor naar Google, Apple, Mozilla of Microsoft moet kunnen, en dat een adres weghalen ook de toestellen wist.
- [ ] **Step 3:** `npm run typecheck && npm test && npm run build && npm run e2e` → alles PASS.
- [ ] **Step 4:** Commit `Explain planned games and set the version`.

## Met de hand, na het bouwen

Dit kan niet automatisch; doe het op echte toestellen.

- Android: aanzetten, uitnodiging met twee knoppen ontvangen met de site dicht, aanvaarden vanaf de melding, herinnering ontvangen.
- iPhone: app op het beginscherm, aanzetten, melding ontvangen, tikken opent de app met **Accepteren** en **Afwijzen**.
