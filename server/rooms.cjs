'use strict';

const express = require('express');
const { randomBytes, createHash } = require('node:crypto');
const { createRecord, applyAction, sealRecord, restoreRecord } = require('./replay.cjs');
const { importCustomDeck } = require('./custom-decks.cjs');
const { environmentRoomStore } = require('./rooms-store.cjs');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const WAIT_TTL = 20 * 60 * 1000;
const invite = () => Array.from(randomBytes(12), n => ALPHABET[n & 31]).join('');
const digest = key => createHash('sha256').update(key).digest('hex');
const fail = (status, code) => { throw Object.assign(new Error(code), { status, code }); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);

// The engine computes hidden information and legal moves for the authenticated
// seat first. Only presentation identifiers change afterwards. In particular,
// prompt IDs and command arguments must reach the engine unchanged.
function roomView(game, seat) {
  const view = game.view(seat);
  const names = seat === 'human' ? { Player: 'You', AI: 'Opponent' } : { Player: 'Opponent', AI: 'You' };
  const rename = text => typeof text === 'string' ? text.replace(/\b(Player|AI)\b/g, key => names[key]) : text;
  if (seat === 'bot') {
    const reverse = id => id === 'bot' ? 'human' : id === 'human' ? 'bot' : id;
    const seatFields = new Set(['ownerId', 'controllerId', 'playerId', 'initiativePlayerId', 'viewerId']);
    function swap(node) {
      if (!node || typeof node !== 'object') return;
      for (const [key, value] of Object.entries(node)) {
        if (seatFields.has(key)) node[key] = reverse(value);
        else swap(value);
      }
    }
    swap(view);
    view.winnerIds = view.winnerIds.map(reverse);
    view.players = { human: view.players.bot, bot: view.players.human };
    view.players.human.id = 'human';
    view.players.bot.id = 'bot';
  }
  view.players.human.name = 'You';
  view.players.bot.name = 'Opponent';
  view.prompt.title = view.prompt.active ? rename(view.prompt.title) : view.ended ? 'Game complete' : 'Waiting for opponent…';
  view.prompt.subtitle = rename(view.prompt.subtitle);
  for (const entry of view.log) entry.text = rename(entry.text);
  for (const button of view.prompt.buttons) button.text = rename(button.text);
  for (const action of view.legalActions) if (action.type === 'button') action.label = rename(action.label);
  view.difficulty = 'online';
  return view;
}

function parseAction(input) {
  if (!object(input) || !['card', 'button', 'perCard', 'stateful'].includes(input.type)
    || !Number.isSafeInteger(input.version) || typeof input.promptId !== 'string') fail(400, 'ROOM_ACTION');
  const { type, version, promptId, cardId, arg, result } = input;
  const action = { type, version, promptId };
  if (type === 'card' || type === 'perCard') {
    if (typeof cardId !== 'string' || !/^swucard_[a-f0-9]{24}$/.test(cardId)) fail(400, 'ROOM_ACTION');
    action.cardId = cardId;
  }
  if (type === 'button' || type === 'perCard') {
    if (typeof arg !== 'string' || arg.length > 1000) fail(400, 'ROOM_ACTION');
    action.arg = arg;
  }
  if (type === 'stateful') {
    if (typeof result?.type !== 'string' || !Array.isArray(result.valueDistribution)
      || result.valueDistribution.length > 500) fail(400, 'ROOM_ACTION');
    action.result = { type: result.type, valueDistribution: result.valueDistribution.map(item => {
      if (typeof item?.uuid !== 'string' || !Number.isSafeInteger(item.amount)) fail(400, 'ROOM_ACTION');
      return { uuid: item.uuid, amount: item.amount };
    }) };
  }
  return action;
}

async function chooseDeck(body, decks) {
  if (body.playerDeck !== undefined) {
    if (!object(body.playerDeck)) fail(400, 'ROOM_DECK');
    const result = await importCustomDeck(body.playerDeck, { allowUrl: false });
    if (result.errors.length || !result.deck) fail(422, 'ROOM_DECK');
    return result.deck.recipe;
  }
  const deck = decks.find(item => item.id === body.deckId);
  if (!deck) fail(400, 'ROOM_DECK');
  return deck;
}

function createRoomsRouter({ getDecks, store = environmentRoomStore() }) {
  const router = express.Router();
  const live = new Map();
  const arrivals = new Map();
  function drop(code) { live.get(code)?.game.close(); live.delete(code); }
  function retain(code, room, session) {
    drop(code);
    if (live.size >= 12) drop(live.keys().next().value);
    live.set(code, { ...session, checkpoint: room.checkpoint, expiresAt: room.expiresAt });
  }
  function throttle(ip) {
    const now = Date.now();
    for (const [key, row] of arrivals) if (row.until <= now) arrivals.delete(key);
    if (!arrivals.has(ip)) {
      if (arrivals.size >= 2048) fail(429, 'ROOM_LIMIT');
      arrivals.set(ip, { attempts: 0, until: now + 60_000 });
    }
    if (++arrivals.get(ip).attempts > 40) fail(429, 'ROOM_LIMIT');
  }
  function route(path, fn) {
    router.post(path, async (req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        if (!store) fail(503, 'ROOM_STORE');
        if (!req.is('application/json') || req.get('sec-fetch-site') === 'cross-site'
          || !object(req.body) || typeof req.body.key !== 'string'
          || !/^[0-9a-f]{64}$/.test(req.body.key)) fail(400, 'ROOM_INPUT');
        if (path === '/create' || path === '/join') throttle(req.ip);
        for (const [code, item] of live) if (item.expiresAt <= Date.now()) drop(code);
        const hash = digest(req.body.key);
        if (path === '/create') return res.status(201).json(await fn(req.body, hash));
        const { code } = req.body;
        if (typeof code !== 'string' || !/^[A-HJ-NP-Z2-9]{12}$/.test(code)) fail(400, 'ROOM_INPUT');
        const room = await store.read(code);
        if (!room || room.expiresAt <= Date.now()) { drop(code); fail(410, 'ROOM_GONE'); }
        const seat = hash === room.host ? 'human' : hash === room.guest ? 'bot' : null;
        if (!seat && path !== '/join') fail(403, 'ROOM_AUTH');
        res.json(await fn(req.body, hash, room, seat));
      } catch (error) {
        const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
        const code = /^ROOM_[A-Z]+$/.test(error.code) ? error.code : status === 409 ? 'ROOM_STALE' : 'ROOM_FAILED';
        res.status(status).json({ error: code });
      }
    });
  }
  function info(code, room) {
    return { code, revision: room.revision, expiresAt: room.expiresAt, status: room.guest ? 'playing' : 'waiting' };
  }
  async function commit(code, revision, value) {
    if (!await store.compareAndSwap(code, revision, value)) fail(409, 'ROOM_STALE');
  }
  async function borrow(code, room) {
    // Take a cached engine out of circulation before any mutation. A parallel
    // request must restore a separate copy and compete on the database revision.
    const cached = live.get(code);
    if (cached?.checkpoint === room.checkpoint) { live.delete(code); return cached; }
    return restoreRecord(room.checkpoint, { decks: await getDecks() });
  }
  async function state({ code, after }, _hash, room, seat) {
    if (!room.guest || after === room.revision) return info(code, room);
    const session = await borrow(code, room);
    try { return { ...info(code, room), view: roomView(session.game, seat) }; }
    finally { retain(code, room, session); }
  }
  route('/create', async (body, host) => {
    const playerDeck = await chooseDeck(body, await getDecks());
    const code = invite();
    const room = { host, revision: 1, expiresAt: Date.now() + WAIT_TTL, playerDeck };
    await commit(code, null, room);
    return info(code, room);
  });
  route('/join', async (body, guest, waiting, seat) => {
    const { code } = body;
    if (seat) return state({ code }, guest, waiting, seat);
    if (waiting.guest) fail(409, 'ROOM_FULL');
    const botDeck = await chooseDeck(body, await getDecks());
    const session = await createRecord({ playerDeck: waiting.playerDeck, botDeck });
    try {
      const room = { revision: waiting.revision + 1, host: waiting.host, guest,
        expiresAt: session.record.expiresAt, checkpoint: sealRecord(session.record) };
      const view = roomView(session.game, 'bot');
      await commit(code, waiting.revision, room);
      retain(code, room, session);
      return { ...info(code, room), view };
    } catch (error) { session.game.close(); throw error; }
  });
  route('/state', state);
  route('/actions', async (body, _hash, room, seat) => {
    if (!room.guest || body.revision !== room.revision) fail(409, 'ROOM_STALE');
    const action = parseAction(body.action);
    const session = await borrow(body.code, room);
    try {
      await applyAction(session.record, session.game, action, seat);
      const next = { ...room, revision: room.revision + 1, checkpoint: sealRecord(session.record) };
      const view = roomView(session.game, seat);
      await commit(body.code, room.revision, next);
      retain(body.code, next, session);
      return { ...info(body.code, next), view };
    } catch (error) { session.game.close(); throw error; }
  });
  route('/leave', async ({ code }, _hash, room) => {
    await commit(code, room.revision, null);
    drop(code);
    return { status: 'closed' };
  });
  return router;
}

module.exports = { createRoomsRouter };
