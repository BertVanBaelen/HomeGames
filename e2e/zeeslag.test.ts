import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import { button, problems, shot, site } from './site.ts';

const fits = async (page: Page, what: string) => expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${what} fits`).toBeLessThanOrEqual(0);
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
const shoot = async (page: Page, cell: string) => {
  await page.getByText(/^(Jouw schot|Nog \d schoten)/).waitFor();
  await button(page, new RegExp(`^${cell},`)).click();
};

describe.concurrent('at the same time', () => {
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
    const twice = async (cell: string) => { await shoot(page, cell); await page.getByText('Tik nog eens').waitFor(); await button(page, new RegExp(`^${cell},`)).click(); };
    for (const cell of ['A3', 'B1']) await twice(cell);
    await button(page, /^B1, (mis|raak|gezonken)$/).waitFor();
    // Closed in by three misses, unless one of them was a hit.
    if ((await button(page, /^(B2|A3|B1), mis$/).count()) === 3) {
      await twice('A2');
      if (await button(page, 'A2, mis').count()) await button(page, 'A1, hier past geen schip meer').waitFor();
    }
    await page.getByText(/^Jouw schot/).waitFor();
    await shot(page, 'zeeslag-tips');
    await page.reload();
    await button(page, /^B2, (mis|raak|gezonken)$/).waitFor();
  }, 60_000);

  test('together to the end, without ever hearing where the other one hides', async ({ expect }) => {
    const { visit } = await site();
    const [{ page: noor }, { page: sam }] = await Promise.all([visit('noor'), visit('sam')]);
    const heard: string[] = [];
    noor.on('websocket', (line) => line.on('framereceived', ({ payload }) => heard.push(String(payload))));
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
        const { view } = JSON.parse(heard.filter((text) => text.includes('"room":{')).at(-1)!).room;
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
    await fits(sam, 'the end');
    // Before the end, not one message had more ships than those that sank.
    for (const text of heard) {
      const room = JSON.parse(text).room;
      if (room && room.result === null) expect(room.view.theirs.ships.length + room.view.theirs.afloat.length).toBe(5);
    }
    // Another round starts with getting ready again.
    await button(noor, 'Nog een keer').click();
    await button(sam, 'Nog een keer').click();
    await Promise.all([noor, sam].map((page) => page.getByText('Sleep je schepen').waitFor()));
    expect((await labels(noor)).length).toBe(5);
  }, 60_000);
});

test('there were no errors in any browser', () => expect(problems).toEqual([]));
