'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { workshopCards } = require('../server/card-catalog.cjs');
const { importCustomDeck } = require('../server/custom-decks.cjs');
const { createGame } = require('../server/engine.cjs');
let w, sample;
require('node:test').before(async () => {
  w = await import('../src/workshop.ts');
  sample = w.supplyFor(rows, 'SOR');
});

const { cards: rows } = workshopCards();
const cards = new Map(rows.map(card => [card.code, card]));

function randomSource() {
  let state = 1;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

test('workshop catalog excludes tokens and incomplete cards, and handles repeated aspect costs', () => {
  assert.ok(cards.size > 2000);
  assert.ok(rows.every(c => c.engineSupported && c.deckEligible && !c.types.includes('token') && !c.printings));
  assert.equal(w.aspectGap({ aspects: ['command', 'command'] }, ['command', 'cunning']), 1);
  assert.equal(w.aspectGap({ aspects: ['command', 'command'] }, ['command', 'command']), 0);
  assert.equal(w.supportsPacks(w.supplyFor(rows, 'IBH')), false);
});

test('builder observes combined copy limits across reprints, sideboard size, and exceptional cards', () => {
  const a = cards.get('SOR_172'), b = cards.get('TWI_174');
  assert.equal(a.engineId, b.engineId);
  let list = w.emptyList();
  list = w.adjust(list, cards, 'deck', a, 1);
  list = w.adjust(list, cards, 'deck', a, 1);
  list = w.adjust(list, cards, 'sideboard', b, 1);
  assert.equal(w.adjust(list, cards, 'deck', a, 1), list);
  assert.equal(w.available(list, cards)(b), 0);
  list = w.adjust(list, cards, 'sideboard', b, -1);
  assert.deepEqual(list.sideboard, {});
  const special = rows.find(c => c.engineId === '2177194044');
  for (let i = 0; i < 12; i++) list = w.adjust(list, cards, 'sideboard', special, 1);
  assert.equal(w.total(list.sideboard), 10);
  assert.equal(w.available(list, cards)(special), 5);
  for (const [base, size] of [['SOR_029', 50], ['JTL_024', 60], ['JTL_025', 45]]) {
    const result = w.fill({ ...list, leader: 'SOR_005', base }, cards);
    assert.equal(w.total(result.deck), size);
    assert.ok(result.deck[a.code] >= 2);
    assert.deepEqual(result.sideboard, list.sideboard);
    assert.ok(rows.every(c => w.available(result, cards)(c) >= 0));
  }
});

test('draft passes the unchosen cards between seats, changes direction, and keeps manual picks', () => {
  let state = w.draft(sample, randomSource());
  const original = w.pack(state);
  assert.equal(original.length, 3);
  assert.equal(w.pick(state, 7), state);
  const result = w.pick(state, 1);
  assert.equal(w.pack(state).length, 3);
  assert.equal(result.picks[0][0], original[1]);
  assert.deepEqual(result.rounds[0][3], [original[0], original[2]]);
  assert.throws(() => w.draftMatch(result));
  state = w.pick(w.pick(result));
  assert.equal(state.round, 1);
  const pack = w.pack(state);
  assert.equal(pack.length, 14);
  state = w.pick(state, 0);
  assert.deepEqual(state.rounds[1][1], pack.slice(1));
  const done = w.finishDraft(state);
  assert.equal(done.picks[0][0], original[1]);
  assert.equal(done.picks[0][3], pack[0]);
  assert.deepEqual(done.picks.map(p => p.length), [45, 45, 45, 45]);
});

test('every eligible expansion yields two buildable practice decks entirely within the respective pools', () => {
  const random = randomSource();
  for (const set of new Set(rows.map(c => c.set))) {
    const supply = w.supplyFor(rows, set);
    if (!w.supportsPacks(supply)) continue;
    for (const [match, size] of [[w.sealed(supply, random), 94], [w.draftMatch(w.finishDraft(w.draft(supply, random))), 49]]) {
      for (const pool of [match.human, match.bot]) {
        assert.equal(w.total(pool.counts), size);
        const list = w.fill(w.suggestedList(pool), cards, pool);
        assert.equal(w.total(list.deck), 30);
        assert.ok(pool.counts[list.leader] && pool.counts[list.base]);
        const first = cards.get(Object.keys(list.deck)[0]);
        assert.equal(w.adjust(list, cards, 'sideboard', first, 1, pool), list);
        assert.equal(w.adjust(list, cards, 'deck', rows.find(c => c.set !== set && w.mainCard(c)), 1, pool), list);
        for (const [code, count] of Object.entries(list.deck)) assert.ok(pool.counts[code] >= count);
      }
    }
  }
});

test('builder round-trips a copy and both limited formats start real games with validated decks', async () => {
  const custom = w.fill({ ...w.emptyList(), name: 'Workshop', leader: 'SOR_005', base: 'SOR_029' }, cards);
  const built = await importCustomDeck(w.recipe(custom, 'Builder'));
  assert.deepEqual(built.errors, []);
  assert.deepEqual(w.fromDeck(built.deck, cards), custom);
  const random = randomSource();
  for (const mode of ['Draft', 'Sealed']) {
    const match = mode === 'Draft' ? w.draftMatch(w.finishDraft(w.draft(sample, random))) : w.sealed(sample, random);
    const decks = [];
    for (const pool of [match.human, match.bot]) {
      const list = w.fill(w.suggestedList(pool), cards, pool);
      const input = w.recipe(list, mode, pool);
      const result = await importCustomDeck(input, { limited: true });
      assert.deepEqual(result.errors, []);
      assert.equal(result.deck.recipe.format, mode);
      decks.push(result.deck.recipe);
      assert.ok((await importCustomDeck(input)).errors.length);
      const tampered = { ...input, pool: input.pool.filter(c => c.id !== list.leader) };
      assert.ok((await importCustomDeck(tampered, { limited: true })).errors.length);
    }
    const session = await createGame({ playerDeck: decks[0], botDeck: decks[1], seed: 19 });
    try {
      const { players } = session.view('human');
      assert.equal(players.human.hand.length + players.human.deckCount, 30);
      assert.equal(players.bot.hand.length + players.bot.deckCount, 30);
    } finally { session.close(); }
  }
});
