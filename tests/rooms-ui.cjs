'use strict';

// Standalone integration check. Build the UI first, then run node tests/rooms-ui.cjs.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { chromium } = require('playwright');
const { app, initialize } = require('../server/index.cjs');

async function main() {
  await initialize();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const errors = [];
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  let browser;
  try {
    browser = await chromium.launch();
    const host = await browser.newPage({ viewport: { width: 1366, height: 890 } });
    const guest = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const pages = [host, guest];
    await Promise.all(pages.map(async page => {
      page.setDefaultTimeout(90_000);
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await button(page, 'Play a friend').click();
    }));
    await button(host, 'Create room').click();
    const code = await host.locator('.room-code input').inputValue();
    assert.match(code, /^[A-HJ-NP-Z2-9]{12}$/);
    await button(guest, 'Join').click();
    await guest.getByLabel('Invite code').fill(code.toLowerCase());
    await guest.locator('.room-panel select').selectOption({ index: 1 });
    for (const page of pages) {
      assert.ok(await page.locator('.room-panel').evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    }
    await button(guest, 'Join room').click();
    await Promise.all(pages.map(page => page.locator('.game-shell').waitFor()));
    const first = await host.locator('.prompt-stage-initiative').isVisible() ? host : guest;
    const second = first === guest ? host : guest;
    let submissions = 0;
    first.on('request', req => { if (req.url().endsWith('/api/rooms/actions')) submissions++; });
    await first.route('**/api/rooms/actions', async route => {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      await route.abort('failed');
    }, { times: 1 });
    await first.locator('.prompt-stage-initiative button[data-action-arg]').first().click();
    await second.locator('.prompt-stage-mulligan, .prompt-stage-waiting').waitFor();
    await first.locator('.prompt-stage-mulligan, .prompt-stage-waiting').waitFor();
    for (let turn = 0; turn < 2; turn++) {
      const next = await Promise.any(pages.map(async page => {
        const keep = page.locator('.prompt-stage-mulligan [data-action-arg="keep"]:enabled');
        await keep.waitFor();
        return keep;
      }));
      await next.click();
      await next.waitFor({ state: 'hidden' });
    }
    assert.equal(submissions, 2, 'The uncertain initiative move and a keep were each submitted once.');
    await guest.reload({ waitUntil: 'domcontentloaded' });
    await button(guest, 'Resume room').click();
    await button(guest, 'Reconnect').click();
    await guest.locator('.game-shell').waitFor();
    await guest.locator('.game-topbar > button').first().click();
    await button(guest, 'Return to lobby').click();
    await button(guest, 'Resume room').click();
    await button(guest, 'Reconnect').click();
    await guest.locator('.game-shell').waitFor();
    await host.locator('.game-topbar > button').first().click();
    await button(host, 'End room').click();
    await button(host, 'Close room').click();
    await button(host, 'Play a friend').waitFor();
    await guest.locator('.room-error').waitFor();
    assert.match(await guest.locator('.room-error').innerText(), /closed/);
    assert.deepEqual(errors, []);
    console.log('Private room passed on desktop and mobile, including lost response, refresh, return and closure.');
  } finally {
    await browser?.close();
    server.closeAllConnections();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
