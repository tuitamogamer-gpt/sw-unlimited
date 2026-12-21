'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { tacticalHint } = require('../server/tactical-hint.cjs');
const { createRecord, sealRecord, decodeRecord } = require('../server/replay.cjs');
const { readDecks, assertPrivateView } = require('../scripts/smoke.cjs');

function position() {
  const unit = (uuid, controllerId, power) => ({
    uuid, controllerId, power, remainingHp: 4, type: 'basicUnit', zone: 'groundArena', name: 'Trooper'
  });
  const player = id => ({
    id, base: { uuid: id + '-base', controllerId: id, type: 'base', remainingHp: 4 },
    ground: [], space: [], hand: [], resources: []
  });
  const human = player('human');
  human.ground = [unit('scout', 'human', 1), unit('veteran', 'human', 4)];
  const bot = player('bot');
  bot.ground = [unit('threat', 'bot', 3)];
  return {
    viewerId: 'human', players: { human, bot }, difficulty: 'easy',
    prompt: { stage: 'action', type: 'actionWindow', title: 'Choose an action', active: true, id: 'turn' },
    legalActions: human.ground.map(card => ({
      type: 'card', promptId: 'turn', cardId: card.uuid, label: card.name, abilities: [{ type: 'attack' }]
    }))
  };
}

test('a hint identifies the exact physical card, then a legal attack target, without mutating the view', () => {
  const view = position();
  const before = structuredClone(view);
  const winningAttack = { actionIndex: 1, reason: 'Finishing the game with a base attack.' };
  assert.deepEqual(tacticalHint(view), winningAttack);
  assert.deepEqual(tacticalHint(view), winningAttack);
  assert.deepEqual(view, before);
  view.prompt = { ...view.prompt, type: 'select', stage: 'target', attackerId: 'veteran' };
  view.legalActions = ['threat', 'bot-base'].map(cardId => ({ type: 'card', promptId: 'turn', cardId }));
  assert.deepEqual(tacticalHint(view), winningAttack);
  view.legalActions.pop();
  assert.equal(tacticalHint(view).actionIndex, 0, 'No inferred base attack when the engine only permits a unit target.');
});

test('Force Choke is only suggested as removal against a vulnerable enemy, never as a friendly draw', () => {
  const view = position();
  const card = require('../vendor/forceteki/test/json/Card/force-choke.json');
  view.players.human.ground = [];
  view.players.human.hand = [{ uuid: 'event', zone: 'hand', type: 'event', controllerId: 'human',
    id: card.id, name: card.title, cost: card.cost, text: card.text }];
  view.legalActions = [{ type: 'card', promptId: 'turn', cardId: 'event', label: card.title, intent: 'play',
    abilities: [{ type: 'play', cost: card.cost }] }];
  const target = view.players.bot.ground[0];
  target.traits = ['vehicle'];
  assert.equal(tacticalHint(view), undefined);
  target.traits = ['trooper'];
  target.upgrades = [{ name: 'Shield' }];
  assert.equal(tacticalHint(view), undefined);
  target.upgrades = [];
  assert.deepEqual(tacticalHint(view), { actionIndex: 0, reason: 'Using removal against a major threat.' });
});

test('the adviser never reads private fields or emits policy memory, labels or alternatives', () => {
  const view = position();
  for (const [source, keys] of [
    [view, ['seed', 'memory', 'botHistory', 'botThinking', 'sessionToken']],
    [view.players.bot, ['hand', 'resources', 'deck', 'drawDeck']],
    [view.players.human, ['deck', 'drawDeck']]
  ]) {
    for (const key of keys) Object.defineProperty(source, key, {
      enumerable: true, get() { assert.fail('Unexpected read of ' + key); }
    });
  }
  assert.deepEqual(tacticalHint(view), { actionIndex: 1, reason: 'Finishing the game with a base attack.' });
});

test('unavailable, ambiguous, restricted and multi-step choices receive no recommendation', () => {
  const view = position();
  for (const patch of [
    { viewerId: 'bot' }, { training: { status: 'active' } }, { training: { status: 'complete' } },
    { tutorial: true }, { ended: true }, { winnerIds: ['human'] }, { legalActions: [] },
    { legalActions: [...view.legalActions, { ...view.legalActions[1] }] },
    { legalActions: view.legalActions.map(action => ({ ...action, promptId: 'stale' })) },
    { legalActions: [{ type: 'perCard' }] }, { legalActions: [{ type: 'stateful' }] }
  ]) assert.equal(tacticalHint({ ...view, ...patch }), undefined);
  for (const patch of [
    { active: false }, { stage: 'choice' }, { stage: 'target', type: 'select' },
    { stage: 'target', type: 'select', attackerId: 'missing' },
    { stage: 'target', type: 'select', attackerId: 'veteran', selectMode: 'multiple' },
    { distribution: { amount: 3 } }, { number: { min: 1, max: 3 } }, { displayCards: [{}] }
  ]) assert.equal(tacticalHint({ ...view, prompt: { ...view.prompt, ...patch } }), undefined);
  view.players.bot.base.remainingHp = 20;
  view.legalActions = [{ ...view.legalActions[0], intent: 'attack',
    abilities: [{ type: 'attack' }, { type: 'action', title: 'Draw cards' }] }];
  assert.equal(tacticalHint(view), undefined, 'A helpful draw action must not be presented as an attack.');
  view.players.bot.base.remainingHp = 1;
  assert.equal(tacticalHint(view).actionIndex, 0, 'A winning attack agrees with the displayed action.');
});

test('HTTP setup suggestions survive read-only restores and remain separate from the game record', { timeout: 90_000 }, async () => {
  const { app } = require('../server/index.cjs');
  const [playerDeck, botDeck] = readDecks();
  const { record, game } = await createRecord({ playerDeck, botDeck, seed: 101, difficulty: 'easy' });
  game.close();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const root = 'http://127.0.0.1:' + server.address().port + '/api';
  const path = '/games/' + record.id;
  const send = async (endpoint, body, method = 'POST') => {
    const res = await fetch(root + endpoint, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    assert.ok(res.ok, 'HTTP ' + res.status + ' at ' + endpoint);
    if (res.status !== 204) return res.json();
  };
  let sessionToken = sealRecord(record);
  try {
    for (const stage of ['initiative', 'mulligan', 'resource', 'resource', 'resource', 'action']) {
      const current = await send(path + '/state', { sessionToken });
      assertPrivateView(current);
      assert.equal(current.prompt.stage, stage);
      assert.deepEqual(Object.keys(current.hint).sort(), ['actionIndex', 'reason']);
      const action = current.legalActions[current.hint.actionIndex];
      assert.ok(action);
      assert.equal(action.promptId, current.prompt.id);
      assert.ok(!current.prompt.selectedCardIds.includes(action.cardId));
      const restored = await send(path + '/state', { sessionToken: current.sessionToken });
      assert.deepEqual(restored.hint, current.hint);
      assert.deepEqual(decodeRecord(restored.sessionToken), decodeRecord(sessionToken));
      assert.ok(!('hint' in decodeRecord(restored.sessionToken)));
      const moved = await send(path + '/actions', { ...action, sessionToken, version: current.version });
      sessionToken = moved.sessionToken;
      assert.ok(moved.version > current.version);
    }
    const lesson = await send('/training/resources', {});
    assert.ok(!('hint' in lesson));
    await send('/games/' + lesson.id, { sessionToken: lesson.sessionToken }, 'DELETE');
  } finally {
    await send(path, { sessionToken }, 'DELETE').catch(() => {});
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
