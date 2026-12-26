import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../src/server/app.ts';
import { openDb } from '../src/server/db.ts';
import { countryName } from '../src/shared/countries.ts';
import { games } from '../src/shared/games/index.ts';
import { DECK } from '../src/shared/games/uno.ts';
import { CODES, REGIONS, WORLD } from '../src/shared/regions.ts';
import { startSolo } from '../src/shared/solo.ts';
import world from '../src/web/games/world.json' with { type: 'json' };

/** Needs a build (`npm run build`) and an installed Chrome. Working offline has its own tests, so here every file comes from the server. */
/** The phone is an iPhone with Safari's address bar in view. */
const PHONE = { width: 390, height: 664 }, DESKTOP = { width: 1280, height: 800 };
const NAMES = ['Noor', 'Sam', 'Lotte', 'Finn', 'Eva', 'Tom', 'Mila', 'Jef'];
const EMAILS = [...NAMES, 'Gus', 'Pia'].map((n) => `${n.toLowerCase()}@example.com`);
const codes = new Map<string, string>();
const mailed = async (to: string) => (await vi.waitUntil(() => codes.get(to), 8000))!;
const problems: string[] = [];

let app: Awaited<ReturnType<typeof buildApp>>, browser: Browser, url: string;
interface Player { name: string; page: Page; context: BrowserContext }
let noor: Player, sam: Player, lotte: Player, finn: Player, eva: Player, tom: Player, mila: Player, jef: Player;

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/shots/${name}.png` });
/** Everything of a game can be reached without scrolling. */
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

async function visitor(name: string, viewport: { width: number; height: number }, reducedMotion?: 'reduce'): Promise<Player> {
  const context = await browser.newContext({ viewport, locale: 'nl-BE', reducedMotion, serviceWorkers: 'block' });
  await context.addInitScript(() => {
    const Real = WebSocket;
    window.WebSocket = class extends Real {
      constructor(url: string) {
        super(url);
        (window as any).line = this;
      }
    } as any;
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  // Refused codes and the line we cut on purpose are also reported as errors.
  page.on('console', (m) => m.type() === 'error' && !/status of 400|ERR_INTERNET_DISCONNECTED/.test(m.text()) && problems.push(`${name}: ${m.text()}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await page.goto(url);
  return { name, page, context };
}

async function signUp(name: string, viewport = PHONE, reducedMotion?: 'reduce') {
  const player = await visitor(name, viewport, reducedMotion), { page } = player, email = `${name.toLowerCase()}@example.com`;
  await button(page, 'Eerste keer op dit toestel?').click();
  await page.getByLabel('Je e-mailadres').fill(email);
  await button(page, 'Stuur mij een code').click();
  await page.getByLabel('Code van 6 cijfers').fill(await mailed(email));
  await button(page, 'Verder').click();
  await page.getByLabel('Deze naam zien andere spelers').fill(name);
  await button(page, 'Maak mijn passkey').click();
  await page.getByRole('heading', { name: 'Wat spelen we?' }).waitFor();
  return player;
}

async function together(game: string, a: Player, b: Player, region?: string) {
  await button(a.page, game).click();
  if (region) await a.page.getByLabel('Welke landen?').selectOption(region);
  if (['Uno', 'Vlaggen raden', 'Landen raden'].includes(game)) {
    // Others are here as well, for their own test.
    await button(a.page, 'Niemand').click();
    await a.page.getByRole('group', { name: 'Wie speelt mee?' }).getByRole('button', { name: b.name }).click();
    await button(a.page, 'Vraag 1 speler').click();
  } else await button(a.page, `Samen met ${b.name}`).click();
  if (region) await b.page.getByText(`daagt je uit voor ${game} (${region})`).waitFor();
  await button(b.page, 'Speel mee').click();
  for (const { page } of [a, b]) await page.getByRole('heading', { name: game }).waitFor();
}
/** Takes a square of OXO when it is this player's turn. */
async function cell({ page }: Player, i: number) {
  await page.getByText('Jij bent aan zet').waitFor();
  await button(page, new RegExp(`^Vak ${i},`)).click();
}
const result = (p: Player) => p.page.getByText(/^(Gewonnen!|Gelijkspel|\w+ wint)$/);

beforeAll(async () => {
  const db = openDb(':memory:', EMAILS);
  // Gus was here before, on another device.
  db.addPlayer({ id: 'gus', email: 'gus@example.com', name: 'Gus' });
  app = await buildApp({ db, emails: EMAILS, sendCode: async (to, code) => void codes.set(to, code) });
  await app.listen({ port: 0 });
  url = `http://localhost:${(app.server.address() as AddressInfo).port}`;
  browser = await chromium.launch({ channel: 'chrome' });
  // Eva and Tom asked their device for less motion.
  [noor, sam, lotte, finn, eva, tom, mila, jef] = await Promise.all([signUp('Noor'), signUp('Sam', DESKTOP), signUp('Lotte'), signUp('Finn', DESKTOP), signUp('Eva', PHONE, 'reduce'), signUp('Tom', DESKTOP, 'reduce'), signUp('Mila'), signUp('Jef', DESKTOP)]);
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await app?.close();
});

describe.concurrent('at the same time', () => {
  test('an address that is not listed gets no further', async () => {
    const { page } = await visitor('Mallory', PHONE);
    await button(page, 'Inloggen met passkey').waitFor();
    await page.waitForTimeout(500);
    await shot(page, 'login-phone');
    await button(page, 'Eerste keer op dit toestel?').click();
    await page.getByLabel('Je e-mailadres').fill('mallory@example.com');
    await button(page, 'Stuur mij een code').click();
    await page.getByLabel('Code van 6 cijfers').fill('123456');
    await button(page, 'Verder').click();
    await page.getByText('Die code klopt niet').waitFor();
    await shot(page, 'code-phone');
    await page.context().close();
  });

  test('double taps while signing in do no harm, and there is a way back', async ({ expect }) => {
    const { page } = await visitor('Gus', PHONE);
    const asked: string[] = [];
    // A slow line, so the second tap comes before the first answer.
    await page.route('**/api/code**', async (route) => {
      asked.push(new URL(route.request().url()).pathname);
      await new Promise((r) => setTimeout(r, 400));
      await route.continue();
    });
    await button(page, 'Eerste keer op dit toestel?').click();
    await page.getByLabel('Je e-mailadres').fill('gus@example.com');
    await button(page, 'Stuur mij een code').dblclick();
    await page.getByLabel('Code van 6 cijfers').fill(await mailed('gus@example.com'));
    await button(page, 'Verder').dblclick();
    await page.getByRole('heading', { name: 'Hoi Gus' }).waitFor();
    await page.waitForTimeout(600);
    expect(asked).toEqual(['/api/code', '/api/code/check']);
    // The name is already known, so there is nothing to fill in.
    expect(await page.getByRole('textbox').count()).toBe(0);
    await shot(page, 'name-phone');
    await button(page, 'Terug').click();
    await button(page, 'Inloggen met passkey').waitFor();
    await page.context().close();
  });

  test('OXO to a win with a lost connection, then 4 op een rij', async () => {
    await shot(noor.page, 'lobby-phone');
    await shot(sam.page, 'lobby-desktop');
    await button(noor.page, 'OXO').click();
    await noor.page.waitForTimeout(400);
    await shot(noor.page, 'choose-phone');
    await button(noor.page, 'Samen met Sam').click();
    await button(sam.page, 'Speel mee').waitFor();
    await sam.page.waitForTimeout(500);
    await shot(sam.page, 'invite-desktop');
    // Playing alone has to wait until the invite is answered.
    await button(sam.page, 'Uno').click();
    await button(sam.page, 'Tegen de computer').click();
    await sam.page.getByText('Noor daagde jou net uit').waitFor();
    await button(sam.page, 'Speel mee').click();
    await noor.page.waitForTimeout(700);
    await shot(noor.page, 'versus-phone');
    for (const [p, i] of [[noor, 1], [sam, 5], [noor, 2], [sam, 9]] as const) await cell(p, i);
    await noor.page.getByText('Jij bent aan zet').waitFor();
    await noor.page.waitForTimeout(1000);
    await shot(noor.page, 'oxo-phone');
    await fits(noor.page);
    await button(noor.page, 'Vak 1, jij').waitFor();
    await button(noor.page, 'Vak 5, Sam').waitFor();

    await sam.context.setOffline(true);
    await sam.page.evaluate(() => (window as any).line.close());
    await noor.page.getByText('Sam is even weg').waitFor();
    await sam.page.getByText('Verbinding kwijt').waitFor();
    await shot(noor.page, 'away-phone');
    await sam.context.setOffline(false);
    await noor.page.getByText('Sam is even weg').waitFor({ state: 'detached', timeout: 15_000 });

    await cell(noor, 3);
    await noor.page.getByText('Gewonnen!').waitFor();
    await sam.page.getByText('Noor wint').waitFor();
    await noor.page.waitForTimeout(300);
    await shot(noor.page, 'win-phone');
    await fits(noor.page);
    await shot(sam.page, 'lose-desktop');
    await button(noor.page, 'Nog een keer').click();
    await sam.page.getByText('Noor wil nog een keer').waitFor();
    await button(sam.page, 'Nog een keer').click();
    await sam.page.getByText('Jij bent aan zet').waitFor();
    await button(sam.page, '← Lobby').click();
    await noor.page.getByText('Sam is gestopt met spelen').waitFor();
    await noor.page.getByText('Sam is gestopt met spelen').waitFor({ state: 'detached' });

    await together('4 op een rij', noor, sam);
    const drop = async (p: Player, col: number) => { await p.page.getByText('Kies een kolom').waitFor(); await button(p.page, new RegExp(`^Kolom ${col},`)).click(); };
    for (const [p, col] of [[noor, 1], [sam, 2], [noor, 1], [sam, 2], [noor, 3], [sam, 4]] as const) await drop(p, col);
    await noor.page.waitForTimeout(700);
    await shot(noor.page, 'vier-phone');
    await button(noor.page, 'Kolom 1, van onder naar boven: jij, jij').waitFor();
    await button(noor.page, 'Kolom 4, van onder naar boven: Sam').waitFor();
    await button(noor.page, 'Kolom 7, leeg').waitFor();
    await fits(noor.page);
    for (const [p, col] of [[noor, 1], [sam, 2], [noor, 1]] as const) await drop(p, col);
    await noor.page.getByText('Gewonnen!').waitFor();
    await sam.page.waitForTimeout(700);
    await shot(sam.page, 'vier-desktop');
    await button(sam.page, '← Lobby').click();
    await noor.page.getByText('Sam is gestopt met spelen').waitFor();
  }, 60_000);

  test('friends come in with a code and play one after the other', async ({ expect }) => {
    const pia = await signUp('Pia');
    await pia.page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ text }: ShareData) => void ((window as any).shared = text) }));
    await button(pia.page, 'Delen met gasten').click();
    await button(pia.page, 'Deel link en code').click();
    const shared: string = await pia.page.evaluate(() => (window as any).shared);
    expect(shared).toContain(url);
    const code = shared.match(/spelcode (\d{6})/)![1], spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
    await pia.page.getByText(spaced, { exact: true }).waitFor();

    const enter = async ({ name, page }: Player, code: string) => {
      await page.getByLabel('Spelcode van 6 cijfers').fill(code);
      await page.getByLabel('Je naam').fill(name);
      await button(page, 'Speel mee').click();
    };
    const [tim, jan] = await Promise.all([visitor('Tim', PHONE), visitor('Jan', DESKTOP)]);
    for (const { page } of [tim, jan]) await button(page, 'Ik heb een spelcode').click();
    expect(await tim.page.getByLabel('Spelcode van 6 cijfers').evaluate((el) => el === document.activeElement)).toBe(true);
    await enter(tim, code === '000000' ? '111111' : '000000');
    await tim.page.getByText('Die code klopt niet').waitFor();
    await tim.page.waitForTimeout(300);
    await shot(tim.page, 'guest-code-phone');
    // A device that refuses to share copies the text instead.
    await pia.page.evaluate(() => {
      Object.defineProperty(navigator, 'share', { value: () => Promise.reject(new DOMException('', 'NotAllowedError')) });
      Object.defineProperty(navigator.clipboard, 'writeText', { value: async (text: string) => void ((window as any).copied = text) });
    });
    await button(pia.page, 'Deel link en code').click();
    await pia.page.getByText('Gekopieerd.').waitFor();
    expect(await pia.page.evaluate(() => (window as any).copied)).toBe(shared);
    await enter(tim, spaced);
    await tim.page.getByRole('heading', { name: 'Pia kiest een spel' }).waitFor();
    await fits(tim.page);
    // Nothing of a guest stays on the device.
    expect(await tim.page.evaluate(() => localStorage.length)).toBe(0);
    await pia.page.getByRole('listitem').filter({ hasText: 'Tim' }).getByText('Online').waitFor();
    await pia.page.waitForTimeout(400);
    await shot(pia.page, 'share-phone');
    await pia.page.keyboard.press('Escape');
    await button(pia.page, `Gasten: 1 · code ${spaced}`).waitFor();
    await pia.page.waitForTimeout(400);
    await shot(pia.page, 'lobby-sharing-phone');

    // Someone who comes in does not close the choice of a game.
    await button(pia.page, 'OXO').click();
    await enter(jan, code);
    await button(pia.page, 'Samen met Jan (gast)').waitFor();
    await pia.page.waitForTimeout(400);
    await shot(pia.page, 'choose-guest-phone');
    await button(pia.page, 'Samen met Tim (gast)').click();
    await button(tim.page, 'Speel mee').waitFor();
    await tim.page.waitForTimeout(500);
    await shot(tim.page, 'guest-invite-phone');
    await fits(tim.page);
    await button(tim.page, 'Speel mee').click();
    await jan.page.getByText('Pia is aan het spelen').waitFor();
    await shot(jan.page, 'guest-wait-desktop');
    for (const [p, i] of [[pia, 1], [tim, 4], [pia, 2], [tim, 5], [pia, 9], [tim, 6]] as const) await cell(p, i);
    await tim.page.getByText('Gewonnen!').waitFor();
    await pia.page.getByText('Tim wint').waitFor();
    await button(tim.page, '← Terug').click();
    await tim.page.getByText('Pia kiest een spel').waitFor();

    // Nor does a message that disappears.
    await pia.page.getByText('Tim is gestopt met spelen').waitFor();
    await button(pia.page, '4 op een rij').click();
    await pia.page.waitForTimeout(4500);
    await button(pia.page, 'Samen met Tim (gast)').click();
    await button(tim.page, 'Speel mee').click();
    await tim.page.getByRole('heading', { name: '4 op een rij' }).waitFor();
    await button(pia.page, '← Lobby').click();
    // The other games are dealt by hand in the tests beside this one.
    await together('OXO', pia, jan);
    await button(jan.page, '← Terug').click();

    await button(jan.page, 'Stoppen').click();
    await jan.page.getByRole('heading', { name: 'Klaar om te spelen?' }).waitFor();
    expect(await jan.page.getByText('Je bezoek is voorbij').count()).toBe(0);
    await button(pia.page, /^Gasten: 1/).click();
    await button(pia.page, 'Stoppen met delen').click();
    await tim.page.getByText('Je bezoek is voorbij').waitFor();
    await tim.page.waitForTimeout(400);
    await shot(tim.page, 'guest-over-phone');
    await tim.page.reload();
    await tim.page.getByText('Je bezoek is voorbij').waitFor();
    await button(pia.page, 'Delen met gasten').waitFor();
    for (const { context } of [pia, tim, jan]) await context.close();
  }, 60_000);

  test('Uno to the end, and a passkey is enough the next time', async ({ expect }) => {
    const card = (colour: string, value: string) => DECK.find((c) => c.colour === colour && c.value === value)!;
    const mine = [card('rood', 'skip'), card('rood', '5'), card('rood', '7'), card('geel', '1')], top = card('rood', '3');
    const rest = DECK.filter((c) => ![...mine, top].includes(c));
    // A game alone is kept on the device, so this one continues with these cards.
    const solo = { ...startSolo({ game: 'uno', region: WORLD, type: 'klassiek' }), state: { hands: [mine, rest.slice(0, 5)], stock: rest.slice(5), pile: [top], colour: 'rood', turn: 0, drawn: null, event: null } };
    await eva.page.evaluate((saved) => localStorage.setItem('solo', saved), JSON.stringify(solo));
    await eva.page.reload();
    const hand = eva.page.getByRole('list', { name: 'Jouw kaarten' }).getByRole('button');
    await expect.poll(() => hand.count()).toBe(4);
    await eva.page.waitForTimeout(500);
    // After "skip" it is still Eva's turn and the next card slides under her finger.
    const box = (await button(eva.page, 'rood sla een beurt over').boundingBox())!;
    for (const wait of [200, 600]) {
      await eva.page.mouse.click(box.x + 50, box.y + 40);
      await eva.page.waitForTimeout(wait);
    }
    expect(await hand.count()).toBe(3);
    await button(eva.page, 'rood 5').press('Enter');
    await expect.poll(() => hand.count()).toBe(2);
    expect(await eva.page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
    await button(eva.page, '← Lobby').click();

    // Tom starts with three cards, so this does not take long.
    const deal = games.uno.start(0, false);
    vi.spyOn(games.uno, 'start').mockReturnValueOnce({ ...deal, hands: [deal.hands[0].slice(0, 3), deal.hands[1]], stock: [...deal.stock, ...deal.hands[0].slice(3)] });
    await together('Uno', tom, eva);
    await eva.page.waitForTimeout(1700);
    await shot(eva.page, 'uno-phone');
    await fits(eva.page);
    await shot(tom.page, 'uno-desktop');
    let wild = false;
    const tapped = { Eva: 0, Tom: 0 } as Record<string, number>;
    for (let turns = 0; turns < 400 && !(await result(eva).count()); turns++) {
      for (const p of [eva, tom]) {
        if (!(await p.page.getByText(/^(Speel (rood|geel|groen|blauw)|Die past)/).count())) continue;
        // Taps right after each other are ignored.
        await p.page.waitForTimeout(Math.max(0, tapped[p.name] + 450 - Date.now()));
        const card = button(p.page, /, speelbaar$/).first();
        if (await card.count()) {
          const label = await card.getAttribute('aria-label');
          await card.click({ position: { x: 14, y: 14 } });
          if (label!.startsWith('kies')) {
            const colour = p.page.getByRole('button', { name: 'groen', exact: true });
            await colour.waitFor();
            await p.page.waitForTimeout(450);
            if (!wild) await shot(p.page, 'uno-colour');
            wild = true;
            await colour.click();
          }
        } else if (await button(p.page, 'Pak').isEnabled()) await button(p.page, 'Pak').click(); // On a busy computer the turn passes a bit later.
        tapped[p.name] = Date.now();
        await p.page.waitForTimeout(60);
      }
    }
    await result(eva).waitFor();
    await eva.page.waitForTimeout(400);
    await shot(eva.page, 'uno-end-phone');

    await button(tom.page, '← Lobby').click();
    await button(tom.page, 'Uitloggen').click();
    await tom.page.getByRole('heading', { name: 'Klaar om te spelen?' }).waitFor();
    await tom.page.waitForTimeout(500);
    await shot(tom.page, 'login-desktop');
    await button(tom.page, 'Inloggen met passkey').click();
    await tom.page.getByText('Hoi Tom').first().waitFor();
    await tom.page.getByRole('heading', { name: 'Wat spelen we?' }).waitFor();
  }, 90_000);

  test('finding countries on the map', async ({ expect }) => {
    // Three questions show everything there is to see.
    const deal = games.landen.start(0, false, REGIONS.Europa);
    const questions = ['be', 'mt', 'lu'].map((answer) => ({ answer }));
    vi.spyOn(games.landen, 'start').mockReturnValueOnce({ ...deal, questions });
    await together('Landen raden', jef, mila, 'Europa');
    /** Taps where a player sees the country, if asked right beside another one. */
    const tap = async ({ page }: Player, code: string, beside?: string) => {
      const at = await page.evaluate(({ code, beside, box: [x0, y0, x1, y1] }) => {
        const dot = beside && document.querySelector(`circle[data-code=${beside}]`)!.getBoundingClientRect();
        const far = (p: { x: number; y: number }) => (dot ? Math.hypot(p.x - dot.x - dot.width / 2, p.y - dot.y - dot.height / 2) : 0);
        const seen: { x: number; y: number }[] = [];
        const toScreen = document.querySelector<SVGGElement>('svg[role=application] > g')!.getScreenCTM()!;
        for (let i = 10; i < 30; i++) for (let j = 10; j < 30; j++) {
          // Starts in the middle of the country and wraps around.
          const p = new DOMPoint(x0 + ((x1 - x0) * (i % 20)) / 20, y0 + ((y1 - y0) * (j % 20)) / 20).matrixTransform(toScreen);
          if ((document.elementFromPoint(p.x, p.y) as SVGElement | null)?.dataset.code === code) seen.push({ x: p.x, y: p.y });
        }
        return seen.sort((a, b) => far(a) - far(b))[0] ?? null;
      }, { code, beside, box: (world.countries as unknown as Record<string, { box: number[] }>)[code].box });
      expect(at, `${code} is on screen`).not.toBeNull();
      await page.mouse.click(at!.x, at!.y);
      await page.locator(`[data-code=${code}][data-chosen]`).first().waitFor();
    };
    const drawing = mila.page.locator('svg[role=application] > g');
    await mila.page.waitForTimeout(1700);
    await shot(mila.page, 'map-phone');
    await fits(mila.page);
    // Turning the phone keeps Europe in the middle, and a small phone shows everything too.
    const centre = () => drawing.evaluate((g: SVGGElement) => new DOMPoint(g.ownerSVGElement!.clientWidth / 2, g.ownerSVGElement!.clientHeight / 2).matrixTransform(g.getCTM()!.inverse()).x);
    const middle = await centre();
    for (const [width, height] of [[664, 390], [375, 553], [390, 664]]) {
      await mila.page.setViewportSize({ width, height });
      await mila.page.waitForTimeout(300);
      expect(Math.abs((await centre()) - middle)).toBeLessThan(5);
      if (width < height) await fits(mila.page);
    }
    for (const [i, { answer }] of questions.entries()) {
      for (const p of [mila, jef]) {
        await p.page.getByRole('heading', { name: countryName(answer) }).waitFor();
        await p.page.waitForTimeout(800);
        if (i === 0 && p === mila) {
          // Zooming, dragging and changing your mind before the answer counts.
          const before = await drawing.getAttribute('transform');
          await button(p.page, 'Inzoomen').click();
          await p.page.waitForTimeout(400);
          expect(await drawing.getAttribute('transform')).not.toBe(before);
          await tap(p, 'nl');
        }
        // Jef always points at France.
        await tap(p, p === mila ? answer : 'fr', p === mila && answer === 'be' ? 'lu' : undefined);
        if (i === 0) await p.page.waitForTimeout(300);
        if (i === 0) await shot(p.page, p === mila ? 'map-chosen-phone' : 'map-chosen-desktop');
        await button(p.page, 'Dit is het').click();
      }
      await mila.page.getByText('Juist!').waitFor();
      await mila.page.getByText('Jef koos Frankrijk').waitFor();
      await jef.page.getByText('Jij koos Frankrijk').waitFor();
      await jef.page.waitForTimeout(900);
      if (i < 2) await shot(mila.page, `map-answer${i}-phone`).then(() => shot(jef.page, `map-answer${i}-desktop`));
    }
    await mila.page.getByText('Gewonnen!').waitFor();
    await mila.page.getByText('Je had 3 van de 3 landen juist.').waitFor();
    await button(jef.page, '← Lobby').click();

    // Alone, the whole world, with only the keyboard.
    await button(jef.page, 'Landen raden').click();
    await jef.page.getByLabel('Welke landen?').selectOption('Hele wereld');
    await button(jef.page, 'Alleen spelen').click();
    const map = jef.page.getByRole('application');
    await map.focus();
    await jef.page.waitForTimeout(800);
    await map.press('Enter');
    await shot(jef.page, 'map-world-desktop');
    const name = await jef.page.getByRole('heading', { level: 2 }).textContent();
    expect(CODES.map(countryName)).toContain(name);
    await button(jef.page, 'Dit is het').press('Enter');
    await jef.page.getByText(/^(Juist!|Jij koos .+)$/).waitFor();
    expect(await map.evaluate((el) => el === document.activeElement)).toBe(true);

    // The file with the map does not arrive.
    await jef.page.route('**/Map-*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'throw 1' }));
    await jef.page.reload();
    await jef.page.getByText('De kaart kon niet laden.').waitFor();
    await jef.page.unroute('**/Map-*.js');
    await button(jef.page, 'Opnieuw proberen').click();
    await map.waitFor();
  }, 90_000);

  test('a round of flags', async () => {
    // Half a round; the full ten are played in the tests of the rules.
    const deal = games.vlaggen.start(0, false, REGIONS['Zuid-Amerika']);
    vi.spyOn(games.vlaggen, 'start').mockImplementationOnce((_first, _solo, codes) => {
      expect(codes).toEqual(REGIONS['Zuid-Amerika']);
      return { ...deal, questions: deal.questions.slice(0, 5) };
    });
    await together('Vlaggen raden', finn, lotte, 'Zuid-Amerika');
    const south = REGIONS['Zuid-Amerika'].map(countryName);
    await lotte.page.waitForTimeout(1700);
    await shot(lotte.page, 'flags-phone');
    await fits(lotte.page);
    for (let i = 1; i <= 5; i++) {
      for (const p of [lotte, finn]) {
        await p.page.getByRole('img', { name: `Vraag ${i} van 5` }).waitFor();
        await p.page.getByText('Welk land is dit?').waitFor();
        expect(await p.page.getByAltText('De vlag om te raden').evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth))).toBeGreaterThan(0);
        for (const name of await p.page.locator('button[aria-pressed]').allTextContents()) expect(south).toContain(name);
        const option = p.page.locator('button[aria-pressed]').nth(p === lotte ? 0 : 1);
        if (i === 2 && p === lotte) expect(await p.page.evaluate(() => document.activeElement?.hasAttribute('aria-pressed'))).toBe(true);
        if (i === 3 && p === lotte) {
          // Back after a lost connection: the clock starts again, and so does the bar.
          await p.page.waitForTimeout(2500);
          await p.page.evaluate(() => (window as any).line.close());
          await p.page.getByText('Verbinding kwijt').waitFor();
          await p.page.getByText('Verbinding kwijt').waitFor({ state: 'detached' });
          expect(await p.page.locator('[role=presentation] > div').evaluate((bar) => bar.clientWidth / bar.parentElement!.clientWidth)).toBeGreaterThan(0.92);
        }
        if (i === 1) await option.press('Enter');
        else await option.click();
      }
      await lotte.page.getByText(/^(Juist!|Dit is .+)$/).waitFor();
      if (i === 2) await shot(lotte.page, 'flags-answer-phone').then(() => shot(finn.page, 'flags-answer-desktop'));
    }
    await result(lotte).waitFor();
    await lotte.page.waitForTimeout(300);
    await shot(lotte.page, 'flags-end-phone');
  }, 90_000);
});

test('there were no errors in any browser', () => expect(problems).toEqual([]));
