import type { Locator, Page } from 'playwright-core';
import { expect, onTestFinished, test, vi } from 'vitest';
import { aim } from '../src/shared/games/golf/aim.ts';
import { lie } from '../src/shared/games/golf/ball.ts';
import { FEELS, HOLES } from '../src/shared/games/golf/holes.ts';
import { minigolf, type GolfState } from '../src/shared/games/minigolf.ts';
import { startSolo } from '../src/shared/solo.ts';
import { FULL } from '../src/web/games/golf/drag.ts';
import { fits } from './fits.ts';
import { button, problems, shot, site } from './site.ts';

// `npm run e2e` runs this file and the one of Zeeslag after the others: drawing 3D without a graphics card slows them down.

/** They leave at the end, also when a test fails: a page that goes on drawing slows down the next one. */
async function players(...ids: ('noor' | 'sam')[]) {
  const { visit } = await site(), all = await Promise.all(ids.map((id) => visit(id)));
  onTestFinished(async () => void (await Promise.all(all.map(({ context }) => context.close()))));
  return all;
}
const field = (page: Page, state = '') => page.locator(`canvas${state}`);
/** Your ball lies still, so you may hit. */
const free = (page: Page) => field(page, '[data-can=true]').waitFor({ timeout: 45_000 });
const ball = (page: Page) => field(page).getAttribute('data-ball');
const again = (page: Page) => button(page, 'Nog een keer');

/** Pulls the ball from the middle of the field. The view from above does not turn, so the push is the other way. */
async function pull(page: Page, x: number, y: number, letGo = true) {
  const box = (await field(page).boundingBox())!, from = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(from[0] + x, from[1] + y, { steps: 3 });
  if (letGo) await page.mouse.up();
}
/** Hits like the computer, but without its mistakes. */
async function hit(page: Page) {
  const { hole, ball, t } = await field(page).evaluate((canvas) => ({ ...canvas.dataset }) as Record<string, string>);
  const [x, z] = ball.split(',').map(Number), push = aim(HOLES[hole], FEELS.klassiek, lie(HOLES[hole], x, z), Number(t));
  await pull(page, -push[0] * FULL, -push[1] * FULL);
}
/** How much of the middle of the field has the most common colour: 1 when nothing is drawn. */
async function flat(page: Page) {
  // The number of the countdown and the name of the hole leave first.
  await page.locator('canvas + div span').first().waitFor({ state: 'detached' });
  const { x, y, width, height } = (await field(page).boundingBox())!;
  const png = await page.screenshot({ clip: { x: x + width / 4, y: y + height / 4, width: width / 2, height: height / 2 } });
  return page.evaluate(async (base64) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))])), paint = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    paint.drawImage(image, 0, 0);
    const colours = new Map<number, number>(), all = new Uint32Array(paint.getImageData(0, 0, image.width, image.height).data.buffer);
    for (const colour of all) colours.set(colour, (colours.get(colour) ?? 0) + 1);
    return Math.max(...colours.values()) / all.length;
  }, png.toString('base64'));
}
/** A race against the computer on these holes, which goes on when the page opens. */
async function race(page: Page, holes: string[], change?: (state: GolfState) => Partial<GolfState>) {
  const solo = startSolo({ game: 'minigolf', region: null, type: 'klassiek' }), state: GolfState = { ...solo.state, holes, balls: solo.state.balls.map((b: object) => ({ ...b, at: lie(HOLES[holes[0]], ...HOLES[holes[0]].start) })) };
  await page.evaluate(([solo, settings]) => {
    localStorage.setItem('solo', solo);
    localStorage.setItem('settings:noor', settings);
  }, [JSON.stringify({ ...solo, state: { ...state, ...change?.(state) } }), JSON.stringify({ minigolf: { calm: true } })]);
  await page.reload();
}

test('against the computer to the end, and again', async () => {
  const [{ page }] = await players('noor');
  await button(page, 'Minigolf').click();
  await button(page, 'Instellingen').click();
  await page.getByRole('switch', { name: 'Rustige camera van bovenaf' }).check();
  await button(page, 'Klaar').click();
  await button(page, 'Tegen de computer').click();
  await page.getByText('Hole 1 van 3').waitFor();
  await free(page);
  await page.getByText('Sleep en laat los').waitFor();
  await fits(page, 'the race');
  let scored = false;
  for (;;) {
    await field(page, '[data-can=true]').or(again(page)).first().waitFor({ timeout: 60_000 });
    if (await again(page).count()) break;
    await hit(page);
    if (scored) continue;
    // Whoever is in first, the scores show between two holes.
    await field(page, '[data-can=true]').or(field(page, '[data-phase=score]')).first().waitFor();
    if (!(await field(page, '[data-phase=score]').count())) continue;
    scored = true;
    await page.getByText(/^(Je bent eerste!|De computer is eerste)$/).waitFor();
    await fits(page, 'the scores');
  }
  expect(scored).toBe(true);
  await page.getByText(/^(Gewonnen!|De computer wint)$/).waitFor();
  await fits(page, 'the end');
  await shot(page, 'minigolf-end');
  expect(await page.evaluate(() => localStorage.getItem('solo'))).toBeNull();
  await again(page).click();
  await page.getByText('Hole 1 van 3').waitFor();
  await free(page);
}, 240_000);

test('a tap is no shot, and pulling back to the start neither', async () => {
  const [{ page }] = await players('noor');
  await race(page, ['heuvel', 'molen', 'brug']);
  await free(page);
  // The rest of these tests looks at the race, not at what is drawn.
  expect(await flat(page)).toBeLessThan(0.5);
  const start = await ball(page);
  await field(page).click();
  await pull(page, 4, 6);
  await pull(page, 0, 90, false);
  await page.waitForTimeout(300);
  await shot(page, 'minigolf-aim');
  await pull(page, 0, 0);
  // Something else takes the mouse away in the middle of a pull.
  await pull(page, 0, 90, false);
  await field(page).evaluate((canvas) => canvas.releasePointerCapture(1));
  await page.mouse.move(195, 400);
  await page.mouse.up();
  await page.waitForTimeout(500);
  expect([await field(page).getAttribute('data-can'), await ball(page)]).toEqual(['true', start]);
}, 150_000);

test('the keyboard hits, and the ball stays there after a reload and while nobody looks', async () => {
  const [{ page }] = await players('noor');
  // Without the computer, which could end the hole first.
  await race(page, ['heuvel', 'molen', 'brug'], (s) => ({ balls: s.balls.map((b, i) => (i ? { ...b, gone: true } : b)) }));
  await free(page);
  // The focus is on the button of the settings now, which does not stop the arrows.
  await button(page, 'Instellingen').click();
  await button(page, 'Klaar').click();
  await button(page, 'Klaar').waitFor({ state: 'hidden' });
  expect(await button(page, 'Instellingen').evaluate((it) => it === document.activeElement)).toBe(true);
  await free(page);
  for (const key of ['ArrowRight', 'ArrowUp']) await page.keyboard.press(key);
  expect(await field(page).evaluate((canvas) => { const { outlineStyle, outlineOffset } = getComputedStyle(canvas); return [canvas === document.activeElement, outlineStyle, outlineOffset]; })).toEqual([true, 'solid', '-4px']);
  await shot(page, 'minigolf-keys');
  await page.keyboard.press(' ');
  await page.waitForFunction(() => { const [x, z] = document.querySelector('canvas')!.dataset.ball!.split(',').map(Number); return x > 0 && z < 0; });
  await free(page);

  // In the middle of the hole it counts down again, and the ball lies where it was. The countdown of 3 seconds starts
  // before there is anything to draw on, so a slow page never shows it. It stays in the number of phases: one for the countdown, one for playing.
  const saved = () => page.evaluate(() => localStorage.getItem('solo')!), run = async () => JSON.parse(await saved()).state.run;
  const there = await ball(page), runs = await run();
  await page.reload();
  await free(page);
  expect([await ball(page), await run()]).toEqual([there, runs + 2]);

  // Nobody sees it, so everything stands still, also the countdown that begins when somebody looks again.
  const hide = (hidden: boolean) => page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  await hide(false);
  await hide(true);
  await field(page, '[data-phase=count]').waitFor();
  const before = await saved();
  await page.waitForTimeout(5000);
  expect(await saved()).toBe(before);
  expect(before).toContain('"phase":"count"');
  await hide(false);
  await free(page);
  expect(await ball(page)).toBe(there);
}, 150_000);

test('one finger pulls, another one does nothing, and the page stays where it is', async () => {
  const [{ page, context }] = await players('noor'), cdp = await context.newCDPSession(page);
  await race(page, ['heuvel', 'molen', 'brug']);
  await free(page);
  const start = await ball(page), box = (await field(page).boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', ...points: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const one = { x, y, id: 1 }, two = { x: x - 80, y, id: 2 }, pulled = { x, y: y + 60, id: 1 };
  // The device takes the finger away, for example for a call.
  await touch('touchStart', one);
  await touch('touchMove', pulled);
  await touch('touchCancel');
  await page.waitForTimeout(500);
  expect([await field(page).getAttribute('data-can'), await ball(page)]).toEqual(['true', start]);
  await touch('touchStart', one);
  await touch('touchMove', pulled);
  await touch('touchStart', pulled, two);
  await touch('touchMove', pulled, { ...two, y: y - 90 });
  await touch('touchEnd', two);
  await page.waitForTimeout(500);
  expect(await field(page).getAttribute('data-can')).toBe('true');
  await touch('touchEnd', pulled);
  await field(page, '[data-can=false]').waitFor();
  await free(page);
  const [bx, bz] = (await ball(page))!.split(',').map(Number);
  expect(bx).toBeCloseTo(0, 1);
  expect(bz).toBeLessThan(-0.5);
  expect(await page.evaluate(() => [scrollX, scrollY, visualViewport!.scale])).toEqual([0, 0, 1]);
}, 150_000);

test('two players start together and see each other hit', async () => {
  const [noor, sam] = await players('noor', 'sam');
  await button(noor.page, 'Minigolf').click();
  await button(noor.page, 'Vraag 1 speler').click();
  await button(sam.page, 'Speel mee').click();
  await Promise.all([free(noor.page), free(sam.page)]);
  expect(await field(noor.page).getAttribute('data-hole')).toBe(await field(sam.page).getAttribute('data-hole'));
  await pull(noor.page, 0, 60);
  await noor.page.getByText('Je bal rolt').waitFor();
  await free(noor.page);
  expect(await ball(noor.page)).not.toBe(await ball(sam.page));
  await button(noor.page, '← Lobby').click();
  await sam.page.getByText('Noor is gestopt met spelen').waitFor();
}, 150_000);

test('in the water the ball comes back, and leaving and starting again works', async () => {
  const [{ page }] = await players('noor');
  await race(page, ['brug', 'heuvel', 'molen']);
  await free(page);
  const start = await ball(page);
  await pull(page, 60, 130);
  await page.getByText('In het water!').waitFor();
  await shot(page, 'minigolf-water');
  await free(page);
  expect(await ball(page)).toBe(start);
  for (let i = 0; i < 2; i++) {
    await button(page, '← Lobby').click();
    await button(page, 'Minigolf').click();
    await button(page, 'Tegen de computer').click();
    await field(page, '[data-phase=count]').waitFor();
  }
  await free(page);
}, 150_000);

test('without 3D it says so, also when the device takes it away later, and the race goes on', async () => {
  const [{ page }] = await players('noor');
  await race(page, ['heuvel', 'molen', 'brug']);
  await free(page);
  await field(page).evaluate((canvas: HTMLCanvasElement) => canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  await page.getByText('3D lukt niet op dit toestel.').waitFor();
  expect(await field(page).count()).toBe(0);
  await fits(page, 'without 3D');
  await shot(page, 'minigolf-no-3d');
  await button(page, 'Opnieuw proberen').click();
  await free(page);

  await page.addInitScript(() => void (HTMLCanvasElement.prototype.getContext = () => null));
  await page.reload();
  await page.getByText('3D lukt niet op dit toestel.').waitFor();
  await button(page, 'Opnieuw proberen').waitFor();
  await page.getByText('Hole 1 van 3').waitFor();
}, 150_000);

/** They look from above, as `pull` expects. Before the race opens. */
const calm = (page: Page) => page.evaluate(() => { for (const who of ['noor', 'sam', 'guest']) localStorage.setItem(`settings:${who}`, '{"minigolf":{"calm":true}}'); });
/** Hits as soon as that is possible, until this shows. */
async function play(page: Page, end: Locator) {
  for (;;) {
    await field(page, '[data-can=true]').or(end).first().waitFor({ timeout: 90_000 });
    if (await end.count()) return;
    // The race may end just now, because of someone else.
    await hit(page).catch(async (error) => { await end.waitFor({ timeout: 1000 }).catch(() => { throw error; }); });
  }
}

test('a host, someone with an account and a guest race from the question to the podium, and again', async () => {
  const { visit, stranger, url } = await site(), [host, account] = await Promise.all([visit('noor'), visit('sam')]), noor = host.page, sam = account.page;
  await button(noor, 'Delen met gasten').click();
  const guest = await stranger(`${url}/#${(await noor.getByText(/^\d{3} \d{3}$/).textContent())!.replace(' ', '')}`), tim = guest.page, all = [noor, sam, tim];
  onTestFinished(async () => void (await Promise.all([host, account, guest].map(({ context }) => context.close()))));
  await tim.getByLabel('Je naam').fill('Tim');
  await tim.keyboard.press('Enter');
  await noor.getByRole('listitem').filter({ hasText: 'Tim' }).waitFor();
  await noor.keyboard.press('Escape');
  await Promise.all(all.map(calm));
  await button(noor, 'Minigolf').click();
  await button(noor, 'Vraag 2 spelers').click();
  for (const page of [sam, tim]) await button(page, 'Speel mee').click();
  await Promise.all(all.map(free));
  await noor.getByText('Iedereen staat gelijk').waitFor();
  await fits(noor, 'the race of a group');

  // Sam loses the connection and Tim looks at something else. The race goes on, and the ball of Sam stays where it is.
  await pull(sam, 0, 30);
  await sam.getByText('Je bal rolt').waitFor();
  await free(sam);
  const there = await ball(sam);
  await account.context.setOffline(true);
  await tim.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await button(noor, 'Klassement').click();
  const everyone = noor.getByRole('dialog', { name: 'Alle spelers' });
  await everyone.getByText('even weg').waitFor();
  await everyone.getByRole('button', { name: 'Sluiten' }).first().click();
  await everyone.waitFor({ state: 'hidden' });
  await pull(noor, 0, 30);
  await noor.getByText('Je bal rolt').waitFor();
  await free(noor);
  await account.context.setOffline(false);
  await sam.getByText('Verbinding kwijt').waitFor({ state: 'detached' });
  await free(sam);
  expect(await ball(sam)).toBe(there);
  await tim.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await free(tim);
  await shot(noor, 'minigolf-group');

  const podium = (page: Page) => page.getByRole('heading', { name: /(Gewonnen!|wint!|winnen samen)$/ });
  await Promise.all([button(noor, /Klassement: .* punt/).waitFor({ timeout: 120_000 }), ...all.map((page) => play(page, podium(page)))]);
  await sam.getByText('Noor kan nog een keer starten').waitFor();
  await noor.waitForTimeout(400);
  await shot(noor, 'minigolf-podium');
  await fits(noor, 'the podium', 664);

  // The message that Sam is ready gets lost. It comes again once the connection is back, and until then this race waits for ever.
  const { move, timer } = minigolf;
  // Guests come before players with an account, so Sam has the last seat.
  let deaf = true, ready: boolean[] = [];
  vi.spyOn(minigolf, 'timer').mockImplementation((s, away) => (s.phase === 'load' ? null : timer!(s, away)));
  vi.spyOn(minigolf, 'move').mockImplementation((s, seat, what) => {
    const next = deaf && seat === 2 ? null : move(s, seat, what);
    if (next) ({ ready } = next);
    return next;
  });
  onTestFinished(() => void vi.restoreAllMocks());
  await button(noor, 'Nog een keer met 3').click();
  await Promise.all(all.map((page) => page.getByText('Hole 1 van 3').waitFor()));
  await vi.waitUntil(() => ready.join() === 'true,true,false', 20_000);
  await account.context.setOffline(true);
  await sam.getByText('Verbinding kwijt').waitFor();
  deaf = false;
  await account.context.setOffline(false);
  await Promise.all(all.map(free));
  await noor.getByText('Iedereen staat gelijk').waitFor();
}, 180_000);

test('with two it waits for who is away, and at the end both choose another race', async () => {
  const [noor, sam] = await players('noor', 'sam'), all = [noor.page, sam.page];
  await Promise.all(all.map(calm));
  await button(noor.page, 'Minigolf').click();
  await button(noor.page, 'Vraag 1 speler').click();
  await button(sam.page, 'Speel mee').click();
  await Promise.all(all.map(free));
  await sam.context.setOffline(true);
  await noor.page.getByText('Sam is even weg').waitFor();
  await field(noor.page, '[data-can=false]').waitFor();
  await noor.page.getByText('Hole 1 van 3').waitFor();
  await fits(noor.page, 'waiting', 664);
  await sam.context.setOffline(false);
  // It counts down again.
  await field(noor.page, '[data-phase=count]').waitFor();
  await Promise.all(all.map((page) => play(page, again(page))));
  await fits(noor.page, 'the end of two');
  await again(noor.page).click();
  await noor.page.getByText('Wachten op Sam').waitFor();
  await sam.page.getByText('Noor wil nog een keer').waitFor();
  await again(sam.page).click();
  await Promise.all(all.map((page) => page.getByText('Hole 1 van 3').waitFor()));
}, 180_000);

test('there were no errors in any browser', () => expect(problems).toEqual([]));
