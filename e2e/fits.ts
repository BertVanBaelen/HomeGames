import type { Page } from 'playwright-core';
import { expect, vi } from 'vitest';

/** What is left for the page on an iPhone: first in Safari with its bars, then in the installed app. */
const IPHONES = [[375, 553], [375, 629], [390, 664], [390, 797], [430, 873]];
/** Nobody has to scroll, on any phone from this height. */
export async function fits(page: Page, what = 'the page', from = 0) {
  const own = page.viewportSize()!, over = () => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (const [width, height] of [...(own.width < 500 ? IPHONES.filter(([, height]) => height >= from) : []), [own.width, own.height]]) {
    await page.setViewportSize({ width, height });
    await vi.waitUntil(async () => (await over()) <= 0, 1500).catch(() => {});
    expect(await over(), `${what} fits in ${width} x ${height}`).toBeLessThanOrEqual(0);
  }
}
