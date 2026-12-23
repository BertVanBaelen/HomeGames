import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app.ts';
import { openDb } from '../src/server/db.ts';

/** Needs a build (`npm run build`) and an installed Chrome. */
/** The phone is an iPhone with Safari's address bar in view. */
const PHONE = { width: 390, height: 664 }, DESKTOP = { width: 1280, height: 800 };
const NAMES = ['Noor', 'Sam', 'Lotte', 'Finn', 'Eva', 'Tom'];
const EMAILS = NAMES.map((n) => `${n.toLowerCase()}@example.com`);
const codes = new Map<string, string>();
const problems: string[] = [];

let app: Awaited<ReturnType<typeof buildApp>>, browser: Browser, url: string;
interface Player { name: string; page: Page; context: BrowserContext }
let noor: Player, sam: Player, lotte: Player, finn: Player, eva: Player, tom: Player;

const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/shots/${name}.png` });
/** Everything of a game can be reached without scrolling. */
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

async function visitor(name: string, viewport: { width: number; height: number }, reducedMotion?: 'reduce'): Promise<Player> {
  const context = await browser.newContext({ viewport, locale: 'nl-BE', reducedMotion });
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
  await page.getByLabel('Code van 6 cijfers').fill(codes.get(email) ?? (await expect.poll(() => codes.get(email)).toBeTruthy(), codes.get(email)!));
  await button(page, 'Verder').click();
  await page.getByLabel('Deze naam zien andere spelers').fill(name);
  await button(page, 'Maak mijn passkey').click();
  await page.getByRole('heading', { name: 'Wat spelen we?' }).waitFor();
  return player;
}

async function together(game: string, a: Player, b: Player) {
  await button(a.page, game).click();
  await button(a.page, `Samen met ${b.name}`).click();
  await button(b.page, 'Speel mee').click();
  for (const { page } of [a, b]) await page.getByRole('heading', { name: game }).waitFor();
}
const result = (p: Player) => p.page.getByText(/^(Gewonnen!|Gelijkspel|\w+ wint)$/);

beforeAll(async () => {
  app = await buildApp({ db: openDb(':memory:', EMAILS), emails: EMAILS, sendCode: async (to, code) => void codes.set(to, code) });
  await app.listen({ port: 0 });
  url = `http://localhost:${(app.server.address() as AddressInfo).port}`;
  browser = await chromium.launch({ channel: 'chrome' });
  // The last two asked their device for less motion.
  [noor, sam, lotte, finn, eva, tom] = await Promise.all([signUp('Noor'), signUp('Sam', DESKTOP), signUp('Lotte'), signUp('Finn', DESKTOP), signUp('Eva', PHONE, 'reduce'), signUp('Tom', DESKTOP, 'reduce')]);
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
    await button(sam.page, 'Speel mee').click();
    await noor.page.waitForTimeout(700);
    await shot(noor.page, 'versus-phone');
    const cell = (p: Player, i: number) => button(p.page, new RegExp(`^Vak ${i},`)).click();
    for (const [p, i] of [[noor, 1], [sam, 5], [noor, 2], [sam, 9]] as const) {
      await p.page.getByText('Jij bent aan zet').waitFor();
      await cell(p, i);
    }
    await noor.page.getByText('Jij bent aan zet').waitFor();
    await noor.page.waitForTimeout(1000);
    await shot(noor.page, 'oxo-phone');
    await fits(noor.page);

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
    await fits(noor.page);
    for (const [p, col] of [[noor, 1], [sam, 2], [noor, 1]] as const) await drop(p, col);
    await noor.page.getByText('Gewonnen!').waitFor();
    await sam.page.waitForTimeout(700);
    await shot(sam.page, 'vier-desktop');
    await button(sam.page, '← Lobby').click();
    await noor.page.getByText('Sam is gestopt met spelen').waitFor();
  }, 60_000);

  test('Uno to the end, and a passkey is enough the next time', async () => {
    await together('Uno', tom, eva);
    await eva.page.waitForTimeout(1700);
    await shot(eva.page, 'uno-phone');
    await fits(eva.page);
    await shot(tom.page, 'uno-desktop');
    let wild = false;
    for (let turns = 0; turns < 400 && !(await result(eva).count()); turns++) {
      for (const p of [eva, tom]) {
        if (!(await p.page.getByText(/^(Speel (rood|geel|groen|blauw)|Die past)/).count())) continue;
        const card = button(p.page, /, speelbaar$/).first();
        if (await card.count()) {
          const label = await card.getAttribute('aria-label');
          await card.click({ position: { x: 14, y: 14 } });
          if (label!.startsWith('kies')) {
            const colour = p.page.getByRole('button', { name: 'groen', exact: true });
            await colour.waitFor();
            if (!wild) await p.page.waitForTimeout(300).then(() => shot(p.page, 'uno-colour'));
            wild = true;
            await colour.click();
          }
        } else await button(p.page, 'Pak').click();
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

  test('a round of flags', async () => {
    await together('Vlaggen raden', finn, lotte);
    await lotte.page.waitForTimeout(1700);
    await shot(lotte.page, 'flags-phone');
    await fits(lotte.page);
    for (let i = 1; i <= 10; i++) {
      for (const p of [lotte, finn]) {
        await p.page.getByRole('img', { name: `Vlag ${i} van 10` }).waitFor();
        await p.page.getByText('Welk land is dit?').waitFor();
        expect(await p.page.getByAltText('De vlag om te raden').evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth))).toBeGreaterThan(0);
        await p.page.locator('button[aria-pressed]').nth(p === lotte ? 0 : 1).click();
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
