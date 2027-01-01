// Run against the local Vite app with npm run dev or point SWU_URL at a local build.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.SWU_URL || 'http://127.0.0.1:5173';
const output = 'test-results/scenery';
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 936 } });
const errors = [];
const videos = [];
page.on('pageerror', error => errors.push(error.message));
page.on('request', request => { if (request.url().endsWith('/eclipse.webm')) videos.push(request.url()); });
page.setDefaultTimeout(90_000);
const get = selector => page.locator(selector);
const button = name => page.getByRole('button', { name, exact: true });
const shot = name => page.screenshot({ path: output + '/' + name + '.png' });
const preference = key => page.evaluate(key => JSON.parse(localStorage.getItem('swu-command-preferences'))[key], key);
const desktop = { width: 1440, height: 936 };
const mobile = { width: 375, height: 667 };
const fit = async viewport => {
  await page.setViewportSize(viewport);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, 'Page should fit at ' + viewport.width);
};
const ready = () => get('.deck-tile').first().waitFor();
const isPlaying = () => page.waitForFunction(() => {
  const v = document.querySelector('.lobby-sky video');
  return v && v.currentTime > 0 && !v.paused;
});
const isPaused = () => page.waitForFunction(() => document.querySelector('.lobby-sky video')?.paused);
try {
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await ready();
  await isPlaying();
  assert.ok(videos.length);
  await button('Pause background').click();
  await isPaused();
  assert.equal(await preference('skyPaused'), true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  assert.equal(await get('.lobby-sky video').getAttribute('src'), null);
  await button('Play background').click();
  await isPlaying();
  await page.waitForTimeout(1000);
  await shot('lobby');
  await page.keyboard.press('f');
  await page.waitForFunction(() => !!document.fullscreenElement);
  await page.keyboard.press('f');
  await page.waitForFunction(() => !document.fullscreenElement);
  await button('Settings').click();
  await page.getByRole('radio', { name: 'Canyon frontier' }).check();
  assert.equal(await preference('world'), 'canyon');
  await shot('settings');
  await page.keyboard.press('Escape');
  await button('Decks').click();
  // Filling the search field while smooth navigation is underway can interrupt it.
  await page.waitForFunction(() => {
    const archive = document.querySelector('#deck-library');
    return archive && Math.abs(archive.getBoundingClientRect().top - parseFloat(getComputedStyle(archive).scrollMarginTop)) < 1;
  });
  await get('.mission-dock-matchup').waitFor();
  await isPaused();
  assert.equal(await get('.deck-tile').count(), 20);
  const search = get('.archive-controls input');
  await search.fill('amidala padme');
  assert.equal(await get('.deck-tile').count(), 1);
  await get('.deck-star').click();
  const saved = await preference('favorites');
  assert.equal(saved.length, 1);
  await button('Clear search').click();
  await button('Favorites').click();
  assert.equal(await get('.deck-tile').count(), 1);
  await button('All decks').click();
  await get('.mission-dock-matchup button').last().click();
  assert.equal(await get('.selection-indicator button').last().getAttribute('aria-pressed'), 'true');
  await get('.deck-tile-main').nth(2).click();
  await get('.mission-dock-matchup button').first().click();
  await shot('archive');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  assert.deepEqual(await preference('favorites'), saved);
  assert.equal(await preference('world'), 'canyon');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => !document.querySelector('.lobby-sky video'));
  const requests = videos.length;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  assert.equal(await get('.sky-toggle').count(), 0);
  assert.equal(videos.length, requests);
  await get('.language-select').selectOption('sr');
  await page.evaluate(() => scrollTo(0, 0));
  await fit({ width: 320, height: 568 });
  await fit(mobile);
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.hero-card')).every(card =>
    card.querySelector('.orbital-art') || card.querySelector('img')?.naturalWidth));
  await page.evaluate(() => Promise.all(Array.from(document.querySelectorAll('.hero-card img'), img => img.decode().catch(() => {}))));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await shot('lobby-sr');
  await button('Omiljeni špilovi').click();
  await get('.deck-star').click();
  assert.equal(await get('.deck-tile').count(), 0);
  await button('Očisti filtere').click();
  assert.equal(await get('.deck-tile').count(), 20);
  await get('.language-select').selectOption('en');
  await fit(desktop);
  // Hold a real match request briefly so that the loading indicator can be observed.
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/api/games', async route => { await gate; await route.continue(); }, { times: 1 });
  await get('.launch-button').click();
  try {
    await get('.preparing-match').waitFor();
    assert.equal(await get('.app').evaluate(node => node.inert), true);
    await page.waitForTimeout(750);
    await shot('preparing');
  } finally { release(); }
  await get('.game-shell').waitFor();
  const landscape = () => get('.arena-ground').evaluate(node => getComputedStyle(node, '::before').backgroundImage);
  assert.match(await landscape(), /ground\.webp/);
  await get('.battle-settings').click();
  await page.getByRole('radio', { name: 'Glacier outpost' }).check();
  await page.keyboard.press('Escape');
  assert.match(await landscape(), /glacier\.webp/);
  await page.waitForTimeout(1400);
  await shot('board');
  // The leader buttons live outside the mat and must stay above the hand.
  // Validate hit testing, not just the existence of each button in the DOM.
  for (const size of [{ width: 1280, height: 720 }, { width: 1024, height: 600 }]) {
    await fit(size);
    const geometry = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const table = box('.table-surface');
      const hand = document.querySelector('.hand-cards');
      const leaders = [...document.querySelectorAll('.leader-mini > [data-card-id]')];
      return {
        top: box('.opponent-row .leader-mini').bottom < table.top,
        bottom: box('.friendly-row .leader-mini').top > table.bottom,
        preview: box('.battle-focus').left > table.right,
        commands: box('.command-dock').left > table.right,
        clickable: leaders.length === 2 && leaders.every(button => {
          const rect = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        }),
        handFits: hand.querySelectorAll('.hand-card').length > 6 || hand.scrollWidth <= hand.clientWidth + 2,
      };
    });
    for (const [name, ok] of Object.entries(geometry)) assert.ok(ok, name + ' at ' + size.width);
  }
  await fit(desktop);
  await get('.friendly-row .leader-mini > [data-card-id]').hover();
  await get('.battle-focus [data-card-hover]').waitFor();
  await page.mouse.move(0, 0);
  await get('.battle-focus [data-card-hover]').waitFor({ state: 'detached' });
  await get('.focus-stack button').last().click();
  await get('.ci-root').waitFor();
  await page.keyboard.press('Escape');
  await button('Expand battle log').click();
  await get('.battle-log-overlay .game-log').waitFor();
  await page.keyboard.press('Escape');
  await button('Hide battle log').click();
  await get('.command-sidebar').waitFor({ state: 'detached' });
  assert.ok(await get('.battle-focus').isVisible());
  await button('Show battle log').click();
  await fit(mobile);
  await shot('board-mobile');
  assert.equal(await get('.battle-focus').isVisible(), false);
  assert.equal(await get('.mobile-log-button').isVisible(), true);
  assert.deepEqual(errors, []);
  console.log('Scenery, favorites, deck filters, fullscreen, preferences, reduced motion and arena switching passed.');
} catch (error) {
  await shot('failure').catch(() => {});
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
