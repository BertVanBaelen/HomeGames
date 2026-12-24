import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { AddressInfo, Socket } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app.ts';
import { openDb } from '../src/server/db.ts';
import { WORLD } from '../src/shared/regions.ts';
import { startSolo } from '../src/shared/solo.ts';

/** Needs a build and an installed Chrome, like the other browser tests. Every test has its own server, which it can stop. */
const PEOPLE = { noor: 'Noor', sam: 'Sam' };
const problems: string[] = [], servers: App[] = [];
type App = Awaited<ReturnType<typeof buildApp>>;
let browser: Browser;

async function site() {
  const emails = Object.keys(PEOPLE).map((id) => `${id}@example.com`), db = openDb(':memory:', emails);
  for (const [id, name] of Object.entries(PEOPLE)) {
    db.addPlayer({ id, email: `${id}@example.com`, name });
    db.addSession(createHash('sha256').update(id).digest('hex'), id, Date.now() + 1e7);
  }
  let app: App, port = 0;
  const online = async (change?: (app: App) => void) => {
    app = await buildApp({ db, emails, sendCode: null });
    servers.push(app);
    change?.(app);
    await app.listen({ port });
    ({ port } = app.server.address() as AddressInfo);
  };
  const offline = () => app.close();
  await online();
  const url = `http://localhost:${port}`;

  /** Someone who is already logged in. `app` is how the site looks after it was installed. */
  const visit = async (id: keyof typeof PEOPLE, { userAgent, app = false }: { userAgent?: string; app?: boolean } = {}) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, locale: 'nl-BE', userAgent });
    await context.addCookies([{ name: '__Host-hg_session', value: id, url: url.replace('http', 'https'), secure: true, httpOnly: true }]);
    await context.addInitScript((app) => {
      // The browser's own error page has no storage.
      if (location.protocol === 'http:') sessionStorage.loads = Number(sessionStorage.loads ?? 0) + 1;
      const real = matchMedia;
      // On a computer the open page moves into the window of the app, without loading again.
      const standalone = Object.assign(new EventTarget(), { matches: app });
      window.matchMedia = (query) => (query.includes('standalone') ? (standalone as MediaQueryList) : real(query));
      (window as any).installed = () => { standalone.matches = true; standalone.dispatchEvent(new Event('change')); };
    }, app);
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|WebSocket (connection|is closed)/.test(m.text()) && problems.push(m.text()));
    await page.goto(url);
    await page.getByRole('heading', { name: 'Wat spelen we?' }).waitFor();
    return { page, context };
  };
  return { online, offline, visit, url };
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/shots/${name}.png` });
const loads = (page: Page) => page.evaluate(() => Number(sessionStorage.loads));
/** Serves the website as if a newer version came out. */
const newer = (app: App) => void app.addHook('onRequest', async (req, reply) => req.url === '/sw.js' ? reply.type('text/javascript').send(`${readFileSync('dist/sw.js', 'utf8')}// newer`) : undefined);

beforeAll(async () => void (browser = await chromium.launch({ channel: 'chrome' })));
afterAll(async () => {
  await browser?.close();
  await Promise.all(servers.map((app) => app.close()));
});

describe.concurrent('at the same time', () => {
  test('every game works without internet, continues later, and the others come back', async ({ expect }) => {
    const { online, offline, visit, url } = await site();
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
    await again.goto(url);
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
  });

  test('without a connection you can leave a game for two right away and play alone', async ({ expect }) => {
    const { visit } = await site();
    const noor = await visit('noor'), sam = await visit('sam');
    await button(noor.page, 'OXO').click();
    await button(noor.page, 'Samen met Sam').click();
    await button(sam.page, 'Speel mee').click();
    await noor.page.getByText('Jij bent aan zet').waitFor();
    await noor.context.setOffline(true);
    await noor.page.getByText('Verbinding kwijt').waitFor({ timeout: 5000 });
    await button(noor.page, '← Lobby').click();
    await button(noor.page, '4 op een rij').click();
    await button(noor.page, 'Tegen de computer').click();
    await noor.page.getByText('Kies een kolom').waitFor();
    expect(await noor.page.getByText('Verbinding kwijt').count()).toBe(0);
    await sam.page.getByText('Noor is even weg').waitFor({ timeout: 20_000 });

    // Back within the minute that the game waits: it ends for Sam, and Noor goes on alone.
    await noor.context.setOffline(false);
    await sam.page.getByText('Noor is gestopt met spelen').waitFor({ timeout: 20_000 });
    await noor.page.getByText('Kies een kolom').waitFor();
    await noor.context.close();
    await sam.context.close();
  });

  test('a server that does not answer counts as no connection, until it answers again', async () => {
    const { online, offline, visit } = await site();
    const { page, context } = await visit('noor', { app: true });
    await page.getByText('Klaar om offline te spelen').waitFor();
    await offline();
    let silent = true;
    const held: Socket[] = [];
    await online((next) => next.addHook('onRequest', async (req) => {
      if (!silent || !req.url.startsWith('/api/')) return;
      held.push(req.raw.socket);
      await new Promise(() => {});
    }));
    await page.reload();
    await page.getByText('Geen verbinding.').waitFor({ timeout: 10_000 });
    // The connection that is under way now never gets an answer, also not when the line is good again.
    await page.waitForTimeout(1000);
    silent = false;
    await button(page, 'Delen met gasten').waitFor({ timeout: 20_000 });
    for (const socket of held) socket.destroy();
    await context.close();
  });

  test('a new version arrives by itself in a page that stays open, once, and a game alone goes on', async ({ expect }) => {
    const { online, offline, visit } = await site();
    const { page, context } = await visit('noor', { app: true });
    await page.getByText('Klaar om offline te spelen').waitFor();
    await button(page, 'OXO').click();
    await button(page, 'Tegen de computer').click();
    await button(page, /^Vak 5,/).click();
    await page.getByText('Jij bent aan zet').waitFor();
    const before = await loads(page);
    await offline();
    await online(newer);
    await expect.poll(() => loads(page).catch(() => 0), { timeout: 30_000 }).toBe(before + 1);
    await button(page, 'Vak 5, jij').waitFor();
    await page.waitForTimeout(3000);
    expect(await loads(page)).toBe(before + 1);
    await context.close();
  });

  test('the button installs right away, or explains how on an iPhone and in other browsers', async ({ expect }) => {
    const { visit } = await site();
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
    await button(page, 'Begrepen').click();
    await page.evaluate(() => (window as any).installed());
    await page.getByText('Klaar om offline te spelen').waitFor();
    expect(await button(page, 'Download de app').count()).toBe(0);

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
  });

  test('logging out forgets who played here', async ({ expect }) => {
    const { offline, visit } = await site();
    const { page, context } = await visit('sam', { app: true });
    await page.getByText('Klaar om offline te spelen').waitFor();
    await page.evaluate((solo) => localStorage.setItem('solo', solo), JSON.stringify(startSolo('oxo', WORLD)));
    await button(page, 'Uitloggen').click();
    await page.getByRole('heading', { name: 'Klaar om te spelen?' }).waitFor();
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
    await offline();
    await page.reload();
    await page.getByText('HomeGames is even niet bereikbaar.').waitFor();
    await context.close();
  });

  test('logging out also forgets when the connection drops right after it', async ({ expect }) => {
    const { visit } = await site();
    const { page, context } = await visit('noor', { app: true });
    await page.getByText('Klaar om offline te spelen').waitFor();
    await context.route('**/api/session', (route) => route.abort());
    await button(page, 'Uitloggen').click();
    await page.getByText('HomeGames is even niet bereikbaar.').waitFor();
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
    await context.unroute('**/api/session');
    await button(page, 'Probeer opnieuw').click();
    await page.getByRole('heading', { name: 'Klaar om te spelen?' }).waitFor();
    await context.close();
  });

  test('a saved game that no longer works makes place for the lobby', async ({ expect }) => {
    const { visit } = await site();
    const { page, context } = await visit('noor');
    for (const broken of [{ ...startSolo('oxo', WORLD), wins: undefined }, { ...startSolo('landen', WORLD), region: 'Atlantis' }]) {
      await page.evaluate((solo) => localStorage.setItem('solo', solo), JSON.stringify(broken));
      await page.reload();
      await page.getByRole('heading', { name: 'Wat spelen we?' }).waitFor();
      expect(await page.evaluate(() => localStorage.getItem('solo'))).toBeNull();
    }
    await context.close();
  });

  test('a download that breaks off is picked up again', async ({ expect }) => {
    const { online, offline, visit } = await site();
    let fail = true;
    await offline();
    await online((next) => next.addHook('onRequest', async (req, reply) => fail && req.url.includes('icon-maskable') ? reply.code(503).send() : undefined));
    const { page, context } = await visit('noor', { app: true });
    await page.getByText('De spelletjes worden nog gedownload').waitFor();
    await page.waitForTimeout(3000);
    expect(await page.getByText('Klaar om offline te spelen').count()).toBe(0);
    fail = false;
    // The next connection tries again.
    await context.setOffline(true);
    await context.setOffline(false);
    await page.getByText('Klaar om offline te spelen').waitFor({ timeout: 20_000 });
    await context.close();
  });

  test('an update waits until someone has logged in', async ({ expect }) => {
    const { online, offline, visit } = await site();
    const { page, context } = await visit('noor', { app: true });
    await page.getByText('Klaar om offline te spelen').waitFor();
    await button(page, 'Uitloggen').click();
    await button(page, 'Ik heb een spelcode').click();
    await page.getByLabel('Spelcode').fill('123');
    const before = await loads(page);
    await offline();
    await online(newer);
    await page.evaluate(async () => {
      const changed = new Promise((done) => navigator.serviceWorker.addEventListener('controllerchange', done));
      await (await navigator.serviceWorker.getRegistration())!.update();
      await changed;
    });
    await page.waitForTimeout(1000);
    expect([await loads(page), await page.getByLabel('Spelcode').inputValue()]).toEqual([before, '123']);
    await context.close();
  });

  test('the browser always asks for the newest version', async ({ expect }) => {
    const { url } = await site();
    for (const file of ['sw.js', 'index.html', 'manifest.webmanifest']) expect((await fetch(`${url}/${file}`)).headers.get('cache-control')).toBe('no-cache');
  });
});

test('there were no errors in any browser', () => expect(problems).toEqual([]));
