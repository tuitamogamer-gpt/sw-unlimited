'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const express = require('express');
const decks = require('../data/decks.json');
const { createRoomsRouter } = require('../server/rooms.cjs');
const { createMemoryRoomStore, createSupabaseRoomStore } = require('../server/rooms-store.cjs');

const key = () => randomBytes(32).toString('hex');
async function worker(t, store) {
  const app = express();
  app.use(express.json(), createRoomsRouter({ getDecks: async () => decks, store }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return async (path, body, status = 200) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const value = await response.json();
    if (status) assert.equal(response.status, status, path + ' ' + (value.error || ''));
    return value;
  };
}

test('room seats are private across workers, moves commit exactly once and a fresh worker can reconnect', async t => {
  const store = createMemoryRoomStore();
  const a = await worker(t, store), b = await worker(t, store);
  const host = key(), guest = key();
  const invite = await a('create', { key: host, deckId: decks[0].id }, 201);
  const { code } = invite;
  assert.match(code, /^[A-HJ-NP-Z2-9]{12}$/);
  assert.equal(invite.status, 'waiting');
  assert.deepEqual(Object.keys(invite).sort(), ['code', 'expiresAt', 'revision', 'status']);
  await b('state', { code, key: guest }, 403);
  await b('leave', { code, key: guest }, 403);
  await b('join', { code, key: guest, playerDeck: { ...decks[1], deck: [] } }, 422);
  const second = await b('join', { code, key: guest, playerDeck: decks[1] });
  const first = await a('state', { code, key: host });
  const retry = await a('join', { code, key: guest, deckId: decks[0].id });
  assert.equal(retry.view.id, first.view.id);
  assert.equal(retry.view.players.human.leader.id, second.view.players.human.leader.id);
  await a('join', { code, key: key(), deckId: decks[0].id }, 409);
  assert.equal((await a('state', { code, key: host, after: first.revision })).view, undefined);
  assert.equal(first.view.players.human.leader.id, second.view.players.bot.leader.id);
  assert.equal(first.view.players.bot.leader.id, second.view.players.human.leader.id);
  for (const { view } of [first, second]) {
    assert.equal(view.viewerId, 'human');
    assert.equal(view.difficulty, 'online');
    assert.equal(view.players.human.id, 'human');
    assert.equal(view.players.bot.id, 'bot');
    assert.ok(view.players.human.hand.every(card => !card.hidden && card.ownerId === 'human'));
    assert.ok(view.players.bot.hand.every(card => card.hidden && !card.name && !card.id && !card.uuid));
    assert.equal(view.sessionToken, undefined);
    assert.doesNotMatch(JSON.stringify(view), /"(seed|checkpoint|guest|host|deckId|playerDeck|opponentDeck)":/);
  }
  const owner = first.view.prompt.active ? host : guest;
  const active = first.view.prompt.active ? first : second;
  const action = { ...active.view.legalActions[0], version: active.view.version };
  const body = { code, key: owner, revision: active.revision, action };
  await a('actions', { ...body, key: owner === guest ? host : guest, playerId: active.view.viewerId }, 409);
  await b('actions', { ...body, action: { ...action, arg: 'not-legal' } }, 409);
  await b('actions', { ...body, key: key() }, 403);
  const race = await Promise.all([a('actions', body, null), b('actions', body, null)]);
  assert.equal(race.filter(entry => entry.error === 'ROOM_STALE').length, 1);
  assert.equal(race.find(entry => entry.view).view.version, 1);
  const c = await worker(t, store);
  await c('actions', body, 409);
  let version = 1;
  for (let step = 0; step < 14; step++) {
    const [mine, theirs] = await Promise.all([c('state', { code, key: host }), b('state', { code, key: guest })]);
    assert.equal(mine.view.version, version);
    assert.equal(theirs.view.version, version);
    if (mine.view.phase === 'action') break;
    const yourTurn = mine.view.prompt.active;
    const { view, revision } = yourTurn ? mine : theirs;
    const moves = view.legalActions;
    const move = moves.find(m => m.arg === 'keep') || moves.find(m => m.arg === 'done')
      || moves.find(m => m.type === 'card' && !view.prompt.selectedCardIds.includes(m.cardId)) || moves[0];
    assert.ok(move, view.prompt.title);
    const next = await (yourTurn ? a : b)('actions', { code, key: yourTurn ? host : guest,
      revision, action: { ...move, version } });
    assert.equal(next.view.version, ++version);
  }
  const restored = await c('state', { code, key: guest });
  assert.equal(restored.view.phase, 'action');
  assert.equal(restored.view.players.human.resources.length, 2);
  assert.ok(restored.view.players.bot.resources.every(card => card.hidden && !card.id));
  assert.equal((await a('leave', { code, key: host })).status, 'closed');
  await c('state', { code, key: guest }, 410);
});

test('room validation, expiry and unavailable storage never start an untracked game', async t => {
  const store = createMemoryRoomStore({ limit: 1 });
  const a = await worker(t, store);
  await a('create', { key: key(), deckId: 'unknown' }, 400);
  await a('create', { key: 'not-a-key', deckId: decks[0].id }, 400);
  await a('create', { key: key(), playerDeck: 'https://example.invalid' }, 400);
  await a('state', { key: key(), code: 'BAD' }, 400);
  await store.compareAndSwap('ABCDEFGHJKLM', null, { expiresAt: Date.now() - 1000, revision: 1 });
  await a('state', { key: key(), code: 'ABCDEFGHJKLM' }, 410);
  await a('create', { key: key(), deckId: decks[0].id }, 201);
  await a('create', { key: key(), deckId: decks[0].id }, 503);
  const b = await worker(t, null);
  assert.equal((await b('create', { key: key(), deckId: decks[0].id }, 503)).error, 'ROOM_STORE');
});

test('remote room store uses server-only RPCs and tracks failed revisions', async () => {
  const requests = [];
  const store = createSupabaseRoomStore({ url: 'https://example.invalid', key: key(), fetcher: async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.method, 'POST');
    requests.push([url.pathname, JSON.parse(options.body)]);
    return Response.json(options.body.includes('p_revision') ? false : null);
  } });
  assert.equal(await store.read('ABCDEFGHJKLM'), null);
  assert.equal(await store.compareAndSwap('ABCDEFGHJKLM', 2, null), false);
  assert.deepEqual(requests, [
    ['/rest/v1/rpc/swu_read_room', { p_code: 'ABCDEFGHJKLM' }],
    ['/rest/v1/rpc/swu_write_room', { p_code: 'ABCDEFGHJKLM', p_revision: 2, p_room: null }],
  ]);
});
