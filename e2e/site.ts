import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll } from 'vitest';
import { buildApp } from '../src/server/app.ts';
import { openDb } from '../src/server/db.ts';
import type { Push } from '../src/server/push.ts';

/** Needs a build and an installed Chrome, like the other browser tests. Every test has its own server, which it can stop. */
const PEOPLE = { noor: 'Noor', sam: 'Sam' };
export const problems: string[] = [];
const servers: App[] = [];
type App = Awaited<ReturnType<typeof buildApp>>;
let browser: Browser;

// These belong to whichever file with tests uses this one. Minigolf is also drawn without a graphics card.
beforeAll(async () => void (browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })));
afterAll(async () => {
  await browser?.close();
  await Promise.all(servers.map((app) => app.close()));
});

export async function site({ push }: { push?: Push } = {}) {
  const emails = Object.keys(PEOPLE).map((id) => `${id}@example.com`), db = openDb(':memory:', emails);
  for (const [id, name] of Object.entries(PEOPLE)) {
    db.addPlayer({ id, email: `${id}@example.com`, name });
    db.addSession(createHash('sha256').update(id).digest('hex'), id, Date.now() + 1e7);
  }
  let app: App, port = 0;
  const online = async (change?: (app: App) => void) => {
    app = await buildApp({ db, emails, sendCode: null, push });
    servers.push(app);
    change?.(app);
    await app.listen({ port });
    ({ port } = app.server.address() as AddressInfo);
  };
  const offline = () => app.close();
  await online();
  const url = `http://localhost:${port}`;

  const listen = (page: Page) => {
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|Error creating WebGL context|WebSocket (connection|is closed)/.test(m.text()) && problems.push(m.text()));
  };
  /** Someone who was never here before and opens a link. */
  const stranger = async (link: string) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, locale: 'nl-BE' }), page = await context.newPage();
    listen(page);
    await page.goto(link);
    return { page, context };
  };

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
    listen(page);
    await page.goto(url);
    await page.getByRole('heading', { name: 'Wat spelen we?' }).waitFor();
    return { page, context };
  };
  return { online, offline, visit, stranger, url, db };
}
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
export const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/shots/${name}.png` });
