import type { Page } from 'playwright-core';
import { expect, test, vi } from 'vitest';
import { countryName } from '../src/shared/countries.ts';
import { games } from '../src/shared/games/index.ts';
import { DECK } from '../src/shared/games/uno.ts';
import type { FlagsState } from '../src/shared/games/vlaggen.ts';
import { button, problems, shot, site } from './site.ts';

const fits = async (page: Page, what: string) => expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${what} fits`).toBeLessThanOrEqual(0);
const card = (colour: string, value: string) => DECK.find((c) => c.colour === colour && c.value === value)!;

test('a host and three guests: scan, gather, Uno, a quiz, and people who leave', async () => {
  const { visit, stranger, url } = await site(), { page: noor } = await visit('noor');
  await noor.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ text }: ShareData) => void ((window as any).shared = text) }));
  await button(noor, 'Delen met gasten').click();
  const qr = (await noor.getByRole('img', { name: 'QR-code' }).boundingBox())!;
  expect(qr.width).toBeGreaterThan(200);
  expect(qr.height).toBeCloseTo(qr.width, 0);
  await button(noor, 'Deel link en code').click();
  const link = (await noor.evaluate(() => (window as any).shared as string)).match(/http\S+/)![0];
  expect(link).toMatch(new RegExp(`^${url}/#\\d{6}$`));

  // With the link only the name is left to fill in, and it is ready to type.
  const enter = async (name: string) => {
    const guest = await stranger(link);
    await guest.page.getByLabel('Je naam').waitFor();
    expect(await guest.page.getByLabel('Spelcode van 6 cijfers').count()).toBe(0);
    await guest.page.keyboard.type(name);
    await guest.page.keyboard.press('Enter');
    await guest.page.getByRole('heading', { name: 'Noor kiest een spel' }).waitFor();
    expect(guest.page.url()).toBe(`${url}/`);
    return guest;
  };
  // One after the other, because that is also the order of their turns.
  const { page: tim } = await enter('Tim'), { page: jan } = await enter('Jan');
  // A link from yesterday: the code can still be corrected.
  const eva = await stranger(`${url}/#000000`);
  await eva.page.getByLabel('Je naam').fill('Eva');
  await button(eva.page, 'Speel mee').click();
  await eva.page.getByText('Die code klopt niet').waitFor();
  await eva.page.getByLabel('Spelcode van 6 cijfers').fill(link.slice(-6));
  await button(eva.page, 'Speel mee').click();
  await eva.page.getByRole('heading', { name: 'Noor kiest een spel' }).waitFor();
  await noor.getByRole('listitem').filter({ hasText: 'Eva' }).waitFor();
  await noor.keyboard.press('Escape');

  // Noor and Tim have one card left, so this does not take long.
  const start = games.uno.start;
  vi.spyOn(games.uno, 'start').mockImplementationOnce((...how) => {
    const hands = [[card('rood', '5')], [card('rood', '7')], [card('geel', '1'), card('geel', '2')]], top = card('rood', '3');
    return { ...start(...how), hands, pile: [top], colour: 'rood', stock: DECK.filter((c) => c !== top && !hands.flat().includes(c)) };
  });
  await button(noor, 'Uno').click();
  await button(noor, 'Vraag 3 spelers').waitFor();
  await noor.waitForTimeout(400);
  await shot(noor, 'group-choose');
  await button(noor, 'Vraag 3 spelers').click();
  await tim.getByText('Noor vraagt jou en 2 anderen voor Uno').waitFor();
  await button(tim, 'Speel mee').click();
  for (const page of [noor, tim]) await page.getByRole('status').getByText('2').first().waitFor();
  expect(await jan.getByText('Tim').count()).toBe(0);
  await noor.waitForTimeout(400);
  await shot(noor, 'group-gather');
  await fits(noor, 'gathering');
  await button(jan, 'Speel mee').click();
  await noor.getByText('Nog 1 denkt na').waitFor();
  await button(eva.page, 'Nu niet').click();

  // Everyone answered, so it starts by itself. Everyone sees whose turn it is.
  await noor.getByText('Jouw beurt').waitFor();
  await tim.getByText('Daarna ben jij').waitFor();
  await jan.getByText('Nog 2 beurten, dan jij').waitFor();
  await jan.getByText('Noor is aan de beurt').waitFor();
  expect(await tim.getByText('Jouw beurt').count()).toBe(0);
  await eva.page.getByText('Noor is aan het spelen').waitFor();
  await noor.waitForTimeout(700);
  for (const page of [noor, tim]) await fits(page, 'Uno');
  await shot(noor, 'group-uno-turn');
  await button(tim, 'Klassement').click();
  await tim.getByRole('dialog', { name: 'Alle spelers' }).getByText('3 spelers').waitFor();
  await button(tim, 'Volgorde').click();
  expect(await tim.getByRole('dialog', { name: 'Alle spelers' }).getByRole('listitem').allInnerTexts()).toEqual([expect.stringContaining('Noor'), expect.stringContaining('Jij'), expect.stringContaining('Jan')]);
  await button(tim, 'Sluiten').first().click();

  // The one who plays the last card is out, and nobody can miss it.
  await button(noor, 'rood 5, speelbaar').click({ position: { x: 14, y: 14 } });
  await noor.getByRole('alert').getByText('Jij bent uit!').waitFor();
  await Promise.all([tim, jan].map((page) => page.getByRole('alert').getByText('Noor is uit!').waitFor()));
  await jan.waitForTimeout(300);
  await shot(jan, 'group-uno-out');
  await noor.getByText('Jij bent uit, de rest speelt verder').waitFor();
  await tim.getByText('Jouw beurt').waitFor();
  await tim.getByRole('alert').waitFor({ state: 'detached' });
  // The game ends while Noor is asked whether to stop it. That question may not come back in the next one.
  await button(noor, '← Lobby').click();
  await noor.getByText('Stoppen voor iedereen?').waitFor();
  await button(tim, 'rood 7, speelbaar').click({ position: { x: 14, y: 14 } });
  await noor.getByRole('heading', { name: 'Gewonnen!' }).waitFor();
  for (const page of [tim, jan]) await page.getByRole('heading', { name: 'Noor wint!' }).waitFor();
  await tim.getByText('Noor kan nog een keer starten').waitFor();
  expect(await button(tim, /^Nog een keer/).count()).toBe(0);
  await jan.waitForTimeout(2600);
  await shot(jan, 'group-uno-end');
  await button(noor, 'Nog een keer met 3').click();
  for (const page of [noor, jan]) await page.getByRole('list', { name: 'Jouw kaarten' }).locator('button').nth(6).waitFor();
  expect(await noor.getByRole('dialog', { name: 'Stoppen' }).count()).toBe(0);
  // Whoever started it ends it for everyone, so that takes a second tap.
  await button(noor, '← Lobby').click();
  await noor.getByText('Stoppen voor iedereen?').waitFor();
  await button(noor, 'Verder spelen').click();
  await button(noor, '← Lobby').click();
  await button(noor, 'Stop het spel').click();
  await Promise.all([tim, jan].map((page) => page.getByText('Noor is gestopt met spelen').waitFor()));

  let dealt!: FlagsState;
  const deal = games.vlaggen.start;
  vi.spyOn(games.vlaggen, 'start').mockImplementationOnce((...how) => {
    dealt = deal(...how) as FlagsState;
    // The longest names there are, because with those the screen fits the least.
    dealt.questions[0].options = ['vc', 'cf', 'ae', 'do'];
    return dealt;
  });
  await button(noor, 'Vlaggen raden').click();
  await button(noor, 'Vraag 3 spelers').click();
  for (const page of [tim, jan, eva.page]) await button(page, 'Speel mee').click();
  await noor.getByText('Iedereen staat gelijk').waitFor();
  const { options, answer } = dealt.questions[0], choose = (page: Page, i: number) => button(page, countryName(options[i])).first().click();
  await choose(noor, answer);
  await choose(tim, answer);
  await choose(jan, (answer + 1) % 4);
  await noor.getByText('Wachten op Eva').waitFor();
  await noor.waitForTimeout(400);
  await shot(noor, 'group-quiz-wait');
  await fits(noor, 'the question');
  // Nobody waits for someone who is gone.
  await eva.context.close();
  await noor.getByText('Juist!').waitFor();
  await noor.getByText('Je blijft op plaats 1').waitFor();
  await jan.getByText('Je gaat van plaats 1 naar plaats 3').waitFor();
  await button(jan, `✓ ${countryName(options[answer])}`).getByText('2 spelers').waitFor();
  await shot(jan, 'group-quiz-answer');
  await fits(jan, 'the answer');
  await button(tim, '← Terug').click();
  await noor.getByText('Tim is gestopt met spelen').waitFor();
  await noor.getByRole('img', { name: 'Vraag 2 van 10' }).waitFor();
  await tim.getByRole('heading', { name: 'Noor is aan het spelen' }).waitFor();
}, 90_000);

test('someone who is logged in comes along with the code, and after three the host chooses whether Uno goes on', async () => {
  const { visit, stranger, url } = await site(), { page: noor } = await visit('noor'), { page: sam } = await visit('sam');
  await button(noor, 'Delen met gasten').click();
  const code = (await noor.getByText(/^\d{3} \d{3}$/).textContent())!.replace(' ', '');

  // The code from the camera, in a page that was open already. The game Sam plays alone waits meanwhile.
  await button(sam, 'OXO').click();
  await button(sam, 'Tegen de computer').click();
  await sam.getByText('Jij bent aan zet').waitFor();
  await sam.goto(`${url}/#${code}`);
  await sam.getByRole('heading', { name: 'Noor kiest een spel' }).waitFor();
  expect(sam.url()).toBe(`${url}/`);
  await noor.getByRole('dialog', { name: 'Je gasten' }).getByRole('listitem').filter({ hasText: 'Sam' }).waitFor();
  await sam.waitForTimeout(300);
  await shot(sam, 'code-wait');
  await noor.getByRole('listitem').filter({ hasText: 'Sam' }).getByText('online').waitFor();
  await button(sam, 'Stoppen').click();
  await sam.getByText('Jij bent aan zet').waitFor();
  await button(sam, '← Lobby').click();
  // Or typed, and a mistake can be corrected.
  await button(sam, 'Ik heb een spelcode').click();
  await sam.getByLabel('Spelcode van 6 cijfers').fill(code === '000000' ? '111111' : '000000');
  await button(sam, 'Speel mee').click();
  await sam.getByText('Die code klopt niet').waitFor();
  await sam.waitForTimeout(300);
  await shot(sam, 'code-type');
  await sam.getByLabel('Spelcode van 6 cijfers').fill(code);
  await button(sam, 'Speel mee').click();
  await sam.getByRole('heading', { name: 'Noor kiest een spel' }).waitFor();
  await sam.reload();
  await sam.getByRole('heading', { name: 'Noor kiest een spel' }).waitFor();

  const enter = async (name: string) => {
    const { page } = await stranger(`${url}/#${code}`);
    await page.getByLabel('Je naam').fill(name);
    await page.keyboard.press('Enter');
    return page;
  };
  const tim = await enter('Tim');
  await noor.getByRole('listitem').filter({ hasText: 'Tim' }).waitFor();
  const jan = await enter('Jan');
  await noor.getByRole('listitem').filter({ hasText: 'Jan' }).waitFor();
  await noor.keyboard.press('Escape');

  const start = games.uno.start;
  vi.spyOn(games.uno, 'start').mockImplementationOnce((...how) => {
    // Noor, Tim, Jan, Sam and Eva, who comes in last.
    const hands = [['rood', '5'], ['rood', '7'], ['rood', '8']].map(([colour, value]) => [card(colour, value)]), top = card('rood', '3');
    hands.push([card('rood', '9'), card('geel', '1')], [card('geel', '2'), card('geel', '3')]);
    return { ...start(...how), hands, pile: [top], colour: 'rood', stock: DECK.filter((c) => c !== top && !hands.flat().includes(c)) };
  });
  await button(noor, 'Uno').click();
  await button(noor, 'Vraag 3 spelers').click();
  await button(tim, 'Speel mee').click();
  await button(jan, 'Speel mee').click();
  // Who comes in now is asked nothing more.
  const eva = await enter('Eva');
  await eva.getByText('4').first().waitFor();
  await button(sam, 'Speel mee').click();

  for (const [page, name] of [[noor, 'rood 5'], [tim, 'rood 7'], [jan, 'rood 8']] as const) {
    await page.getByText('Jouw beurt').waitFor();
    await button(page, `${name}, speelbaar`).click({ position: { x: 14, y: 14 } });
  }
  await sam.getByRole('alert').getByText('Jan is uit!').waitFor();
  await sam.getByRole('alert').waitFor({ state: 'detached' });
  for (const page of [noor, sam]) await page.getByRole('heading', { name: 'Drie spelers zijn uit!' }).waitFor();
  await sam.getByText('Noor kiest of de rest verder speelt').waitFor();
  expect(await button(sam, 'Verder spelen').count()).toBe(0);
  await noor.getByRole('alert').waitFor({ state: 'detached' });
  await shot(noor, 'group-uno-pause');
  await shot(sam, 'group-uno-pause-wait');
  await fits(noor, 'the choice');
  await button(noor, 'Verder spelen').click();
  await sam.getByText('Jouw beurt').waitFor();
  await noor.getByText('Jij bent uit, de rest speelt verder').waitFor();
  await button(sam, '← Terug').click();
  await sam.getByRole('heading', { name: 'Noor is aan het spelen' }).waitFor();
  // With one left it is over, and the places are known.
  await eva.getByRole('heading', { name: 'Noor wint!' }).waitFor();
}, 90_000);

test('without a connection you can still change your yes into a no', async () => {
  const { visit, stranger, url } = await site(), { page: noor } = await visit('noor'), sam = await visit('sam');
  await button(noor, 'Delen met gasten').click();
  const { page: tim } = await stranger(`${url}/#${(await noor.getByText(/^\d{3} \d{3}$/).textContent())!.replace(' ', '')}`);
  await tim.getByLabel('Je naam').fill('Tim');
  await tim.keyboard.press('Enter');
  await noor.getByRole('listitem').filter({ hasText: 'Tim' }).waitFor();
  await noor.keyboard.press('Escape');
  await button(noor, 'Vlaggen raden').click();
  await button(noor, 'Vraag 2 spelers').click();
  await button(sam.page, 'Speel mee').click();
  await button(sam.page, '← Toch niet').waitFor();
  await sam.context.setOffline(true);
  await sam.page.getByText('Verbinding kwijt').waitFor();
  await shot(sam.page, 'group-lost');
  await button(sam.page, '← Toch niet').click();
  await sam.page.getByRole('heading', { name: 'Wat spelen we?' }).waitFor();
  expect(await noor.getByRole('listitem').filter({ hasText: 'Sam' }).innerText()).toContain('doet mee');
  await sam.context.setOffline(false);
  await noor.getByRole('listitem').filter({ hasText: 'Sam' }).getByText('nu niet').waitFor();
  await sam.page.getByRole('heading', { name: 'Wat spelen we?' }).waitFor();
}, 60_000);

test('there were no errors in any browser', () => expect(problems).toEqual([]));
