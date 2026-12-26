'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { importCustomDeck } = require('../server/custom-decks.cjs');
const { seriesView, swapCards, deckInfo } = require('../server/series.cjs');
const { createRecord, restoreRecord, sealRecord } = require('../server/replay.cjs');
const decks = require('../data/decks.json');

test('scores do not change while reading a completed game, and draws count towards three games', () => {
  const record = { series: { id:'series', outcomes:['loss'] } };
  assert.equal(seriesView(record,['bot']).done,true);
  const view = seriesView(record,['human']);
  assert.deepEqual([view.wins,view.losses,view.done],[1,1,false]);
  assert.deepEqual(seriesView(record,['human']), view);
  assert.deepEqual(record.series.outcomes,['loss']);
  record.series.outcomes = ['win','loss'];
  assert.equal(seriesView(record,[]).done,false);
  assert.equal(seriesView(record,['human','bot']).done,true);
});

test('sideboarding is reversible, constrained to original cards, and restored with the score', async () => {
  const check = await importCustomDeck({ ...decks[0], sideboard: [{ id:'SOR_061',count:1 }] });
  assert.deepEqual(check.errors, []);
  const original = check.deck.recipe;
  const swap = {out:original.deck[0].id, in:'SOR_061'};
  for (const bad of [[swap,swap],[{ ...swap, in:'SOR_062' }],[{ ...swap, out:'BAD' }],[null]]) {
    await assert.rejects(swapCards(original, bad), {status:422});
  }
  const edited = await swapCards(original,[swap]);
  assert.deepEqual(edited.sideboard, [{id:swap.out,count:1}]);
  assert.deepEqual(await swapCards(edited,[{out:swap.in,in:swap.out}]),original);
  const created = await createRecord({playerDeck:edited, botDeck:decks[1]});
  created.record.series = {id:created.record.id, originalId:original.id, outcomes:['win']};
  try {
    const copy = await restoreRecord(sealRecord(created.record), { decks });
    try {
      assert.equal(seriesView(copy.record, []).wins, 1);
      assert.equal(seriesView(copy.record, []).main, undefined);
      assert.equal(deckInfo(copy.record, decks).playerDeckId, original.id);
      assert.deepEqual(copy.record.playerDeck, edited);
      assert.equal(seriesView(copy.record, ['human']).done,true);
    } finally { copy.game.close(); }
  } finally { created.game.close(); }
});

test('statistics distinguish deck IDs with identical names, retain older results and count draws', async () => {
  const { battleStats } = await import('../src/battle-stats.ts');
  const matches = ['win','loss','draw'].map((outcome,i) => ({ playerDeckId: String(i), playerDeckName:'Same',
    playerLeader:'A', opponentLeader:i ? 'B':'C', review:{outcome,rounds:5+i} }));
  assert.equal(battleStats(matches,'leader')[0].rate,33);
  assert.equal(battleStats(matches,'leader')[0].average,'6.0');
  assert.equal(battleStats(matches,'opponent').length,2);
  assert.equal(battleStats(matches,'deck').length,3);
  assert.equal(battleStats(matches,'matchup')[0].games,2);
});

test('limited lists survive reload but cannot silently bypass standard rules or pool limits', async () => {
  const leader = {id:decks[0].leader.id,count:1}, base = {id:decks[0].base.id,count:1};
  const card = {id:'SOR_061',count:30};
  const input = {format:'Sealed', leader,base,deck:[card],pool:[leader,base,card]};
  assert.equal((await importCustomDeck(input)).status,422);
  for (const patch of [{deck:[{...card,count:31}]},{deck:[{...card,count:29}]},{pool:[leader,base,{...card,count:199}]},{sideboard:[card]}]) {
    assert.equal((await importCustomDeck({...input,...patch},{limited:true})).status,422);
  }
  const result = await importCustomDeck(input,{limited:true});
  assert.deepEqual(result.errors,[]);
  const playerDeck = result.deck.recipe;
  const { game,record } = await createRecord({playerDeck,botDeck:playerDeck});
  try {
    const restored = await restoreRecord(sealRecord(record),{decks:[]});
    try {
      const player = restored.game.view('human').players.human;
      assert.equal(player.deckCount + player.hand.length, 30);
      assert.deepEqual(restored.game.canonicalView('human'),game.canonicalView('human'));
      assert.equal(restored.record.playerDeck.format,'Sealed');
    } finally { restored.game.close(); }
  } finally { game.close(); }
});
