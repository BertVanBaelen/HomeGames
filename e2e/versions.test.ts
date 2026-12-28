import type { Page } from 'playwright-core';
import { describe, expect, test, vi } from 'vitest';
import { countryName } from '../src/shared/countries.ts';
import { CAPITALS } from '../src/shared/games/capitals.ts';
import { games } from '../src/shared/games/index.ts';
import { DECK } from '../src/shared/games/uno.ts';
import { GAMES, type GameId } from '../src/shared/protocol.ts';
import { WORLD } from '../src/shared/regions.ts';
import { startSolo } from '../src/shared/solo.ts';
import { fits } from './fits.ts';
import { button, problems, shot, site } from './site.ts';

/** Opens a game in the lobby and picks one of its versions. */
async function choose(page: Page, game: GameId, version: string) {
  await button(page, GAMES[game]).click();
  await button(page, 'Instellingen').click();
  await page.getByRole('radio', { name: version }).check();
  await button(page, 'Klaar').click();
  await button(page, `Versie: ${version}`).waitFor();
}
const loaded = (page: Page, alt: string | RegExp) => vi.waitUntil(() => page.getByAltText(alt).evaluateAll((all) => all.length > 0 && all.every((img) => (img as HTMLImageElement).naturalWidth > 0)), 8000);

describe.concurrent('at the same time', () => {
  test.each(Object.keys(GAMES) as GameId[])('every version of %s starts and fits on a phone', async (game) => {
    const { visit } = await site(), { page } = await visit('noor');
    await fits(page, 'the lobby');
    // The shots of Zeeslag take their time, and have a test of their own.
    if (game === 'zeeslag') await page.emulateMedia({ reducedMotion: 'reduce' });
    // What is only for you is in view right away, without scrolling.
    await button(page, GAMES[game]).click();
    await button(page, 'Instellingen').click();
    await vi.waitUntil(async () => {
      const box = (await page.getByRole('switch').first().boundingBox())!;
      return box.y + box.height < 600;
    }, 4000);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    for (const [id, { name, about }] of Object.entries(games[game].types).slice(1)) {
      await choose(page, game, name);
      await button(page, /^(Tegen de computer|Alleen spelen)/).click();
      await page.getByRole('heading', { name: GAMES[game], level: 1 }).waitFor();
      await page.getByText(name, { exact: true }).first().waitFor();
      if (game === 'oxo') for (const cell of [1, 2, 9]) {
        await page.getByText('Jij bent aan zet').waitFor();
        await button(page, /^Vak \d+, leeg/).nth(id === 'groot' ? cell * 2 : 0).click();
        if (await page.getByText(/wint$|Gewonnen/).count()) break;
      }
      if (game === 'vier') await button(page, /^Kolom 3,/).click();
      if (game === 'zeeslag') {
        await page.getByText('Sleep je schepen').waitFor();
        await page.waitForTimeout(700);
        await fits(page, `${game} ${name}, getting ready`);
        await button(page, 'Vaar uit').click();
        for (const cell of ['A1', 'D4', 'G7']) {
          await page.getByText(/^(Jouw schot|Nog \d schoten)/).waitFor();
          // On the real sea the buttons are only for the keyboard and screen readers.
          if (id === 'realistisch') await button(page, new RegExp(`^${cell},`)).press('Enter');
          else await button(page, new RegExp(`^${cell},`)).click();
          await button(page, new RegExp(`^${cell}, (mis|raak)`)).waitFor();
        }
      }
      if (game === 'vlaggen') await loaded(page, /^(De vlag om te raden|Vlag \d)$/);
      if (id === 'vlag') await loaded(page, 'De vlag om te zoeken');
      if (id === 'grijs') expect(await page.getByAltText('De vlag om te raden').evaluate((img) => getComputedStyle(img).filter)).toBe('grayscale(1)');
      if (id === 'snel' && game !== 'uno') await page.locator('[role=presentation] > div').waitFor();
      await page.waitForTimeout(1500);
      if (!(await page.getByText(/wint$|Gewonnen/).count())) await fits(page, `${game} ${name}`);
      await shot(page, `version-${game}-${id}`);
      await button(page, 'Instellingen').click();
      await page.getByRole('dialog').getByText(about).waitFor();
      await button(page, 'Klaar').click();
      await button(page, '← Lobby').click();
    }
    // The real sea of Zeeslag is slow on a computer without a graphics card, like the one that tests every push.
  }, 120_000);

  test('every player has settings of their own, which stay', async ({ expect }) => {
    const { visit } = await site(), { page } = await visit('noor');
    const card = (colour: string, value: string) => DECK.find((c) => c.colour === colour && c.value === value)!;
    const mine = [card('rood', '5'), card('blauw', '7'), card('rood', '2'), card('geel', '1')], top = card('rood', '3');
    const rest = DECK.filter((c) => ![...mine, top].includes(c));
    const solo = { ...startSolo({ game: 'uno', region: WORLD, type: 'klassiek' }), state: { hands: [mine, rest.slice(0, 5)], stock: rest.slice(5), pile: [top], colour: 'rood', turn: 0, drawn: null, event: null } };
    await page.evaluate((saved) => localStorage.setItem('solo', saved), JSON.stringify(solo));
    await page.reload();
    const hand = page.getByRole('list', { name: 'Jouw kaarten' }).getByRole('button'), labels = () => hand.evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
    await expect.poll(labels).toEqual(['rood 5, speelbaar', 'blauw 7', 'rood 2, speelbaar', 'geel 1']);
    await button(page, 'Instellingen').click();
    await page.getByRole('switch', { name: 'Speelbare kaarten springen omhoog' }).uncheck();
    await page.getByRole('switch', { name: 'Kaarten sorteren op kleur' }).check();
    await page.waitForTimeout(400);
    await shot(page, 'settings-playing');
    await page.keyboard.press('Escape');
    expect(await labels()).toEqual(['blauw 7', 'geel 1', 'rood 2', 'rood 5']);
    await page.waitForTimeout(500);
    await button(page, 'blauw 7').click({ position: { x: 14, y: 40 }, force: true });
    await page.getByText('Die kaart past niet').waitFor();
    await shot(page, 'settings-no-tips');
    // It makes room again for the colour you need.
    await page.getByText('Speel rood of een 3').waitFor({ timeout: 4000 });
    await page.reload();
    await expect.poll(labels).toEqual(['blauw 7', 'geel 1', 'rood 2', 'rood 5']);
    await button(page, 'rood 5').click({ position: { x: 14, y: 40 } });
    await expect.poll(() => hand.count()).toBe(3);
    await button(page, '← Lobby').click();

    // Someone else on the same device starts without them.
    const all = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('settings')));
    expect(all).toEqual(['settings:noor']);

    // Tips in OXO, once the computer or Noor can win.
    await button(page, 'OXO').click();
    await button(page, 'Instellingen').click();
    await page.waitForTimeout(400);
    await shot(page, 'settings-lobby');
    await page.getByRole('switch', { name: 'Vakken die het spel kunnen beslissen lichten op' }).check();
    await button(page, 'Klaar').click();
    await page.evaluate((solo) => localStorage.setItem('solo', solo), JSON.stringify({ ...startSolo({ game: 'oxo', region: null, type: 'klassiek' }), state: { type: 'klassiek', board: [0, 0, null, 1, 1, null, null, null, null], turn: 0, order: [0, 3, 1, 4] } }));
    await page.reload();
    await button(page, 'Vak 3, leeg, kan het spel beslissen').waitFor();
    await page.waitForTimeout(500);
    await shot(page, 'settings-tips');
    expect(await button(page, 'kan het spel beslissen').count()).toBe(2);
    await button(page, 'Vak 3,').click();
    await page.getByText('Gewonnen!').waitFor();

    /** Goes on with a game alone in this state. */
    const resume = async (game: GameId, type: string, state: object) => {
      await page.evaluate((solo) => localStorage.setItem('solo', solo), JSON.stringify({ ...startSolo({ game, region: null, type }), state: { type, ...state } }));
      await page.reload();
    };
    await resume('oxo', 'verdwijnen', { board: [0, 1, null, 1, 0, 1, null, 0, null], turn: 0, order: [0, 1, 4, 3, 7, 5] });
    await button(page, 'Vak 1, jij, verdwijnt straks').waitFor();
    await page.waitForTimeout(500);
    await shot(page, 'version-fading');
    // After a card that gives the turn back, the next one slides under the finger: a double tap is no mistake.
    const twice = [card('rood', 'skip'), card('blauw', '7'), card('blauw', '1')];
    await resume('uno', 'klassiek', { hands: [twice, rest.slice(0, 5)], stock: rest.slice(5), pile: [top], colour: 'rood', turn: 0, drawn: null, event: null });
    await button(page, 'Instellingen').click();
    await page.getByRole('switch', { name: 'Kaarten sorteren op kleur' }).uncheck();
    await button(page, 'Klaar').click();
    await page.waitForTimeout(700);
    const at = (await button(page, 'rood sla een beurt over').boundingBox())!;
    await page.mouse.click(at.x + 45, at.y + 60);
    await page.waitForTimeout(200);
    await page.mouse.click(at.x + 45, at.y + 60);
    await page.waitForTimeout(100);
    expect([await hand.count(), await page.getByText('Die kaart past niet').count()]).toEqual([2, 0]);
    // Many cards still fit in three rows.
    const pile = DECK.filter((c) => c !== top), many = pile.slice(0, 26);
    await resume('uno', 'gek', { hands: [many, pile.slice(26, 40)], stock: pile.slice(40), pile: [top], colour: 'rood', turn: 0, drawn: null, event: null });
    await expect.poll(() => page.getByRole('group', { name: 'Kaarten in je hand' }).getByRole('list').count()).toBe(3);
    await page.waitForTimeout(700);
    await shot(page, 'version-many-cards');
    await fits(page, 'Uno with many cards');
    // On a taller phone the hand starts right below the turn, with larger cards that are all in view.
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 390, height: 797 });
    await resume('uno', 'klassiek', { hands: [pile.slice(0, 7), pile.slice(7, 14)], stock: pile.slice(14), pile: [top], colour: 'rood', turn: 0, drawn: null, event: null });
    await expect.poll(() => hand.count()).toBe(7);
    await page.waitForTimeout(700);
    const [above, height, under] = await page.getByRole('group', { name: 'Kaarten in je hand' }).evaluate((h) => {
      const all = [...h.querySelectorAll<HTMLElement>('li button')];
      return [h.getBoundingClientRect().top - h.previousElementSibling!.getBoundingClientRect().bottom, all[0].offsetHeight, innerHeight - Math.max(...all.map((c) => c.getBoundingClientRect().bottom))];
    });
    expect(above).toBeLessThan(40);
    expect(height).toBeGreaterThan(150);
    expect(under).toBeGreaterThan(0);
    await page.setViewportSize(size);
    // The right country is never behind the zoom buttons.
    await resume('landen', 'klassiek', { solo: true, questions: [{ answer: 'lc' }], at: 0, phase: 'reveal', picks: ['ly', null], log: [[false], [false]] });
    await page.getByText('Jij koos Libië').waitFor();
    await page.waitForTimeout(900);
    const ring = (await page.locator('[data-ring]').boundingBox())!, plus = (await button(page, 'Inzoomen').boundingBox())!;
    await shot(page, 'version-answer-free');
    expect(ring.x + ring.width / 2).toBeGreaterThan(plus.x + plus.width);
  }, 60_000);

  test('together: both play the version of who invites, each with their own settings', async ({ expect }) => {
    const { visit } = await site();
    const [{ page: noor }, { page: sam }] = await Promise.all([visit('noor'), visit('sam')]);
    const together = async (game: GameId, version: string) => {
      await choose(noor, game, version);
      await button(noor, 'Vraag 1 speler').click();
      await sam.getByText(`Noor daagt je uit voor ${GAMES[game]} (${version})`).waitFor();
      await sam.waitForTimeout(400);
      await shot(sam, `version-invite-${game}`);
      await button(sam, 'Speel mee').click();
      for (const page of [noor, sam]) await page.getByText(version, { exact: true }).first().waitFor();
      await noor.waitForTimeout(1700);
    };

    await together('vlaggen', 'Kies de vlag');
    await button(sam, 'Instellingen').click();
    await sam.getByRole('switch', { name: 'Twee keer tikken om te antwoorden' }).check();
    await sam.getByRole('switch', { name: 'Tip' }).check();
    await button(sam, 'Klaar').click();
    await sam.getByRole('main').getByText(/^Tip: /).waitFor();
    for (const page of [noor, sam]) await loaded(page, /^Vlag \d$/);
    // Also with a name that takes two lines.
    await sam.getByRole('main').getByRole('heading', { level: 2 }).evaluate((h) => void (h.textContent = 'Saint Vincent en de Grenadines'));
    await fits(sam, 'Kies de vlag');
    await button(sam, 'Vlag 1').click();
    await sam.getByText('Tik nog eens').waitFor();
    await sam.waitForTimeout(400);
    await shot(sam, 'version-twice');
    await button(sam, 'Vlag 2').click();
    await button(sam, 'Vlag 2').click();
    await sam.getByText('Wachten op Noor').waitFor();
    // A browser keeps showing the old picture in the same element until the new one arrives, so on a slow line the
    // flags of this question would stay under the next one.
    const flags = noor.getByRole('main').locator('img');
    await flags.evaluateAll((all) => all.forEach((img) => img.setAttribute('data-old', '')));
    await button(noor, 'Vlag 1').click();
    await noor.getByText(/^(Juist!|Niet juist)$/).waitFor();
    expect(await noor.getByAltText(/^Vlag \d$/).count()).toBe(0);
    await noor.waitForTimeout(500);
    await shot(noor, 'version-flags-answer');
    await noor.getByRole('img', { name: 'Vraag 2 van 10' }).waitFor();
    expect([await flags.count(), await noor.locator('img[data-old]').count()]).toEqual([4, 0]);
    await button(noor, '← Lobby').click();

    await together('landen', 'Vlaggenjacht');
    await loaded(sam, 'De vlag om te zoeken');
    const map = noor.getByRole('application');
    await map.press('Enter');
    await button(noor, 'Dit is het').click();
    // Sam answers with a single tap.
    await button(sam, 'Instellingen').click();
    await sam.getByRole('switch', { name: 'Eerst bevestigen' }).uncheck();
    await button(sam, 'Klaar').click();
    await sam.getByRole('application').press('Enter');
    for (const page of [noor, sam]) await page.getByText(/^(Juist!|Jij koos .+)$/).waitFor();
    await noor.waitForTimeout(900);
    await shot(noor, 'version-hunt-answer');
    await button(noor, '← Lobby').click();

    await together('landen', 'Hoofdsteden');
    const capital = (await noor.getByRole('heading', { level: 2 }).first().textContent())!;
    const [code] = Object.entries(CAPITALS).find(([, name]) => name === capital)!;
    await sam.getByRole('heading', { name: capital }).waitFor();
    for (const page of [sam, noor]) {
      await page.getByRole('application').press('Enter');
      if (page === noor) await button(page, 'Dit is het').click();
    }
    await noor.getByRole('heading', { name: `${capital} (${countryName(code)})` }).waitFor();
    await noor.waitForTimeout(900);
    await shot(noor, 'version-capital-answer');
  }, 60_000);
});

test('there were no errors in any browser', () => expect(problems).toEqual([]));
