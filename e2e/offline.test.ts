import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { buildApp } from '../src/server/app.ts';
import { openDb } from '../src/server/db.ts';
import type { GameId } from '../src/shared/protocol.ts';
import { startSolo } from '../src/shared/solo.ts';

/** Needs a build and an installed Chrome, like the other browser tests. Without internet means here: the server is gone. */
const EMAILS = ['noor@example.com', 'sam@example.com'];
const db = openDb(':memory:', EMAILS);
const problems: string[] = [];
let app: Awaited<ReturnType<typeof buildApp>> | null, browser: Browser, port = 0;

async function online(change?: (app: Awaited<ReturnType<typeof buildApp>>) => void) {
  app = await buildApp({ db, emails: EMAILS, sendCode: null });
  change?.(app);
  await app.listen({ port });
  ({ port } = app.server.address() as AddressInfo);
}
async function offline() {
  await app!.close();
  app = null;
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/shots/${name}.png` });

/** Someone who is already logged in. `app` is how the site looks after it was installed. */
async function visit(id: string, { userAgent, app = false }: { userAgent?: string; app?: boolean } = {}): Promise<{ page: Page; context: BrowserContext }> {
  const context = await browser.newContext({ viewport: { width: 390, height: 664 }, locale: 'nl-BE', userAgent });
  await context.addCookies([{ name: '__Host-hg_session', value: id, url: `https://localhost:${port}`, secure: true, httpOnly: true }]);
  await context.addInitScript((app) => {
    // The browser's own error page has no storage.
    if (location.protocol === 'http:') sessionStorage.loads = Number(sessionStorage.loads ?? 0) + 1;
    const real = matchMedia;
    if (app) window.matchMedia = (query) => (query.includes('standalone') ? ({ matches: true } as MediaQueryList) : real(query));
  }, app);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|WebSocket connection/.test(m.text()) && problems.push(m.text()));
  await page.goto(`http://localhost:${port}`);
  await page.getByRole('heading', { name: 'Wat spelen we?' }).waitFor();
  return { page, context };
}
const loads = (page: Page) => page.evaluate(() => Number(sessionStorage.loads));

beforeAll(async () => {
  for (const [id, name] of [['noor', 'Noor'], ['sam', 'Sam']]) {
    db.addPlayer({ id, email: `${id}@example.com`, name });
    db.addSession(createHash('sha256').update(id).digest('hex'), id, Date.now() + 1e7);
  }
  await online();
  browser = await chromium.launch({ channel: 'chrome' });
}, 60_000);
afterAll(async () => {
  await browser?.close();
  await app?.close();
});

test('every game works without internet, continues later, and the others come back', async () => {
  const { page, context } = await visit('noor', { app: true });
  await page.getByText('Klaar om offline te spelen').waitFor();
  expect(await button(page, 'Download de app').count()).toBe(0);
  await shot(page, 'app-phone');

  await offline();
  await page.reload();
  await page.getByText('Hoi Noor').waitFor();
  await page.getByText('Geen verbinding.').waitFor();
  expect(await button(page, 'Uitloggen').count()).toBe(0);
  await page.waitForTimeout(500);
  await shot(page, 'offline-phone');

  await button(page, 'Uno').click();
  await page.getByText('Samen spelen kan weer').waitFor();
  await page.waitForTimeout(400);
  await shot(page, 'offline-choose-phone');
  await button(page, 'Tegen de computer').click();
  await page.getByRole('list', { name: 'Jouw kaarten' }).waitFor();
  await button(page, '← Lobby').click();

  await button(page, '4 op een rij').click();
  await button(page, 'Tegen de computer').click();
  await button(page, /^Kolom 1,/).click();
  await page.getByText('Kies een kolom').waitFor();
  await button(page, '← Lobby').click();

  await button(page, 'Vlaggen raden').click();
  await page.getByLabel('Welke landen?').selectOption('Europa');
  await button(page, 'Alleen spelen').click();
  const flag = page.getByAltText('De vlag om te raden');
  await expect.poll(() => flag.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await page.waitForTimeout(700);
  await shot(page, 'offline-flags-phone');
  await button(page, '← Lobby').click();

  await button(page, 'Landen raden').click();
  await button(page, 'Alleen spelen').click();
  await page.getByRole('application').waitFor();
  await button(page, '← Lobby').click();

  await button(page, 'OXO').click();
  await button(page, 'Tegen de computer').click();
  await button(page, /^Vak 5,/).click();
  await page.getByText('Jij bent aan zet').waitFor();
  const board = () => page.getByRole('button', { name: /^Vak/ }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
  const before = await board();
  expect(before.filter((label) => !label!.endsWith('leeg'))).toHaveLength(2);

  // Closing the app and opening it again.
  await page.close();
  const again = await context.newPage();
  await again.goto(`http://localhost:${port}`);
  await button(again, 'Vak 5, jij').waitFor();
  expect(await again.getByRole('button', { name: /^Vak/ }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).toEqual(before);

  await online();
  const sam = await visit('sam');
  await button(sam.page, 'OXO').click();
  await sam.page.getByRole('button', { name: 'Noor' }).getByText('Speelt').waitFor({ timeout: 20_000 });
  expect(await button(again, 'Vak 5, jij').count()).toBe(1);
  await button(again, '← Lobby').click();
  await sam.page.getByRole('button', { name: 'Samen met Noor' }).getByText('Online').waitFor();
  await again.getByRole('button', { name: 'Delen met gasten' }).waitFor();
  await sam.context.close();
  await context.close();
}, 90_000);

test('without a connection you can leave a game for two and play alone', async () => {
  const noor = await visit('noor'), sam = await visit('sam');
  await button(noor.page, 'OXO').click();
  await button(noor.page, 'Samen met Sam').click();
  await button(sam.page, 'Speel mee').click();
  await noor.page.getByText('Jij bent aan zet').waitFor();
  await offline();
  await noor.page.getByText('Verbinding kwijt').waitFor();
  await button(noor.page, '← Lobby').click();
  await button(noor.page, '4 op een rij').click();
  await button(noor.page, 'Tegen de computer').click();
  await noor.page.getByText('Kies een kolom').waitFor();
  expect(await noor.page.getByText('Verbinding kwijt').count()).toBe(0);
  await online();
  await noor.context.close();
  await sam.context.close();
}, 60_000);

test('a new version arrives by itself in a page that stays open, once, and a game alone goes on', async () => {
  const { page, context } = await visit('noor', { app: true });
  await page.getByText('Klaar om offline te spelen').waitFor();
  await button(page, 'OXO').click();
  await button(page, 'Tegen de computer').click();
  await button(page, /^Vak 5,/).click();
  await page.getByText('Jij bent aan zet').waitFor();
  const before = await loads(page);
  await offline();
  await online((next) => next.addHook('onRequest', async (req, reply) => req.url === '/sw.js' ? reply.type('text/javascript').send(`${readFileSync('dist/sw.js', 'utf8')}// next`) : undefined));
  await expect.poll(() => loads(page).catch(() => 0), { timeout: 30_000 }).toBe(before + 1);
  await button(page, 'Vak 5, jij').waitFor();
  await page.waitForTimeout(3000);
  expect(await loads(page)).toBe(before + 1);
  await context.close();
}, 60_000);

test('the button installs right away, or explains how on an iPhone and in other browsers', async () => {
  const { page, context } = await visit('noor');
  await page.evaluate(() => dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => void ((window as any).asked = true) })));
  await button(page, 'Download de app').click();
  expect(await page.evaluate(() => (window as any).asked)).toBe(true);
  expect(await page.getByRole('dialog').count()).toBe(0);
  // Chrome asks only once, so then the menu is the way.
  await button(page, 'Download de app').click();
  await page.getByRole('dialog').getByText('menu van je browser').waitFor();
  await page.waitForTimeout(400);
  await shot(page, 'install-other-phone');

  // What Chrome itself needs before it lets someone install the site.
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')).toEqual([]);
  await context.close();

  const phone = await visit('sam', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1' });
  await phone.page.waitForTimeout(500);
  await shot(phone.page, 'lobby-iphone');
  await button(phone.page, 'Download de app').click();
  await phone.page.getByText('Zet op beginscherm').waitFor();
  await phone.page.waitForTimeout(400);
  await shot(phone.page, 'install-iphone');
  await phone.context.close();
}, 60_000);

test('logging out forgets who played here', async () => {
  const { page, context } = await visit('sam', { app: true });
  await page.getByText('Klaar om offline te spelen').waitFor();
  await page.evaluate((solo) => localStorage.setItem('solo', solo), JSON.stringify(startSolo('oxo' satisfies GameId, 'Hele wereld')));
  await button(page, 'Uitloggen').click();
  await page.getByRole('heading', { name: 'Klaar om te spelen?' }).waitFor();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  await offline();
  await page.reload();
  await page.getByText('HomeGames is even niet bereikbaar.').waitFor();
  await context.close();
}, 60_000);

test('there were no errors in any browser', () => expect(problems).toEqual([]));
