import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import { apply } from '../src/shared/changes.ts';
import type { SeaView, Snapshot, ToClient } from '../src/shared/protocol.ts';
import { WORLD } from '../src/shared/regions.ts';
import { startSolo } from '../src/shared/solo.ts';
import { fits } from './fits.ts';
import { button, problems, shot, site } from './site.ts';

const ships = (page: Page) => button(page, /^Schip van/);
const labels = (page: Page) => ships(page).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')!));
/** The cells of a ship, from its label: "Schip van 3 vakken, A1 tot C1". */
function cells(label: string): string[] {
  const [, a, b] = /, (\w+) tot (\w+)$/.exec(label)!, n = Number(/\d/.exec(label)![0]);
  const at = (name: string) => [name.charCodeAt(0), Number(name.slice(1))], [x, y] = at(a), [x2, y2] = at(b);
  return Array.from({ length: n }, (_, i) => String.fromCharCode(x + Math.sign(x2 - x) * i) + (y + Math.sign(y2 - y) * i));
}
/** Drags the smallest ship by its first cell to the middle of another cell. */
async function dragTo(page: Page, col: number, row: number) {
  const sea = (await ships(page).first().locator('..').boundingBox())!, box = (await ships(page).last().boundingBox())!, size = sea.width / 10;
  await page.mouse.move(box.x + size / 2, box.y + size / 2);
  await page.mouse.down();
  await page.mouse.move(sea.x + (col + 0.2) * size, sea.y + (row + 0.3) * size, { steps: 5 });
  await page.mouse.move(sea.x + (col + 0.5) * size, sea.y + (row + 0.5) * size, { steps: 3 });
}
/** A ship slides to its place; until then it is not where it will be. */
const settled = (page: Page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)).then(() => {}));
const shoot = async (page: Page, cell: string) => {
  await page.getByText(/^(Jouw schot|Nog \d schoten)/).waitFor();
  await button(page, new RegExp(`^${cell},`)).click();
};

/** Goes on with a game against the computer, whose ships lie in the first five rows from D on. */
async function resume(page: Page, type: string, shots: [number[], number[]] = [[], []], now = {}) {
  const rows = (y: number) => [5, 4, 3, 3, 2].map((n, i) => Array.from({ length: n }, (_, x) => (y + i) * 10 + x + 3));
  const state = { type, ships: [rows(5), rows(0)], ready: [true, true], shots, turn: 0, left: 1, last: null, ...now };
  await page.evaluate((solo) => localStorage.setItem('solo', solo), JSON.stringify({ ...startSolo({ game: 'zeeslag', region: WORLD, type }), state }));
  await page.reload();
}

/** Writes down everything the page shows and when, because some words are gone again before a slow computer looks. */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const said: [string | null, number][] = ((window as any).said = []);
    new MutationObserver((all) => {
      for (const { type, target, addedNodes } of all) {
        if (type === 'attributes') said.push([(target as Element).getAttribute('aria-label'), performance.now()]);
        else for (const node of type === 'childList' ? addedNodes : [target]) said.push([node.textContent, performance.now()]);
      }
    }).observe(document, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['aria-label'] });
  });
  /** When it was said for the first time. */
  return async (text: RegExp) => (await page.waitForFunction((text) => (window as any).said.find(([said]: [string]) => new RegExp(text).test(said))?.[1], text.source, { timeout: 40_000, polling: 100 })).jsonValue() as Promise<number>;
}

describe.concurrent('at the same time', () => {
  test('a shot stays exciting: nothing tells what it did before it lands', async ({ expect }) => {
    const { visit } = await site(), { page } = await visit('noor'), loaded: string[] = [], said = await listen(page);
    page.on('request', (r) => loaded.push(r.url()));
    await resume(page, 'klassiek', [[43], []]);
    await button(page, /^E5,/).click();
    const away = await said(/^Daar gaat hij!$/);
    await shot(page, 'zeeslag-flying');
    const landed = await said(/^Gezonken!$/);
    expect(landed - away).toBeGreaterThan(900);
    expect(await said(/^E5, gezonken$/) - away).toBeGreaterThan(900);
    await shot(page, 'zeeslag-sunk');
    // Then the computer shoots at your sea, which comes on the large screen.
    const under = await said(/^Jouw zee$/);
    await shot(page, 'zeeslag-under-fire');
    expect(await said(/^(Oef, mis!|Je bent geraakt!)$/) - under).toBeGreaterThan(900);
    await shot(page, 'zeeslag-under-fire-landed');
    await fits(page, 'under fire');
    // A tap skips a shot. Both taps happen inside the page, so a slow computer does not let it land by itself.
    await page.getByText(/^Jouw schot/).waitFor();
    await button(page, 'A9, nog niet beschoten').click({ trial: true });
    expect(await button(page, /^A9,/).evaluate(async (cell: HTMLElement) => {
      const { left, top, width, height } = cell.parentElement!.getBoundingClientRect(), wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
      cell.click();
      await wait(50);
      (document.elementFromPoint(left + width / 2, top + height / 2) as HTMLElement).click();
      await wait(50);
      return cell.getAttribute('aria-label');
    })).toBe('A9, mis');
    expect(loaded.filter((url) => url.includes('Sea3d'))).toEqual([]);
  }, 60_000);

  test('the real sea: aim with a finger or the keyboard', async ({ expect }) => {
    const { visit } = await site(), { page } = await visit('noor'), said = await listen(page);
    await resume(page, 'realistisch', [[43, 0, 3, 4], [83, 84, 99, 53, 0]]);
    const sea = page.locator('canvas').first(), shots = () => button(page, /, (mis|raak|gezonken)$/).count();
    await sea.waitFor();
    await page.waitForTimeout(1500);
    await shot(page, 'zeeslag-real');
    const box = (await sea.boundingBox())!;
    // Just next to the middle: E5 or its neighbour, depending on the camera.
    await page.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.5);
    const away = await said(/^Daar gaat hij!$/);
    await shot(page, 'zeeslag-real-launch');
    expect(await said(/^(Raak!|Mis|Gezonken!)$/) - away).toBeGreaterThan(3000);
    await shot(page, 'zeeslag-real-landed');
    expect(await said(/^E[56], (mis|raak|gezonken)$/) - away).toBeGreaterThan(3000);
    expect(await shots()).toBe(5);
    const under = await said(/^Jouw zee$/);
    await shot(page, 'zeeslag-real-under-fire');
    expect(await said(/^(Oef, mis!|Je bent geraakt!|Je schip zinkt!)$/) - under).toBeGreaterThan(3000);
    await shot(page, 'zeeslag-real-under-fire-landed');
    await fits(page, 'the real sea');
    await page.getByText(/^Jouw schot/).waitFor();
    await button(page, /^D2,/).press('Enter');
    await said(/^D2, raak$/);
    await shot(page, 'zeeslag-real-hit');
  }, 120_000);

  test('a device without 3D plays Realistisch on the flat sea', async ({ expect }) => {
    const { visit } = await site(), { page } = await visit('noor');
    await page.addInitScript(() => void (HTMLCanvasElement.prototype.getContext = () => null));
    await resume(page, 'realistisch');
    await button(page, /^A1,/).click();
    await button(page, 'A1, mis').waitFor();
    expect(await page.locator('canvas').count()).toBe(0);
  }, 60_000);

  test('what the other one did fits next to your small sea, also with a long name', async () => {
    const { visit } = await site(), { page } = await visit('noor');
    // The computer thinks for a second. Now it never stops.
    await page.addInitScript(() => { const wait = setTimeout; Object.assign(window, { setTimeout: (what: () => void, ms: number, ...more: any[]) => (ms === 1000 ? 0 : wait(what, ms, ...more)) }); });
    await resume(page, 'door', [[], [93, 94]], { turn: 1, last: 1 });
    await page.getByText(/^De computer schiet.*Computer: gezonken!/).waitFor();
    await fits(page, 'what the computer did');
    // The names are cut off, so they do not lie over the sea.
    expect(await page.locator('[role=status] .truncate').evaluateAll((names) => names.map((name) => { name.textContent = 'Christophe-Alexander'; return name.scrollWidth > name.clientWidth; }))).toEqual([true, true]);
    await fits(page, 'what someone with a long name did');
  });

  test('getting ready: drag, turn, keyboard and shuffle', async ({ expect }) => {
    const { visit } = await site(), { page } = await visit('noor');
    await button(page, 'Zeeslag').click();
    await button(page, 'Tegen de computer').click();
    await ships(page).first().waitFor();
    await page.waitForTimeout(500);
    await shot(page, 'zeeslag-harbour');
    await fits(page, 'getting ready');
    const before = await labels(page), taken = before.slice(0, 4).flatMap(cells);
    // Somewhere with room for the small ship, lying or standing.
    const standing = cells(before[4])[0][0] === cells(before[4])[1][0];
    const spots = Array.from({ length: 81 }, (_, i) => [i % 9, Math.floor(i / 9)]).filter(([x, y]) => [[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => !taken.includes(String.fromCharCode(65 + x + dx) + (y + dy + 1))));
    const [x, y] = spots.find(([x, y]) => String.fromCharCode(65 + x) + (y + 1) !== cells(before[4])[0])!, name = (dx: number, dy: number) => String.fromCharCode(65 + x + dx) + (y + dy + 1);
    await dragTo(page, x, y);
    await shot(page, 'zeeslag-drag');
    await page.mouse.up();
    const there = (down: boolean, dx = 0) => `Schip van 2 vakken, ${name(dx, 0)} tot ${down ? name(dx, 1) : name(dx + 1, 0)}`;
    await expect.poll(async () => (await labels(page))[4]).toBe(there(standing));
    expect((await labels(page)).slice(0, 4)).toEqual(before.slice(0, 4));
    await page.waitForTimeout(300);
    // A tap turns it around its first cell. Dragging does not.
    await ships(page).last().click();
    await expect.poll(async () => (await labels(page))[4]).toBe(there(!standing));
    await ships(page).last().press('Enter');
    await expect.poll(async () => (await labels(page))[4]).toBe(there(standing));
    if (standing) {
      await ships(page).last().press('ArrowRight');
      await expect.poll(async () => (await labels(page))[4]).toBe(there(standing, 1));
    }
    // Let go outside the sea, and on top of the others: it always ends up somewhere free.
    for (const [col, row] of [[-3, 14], [4, 4], [0, 0]]) {
      await dragTo(page, col, row);
      await page.mouse.up();
      await page.waitForTimeout(300);
      const all = (await labels(page)).flatMap(cells);
      expect(new Set(all).size).toBe(17);
      for (const cell of all) expect(cell).toMatch(/^[A-J](10|[1-9])$/);
    }
    await button(page, 'Door elkaar').click();
    await page.waitForTimeout(300);
    const fleet = await labels(page);
    expect(fleet).not.toEqual(before);
    await button(page, 'Vaar uit').click();
    await page.getByRole('img', { name: 'Jouw zee: 0 van je 5 schepen gezonken' }).waitFor();

    // With the keyboard, the settings, and a game that is still there after loading again.
    await button(page, 'Instellingen').click();
    await page.getByRole('switch', { name: 'Twee keer tikken om te schieten' }).check();
    await page.getByRole('switch', { name: 'Vakken waar geen schip meer past, worden donker' }).check();
    await button(page, 'Klaar').click();
    await button(page, /^A1,/).focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.getByText('Tik nog eens').waitFor();
    await page.waitForTimeout(300);
    await shot(page, 'zeeslag-aim');
    await page.keyboard.press('Enter');
    await button(page, /^B2, (mis|raak)$/).waitFor();
    // A1 is closed in by two misses. In your own small sea there is no room for the numbers of Sonar.
    const rows = (y: number) => [5, 4, 3, 3, 2].map((n, i) => Array.from({ length: n }, (_, x) => (y + i) * 10 + x + 3));
    const state = { type: 'sonar', ships: [rows(0), rows(5)], ready: [true, true], shots: [[1, 10, 53], [99, 98]], turn: 0, left: 1, last: 1 };
    await page.evaluate((solo) => localStorage.setItem('solo', solo), JSON.stringify({ ...startSolo({ game: 'zeeslag', region: WORLD, type: 'sonar' }), state }));
    await page.reload();
    await button(page, 'A1, hier past geen schip meer').waitFor();
    await button(page, 'D6, raak').waitFor();
    await page.waitForTimeout(400);
    await shot(page, 'zeeslag-tips');
    expect(await page.getByRole('img', { name: 'Jouw zee' }).textContent()).toBe('');
    // Which cell it was is only said, not shown.
    expect(await page.getByRole('status').filter({ hasText: 'Jouw schot' }).textContent()).toContain('Computer: mis, I10');
  }, 60_000);

  test('fingers and keys: only the ship you hold moves, and it lands where you let go', async ({ expect }) => {
    const { visit } = await site(), { page, context } = await visit('noor'), cdp = await context.newCDPSession(page);
    await button(page, 'Zeeslag').click();
    await button(page, 'Tegen de computer').click();
    await ships(page).first().waitFor();
    await page.waitForTimeout(500);
    const turned = async () => { const [a, b] = cells((await labels(page))[4]); return a[0] === b[0]; };
    // The mouse only passes over it, and then the keyboard turns it.
    const over = (await ships(page).last().boundingBox())!;
    await page.mouse.move(0, 0);
    await page.mouse.move(over.x + 12, over.y + 12, { steps: 4 });
    const standing = await turned();
    await ships(page).last().press('Enter');
    await expect.poll(turned).toBe(!standing);
    await page.mouse.move(0, 0);
    await settled(page);

    const sea = (await ships(page).first().locator('..').boundingBox())!, size = sea.width / 10;
    const middle = async (i: number) => { const box = (await ships(page).nth(i).boundingBox())!; return { x: box.x + size / 2, y: box.y + size / 2 }; };
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    /** Where the small ship can go without touching the others: the first or the last free place. */
    const free = async (which: 0 | -1) => {
      const taken = (await labels(page)).slice(0, 4).flatMap(cells), down = await turned();
      const [col, row] = Array.from({ length: 81 }, (_, i) => [i % 9, Math.floor(i / 9)]).filter(([x, y]) => [[0, 0], down ? [0, 1] : [1, 0]].every(([dx, dy]) => !taken.includes(String.fromCharCode(65 + x + dx) + (y + dy + 1)))).at(which)!;
      return { name: String.fromCharCode(65 + col) + (row + 1), x: sea.x + (col + 0.5) * size, y: sea.y + (row + 0.5) * size };
    };
    // A second finger rests on another ship while the first one drags.
    const before = await labels(page), last = await free(-1), one = { ...(await middle(4)), id: 1 }, two = { ...(await middle(0)), id: 2 };
    const half = { x: (one.x + last.x) / 2, y: (one.y + last.y) / 2, id: 1 }, end = { x: last.x, y: last.y, id: 1 };
    await touch('touchStart', one);
    await touch('touchMove', half);
    await touch('touchStart', half, two);
    await touch('touchMove', end, { ...two, x: two.x + 3 });
    await touch('touchEnd', two);
    await touch('touchEnd');
    await expect.poll(async () => cells((await labels(page))[4])[0]).toBe(last.name);
    expect((await labels(page)).slice(0, 4)).toEqual(before.slice(0, 4));
    await settled(page);

    // The last bit of a quick drag comes together with letting go.
    const start = await middle(4), first = await free(0);
    const mouse = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number, y: number) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await mouse('mousePressed', start.x, start.y);
    await mouse('mouseMoved', start.x + 12, start.y + 12);
    await mouse('mouseReleased', first.x, first.y);
    await expect.poll(async () => cells((await labels(page))[4])[0]).toBe(first.name);
  }, 60_000);

  test('together to the end, without ever hearing where the other one hides', async ({ expect }) => {
    const { visit } = await site();
    const [{ page: noor }, { page: sam }] = await Promise.all([visit('noor'), visit('sam')]);
    // Otherwise seventeen shots each take too long.
    await Promise.all([noor, sam].map((page) => page.emulateMedia({ reducedMotion: 'reduce' })));
    /** Everything the page of Noor ever knew. */
    const heard: Snapshot[] = [];
    noor.on('websocket', (line) => line.on('framereceived', ({ payload }) => {
      const msg: ToClient = JSON.parse(String(payload));
      if (msg.t === 'state') heard.push(msg);
      if (msg.t === 'change') heard.push(apply(heard.at(-1), msg.change));
    }));
    await noor.reload();
    await button(noor, 'Zeeslag').click();
    await button(noor, 'Samen met Sam').click();
    await button(sam, 'Speel mee').click();
    await Promise.all([noor, sam].map((page) => ships(page).first().waitFor()));
    await noor.waitForTimeout(1700);
    const target = (await labels(sam)).map(cells), mine = (await labels(noor)).map(cells);
    await button(sam, 'Vaar uit').click();
    await sam.getByText('Wachten op Noor').waitFor();
    await noor.getByText('Sam is klaar').waitFor({ state: 'attached' });
    await shot(noor, 'zeeslag-other-ready');
    await fits(noor, 'the other one is ready');
    await button(noor, 'Vaar uit').click();

    // Sam hits only once.
    const water = 'ABCDEFGHIJ'.split('').flatMap((c) => Array.from({ length: 10 }, (_, i) => c + (i + 1))).filter((c) => !mine.flat().includes(c));
    const list = target.flat(), replies = [mine[0][0], ...water];
    for (const [i, cell] of list.entries()) {
      await shoot(noor, cell);
      if (i === list.length - 1) break;
      if (i === 9) {
        await noor.getByText('Sam schiet').waitFor();
        await noor.waitForTimeout(500);
        await shot(noor, 'zeeslag-battle');
        await shot(sam, 'zeeslag-battle-sam');
        await fits(noor, 'the battle');
        await noor.getByRole('img', { name: 'Nog te vinden: schepen van 3, 3, 2 vakken' }).waitFor();
        // Nothing about the ships that still float. Shots are numbers too, so look only at the ships.
        const view = heard.at(-1)!.room!.view as SeaView;
        expect(view.theirs.ships.map((s: number[]) => s.length)).toEqual([5, 4]);
        expect(view.mine.ships).toHaveLength(5);
      }
      await shoot(sam, replies[i]);
    }
    await noor.getByText('Gewonnen!').waitFor();
    await sam.getByText('Noor wint').waitFor();
    await sam.waitForTimeout(700);
    await shot(noor, 'zeeslag-won');
    await shot(sam, 'zeeslag-lost');
    await fits(noor, 'the end');
    await fits(sam, 'the end', 629);
    // Before the end, not one message had more ships than those that sank.
    for (const { room } of heard) {
      if (!room || room.result) continue;
      const { theirs } = room.view as SeaView;
      expect(theirs.ships.length + theirs.afloat.length).toBe(5);
    }
    // Another round starts with getting ready again.
    await button(noor, 'Nog een keer').click();
    await button(sam, 'Nog een keer').click();
    await Promise.all([noor, sam].map((page) => page.getByText('Sleep je schepen').waitFor()));
    expect((await labels(noor)).length).toBe(5);
  }, 120_000);
});

test('there were no errors in any browser', () => expect(problems).toEqual([]));
