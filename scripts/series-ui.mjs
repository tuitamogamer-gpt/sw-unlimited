import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
const require = createRequire(import.meta.url);
const { app, initialize } = require('../server/index.cjs');
const { createRecord, applyAction, sealRecord, decodeRecord, bindAccountCheckpoint } = require('../server/replay.cjs');
const { importCustomDeck } = require('../server/custom-decks.cjs');
const { chooseAction } = require('../server/bot.cjs');
const decks = require('../data/decks.json');

async function finishFirstGame() {
  const checked = await importCustomDeck({ ...decks[0], metadata:{name:'Practice squad'}, sideboard:[{id:'SOR_061',count:1}] });
  assert.deepEqual(checked.errors, []);
  const playerDeck = checked.deck.recipe;
  const { record, game } = await createRecord({ playerDeck, botDeck:decks[1], seed:123 });
  record.series = {id:record.id,originalId:playerDeck.id,outcomes:[]};
  const memory = {human:{},bot:{}};
  try {
    for (let n=0; n<800 && !game.view('human').ended; n++) {
      const view = ['human','bot'].map(id => game.view(id)).find(v => v.prompt.active);
      const { action } = chooseAction(view, {difficulty:record.difficulty, memory:memory[view.viewerId]});
      applyAction(record,game,action,view.viewerId);
    }
    assert.ok(game.view('human').winnerIds.length);
    const ownerId = 'google_' + 'a'.repeat(64);
    const { sessionToken } = bindAccountCheckpoint(sealRecord(record), {id:record.id,ownerId});
    return {id:record.id, token:sessionToken, out:playerDeck.deck[0].id, deckId:playerDeck.id,ownerId};
  } finally { game.close(); }
}

await mkdir('test-results/series',{recursive:true});
await initialize();
const saved = await finishFirstGame();
const server = app.listen(0,'127.0.0.1');
await once(server,'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({headless:true});
try {
  const errors=[];
  const page = await browser.newPage({viewport:{width:1360,height:880},reducedMotion:'reduce'});
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(30000);
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await page.waitForSelector('.deck-tile');
  await page.getByRole('button',{name:'Best of 3', exact:true}).click();
  await page.waitForSelector('.score-chip');
  const before = await page.evaluate(() => {
    const id=localStorage.getItem('swu-command-session');
    return JSON.parse(localStorage.getItem('swu-command-checkpoint:'+id));
  });
  const invalid = await page.request.post(origin+'/api/games/'+before.id+'/next', {data:{sessionToken:before.sessionToken,swaps:[]}});
  assert.equal(invalid.status(),409);
  await page.evaluate(({id,token})=>{
    localStorage.setItem('swu-command-session',id);
    localStorage.setItem('swu-command-state:'+id,token);
  },saved);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.resume-button').click();
  const series = page.locator('.series-block');
  await series.waitFor();
  await series.locator('select').first().selectOption(saved.out);
  await series.locator('select').last().selectOption('SOR_061');
  await series.getByRole('button',{name:'Swap cards'}).click();
  await series.locator('.swap-undo').waitFor();
  await page.setViewportSize({width:390,height:844});
  await series.locator('.primary-button').scrollIntoViewIfNeeded();
  await page.screenshot({path:'test-results/series/sideboard.png'});
  const response = page.waitForResponse(r=>r.url().endsWith('/next'));
  await series.locator('.primary-button').click();
  const next = await (await response).json();
  assert.equal(next.series?.gameNumber,2,next.error);
  assert.equal(next.playerDeckId,saved.deckId);
  const record = decodeRecord(next.sessionToken,{id:next.id});
  assert.equal(record.accountOwnerId,saved.ownerId);
  const same = await page.request.post(origin+'/api/games/'+saved.id+'/next', {
    data:{sessionToken:saved.token,swaps:[{out:saved.out,in:'SOR_061'}]}});
  assert.equal((await same.json()).id,next.id);
  assert.deepEqual(record.playerDeck.sideboard,[{id:saved.out,count:1}]);
  await series.waitFor({state:'detached'});
  await page.waitForFunction(id=>localStorage.getItem('swu-command-session')===id,next.id);
  await page.screenshot({path:'test-results/series/second-game.png'});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Statistics',exact:true}).click();
  await page.locator('.stats-groups button').nth(1).click();
  await page.locator('.stats-row').getByText('Practice squad',{exact:true}).waitFor();
  await page.locator('.stats-filters select').nth(1).selectOption('BO3');
  assert.equal(await page.locator('.stats-row').count(),1);
  await page.screenshot({path:'test-results/series/stats.png'});
  await page.keyboard.press('Escape');
  await page.locator('.resume-button').click();
  await page.waitForSelector('.game-shell');
  assert.equal(await page.locator('.score-chip').textContent(),'BO3 · '+next.series.wins+'–'+next.series.losses);
  assert.deepEqual(errors,[]);
  console.log('Best of 3, sideboard, statistics and reload passed.');
} finally { await browser.close(); server.closeAllConnections(); server.close(); }
