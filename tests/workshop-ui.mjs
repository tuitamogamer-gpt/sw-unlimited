// Run after npm run build with node tests/workshop-ui.mjs.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const { app, initialize } = require('../server/index.cjs');
await initialize();
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({ headless: true });
  for (const [mode, width, height] of [['Deck builder', 1320, 830], ['Draft', 390, 844], ['Sealed', 360, 680]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://**/*', route => route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: mode, exact: true }).first().click();
    await page.locator('.wk').waitFor();
    if (mode === 'Deck builder') {
      await page.locator('.wk-toolbar select').selectOption('sor-luke-skywalker');
      await page.locator('.wk-toolbar input').fill('Workshop test');
      await page.locator('.wk-tabs [data-slot=sideboard]').click();
      await page.locator('.wk-grid .wk-qty button:last-child:enabled').first().click();
      await page.locator('.wk-actions .primary-button').click();
      await page.locator('.custom-deck-row').filter({ hasText: 'Workshop test' }).waitFor();
    } else {
      await page.locator('.wk-setup .primary-button').click();
      if (mode === 'Draft') {
        await page.locator('.wk-use').first().click();
        await page.locator('.wk-line button').click();
      }
      await page.locator('.wk-editor').waitFor();
      assert.ok(await page.locator('.wk-editor').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await page.locator('.wk-actions .secondary-button').click();
      const [response] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/api/games') && r.request().method() === 'POST'),
        page.locator('.wk-actions .primary-button').click(),
      ]);
      const game = await response.json();
      assert.equal(response.status(), 201, game.error);
      assert.equal(game.matchFormat, mode);
      await page.locator('.wk').waitFor({ state: 'detached' });
    }
    assert.deepEqual(errors, []);
    console.log('PASS', mode, width, height);
    await page.close();
  }
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}
