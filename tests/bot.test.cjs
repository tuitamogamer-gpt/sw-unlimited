'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { chooseAction, observe, DIFFICULTIES } = require('../server/bot.cjs');
const difficulties = ['easy', 'normal', 'hard'];

function card(uuid, controllerId = 'bot', props = {}) {
    return { uuid, id: uuid, name: uuid, controllerId, ownerId: controllerId, type: 'basicUnit',
        zone: 'groundArena', cost: 3, power: 3, hp: 4, remainingHp: 4, damage: 0,
        exhausted: false, keywords: [], traits: [], upgrades: [], text: '', ...props };
}
function player(id) {
    return { id, base: card(`${id}-base`, id, { type: 'base', hp: 30, remainingHp: 30, zone: 'base', power: 0 }),
        leaders: [], hand: [], resources: [], ground: [], space: [], discard: [],
        handCount: 0, deckCount: 40, resourceCount: 4, readyResources: 4 };
}
function view() {
    return { viewerId: 'bot', players: { bot: player('bot'), human: player('human') }, round: 3, version: 1,
        prompt: { id: 'prompt', title: 'Choose an action', type: 'actionWindow', selectedCardIds: [],
            selectableCardIds: [], displayCards: [], buttons: [], active: true }, legalActions: [] };
}
function action(cardId, type = 'attack') {
    return { type: 'card', cardId, promptId: 'prompt', label: cardId, abilities: [{ title: type, type }] };
}
function button(arg, label = arg) { return { type: 'button', arg, label, promptId: 'prompt', method: 'menuButton' }; }
function decide(v, memory = {}) { return chooseAction(v, { difficulty: 'hard', memory }); }

test('takes available lethal before playing another card', () => {
    const v = view();
    v.players.bot.ground = [card('attacker', 'bot', { power: 4 })];
    v.players.bot.hand = [card('unit', 'bot', { zone: 'hand', cost: 4, power: 7 })];
    v.players.human.base.remainingHp = 4;
    v.legalActions = [action('unit', 'play'), action('attacker'), button('claimInitiative')];
    for (const difficulty of difficulties) {
        const decision = chooseAction(v, { difficulty });
        assert.equal(decision.action.cardId, 'attacker', difficulty);
        assert.equal(decision.memory.plan.targetId, 'human-base', difficulty);
        assert.match(decision.reason, /Finishing/);
    }
});

test('removes an immediate lethal attacker ahead of base pressure', () => {
    const v = view();
    v.players.bot.base.remainingHp = 3;
    v.players.bot.ground = [card('defender', 'bot', { power: 4, hp: 6, remainingHp: 6 })];
    v.players.human.ground = [card('threat', 'human', { power: 3, remainingHp: 4 })];
    v.prompt = { ...v.prompt, type: 'select', title: 'Choose attack target', attackerId: 'defender' };
    v.legalActions = [action('human-base'), action('threat')];
    for (const difficulty of difficulties) assert.equal(chooseAction(v, { difficulty }).action.cardId, 'threat', difficulty);
});

test('Cadet develops its board rather than recognizing a coordinated finishing sequence', () => {
    const v = view();
    v.players.bot.ground = [card('first', 'bot', { power: 4 }), card('second', 'bot', { power: 4 })];
    v.players.bot.hand = [card('reinforcement', 'bot', { zone: 'hand', cost: 4, power: 7, hp: 6, remainingHp: 6 })];
    v.players.human.base.remainingHp = 8;
    v.legalActions = [action('reinforcement', 'play'), action('first'), action('second')];
    const cadet = chooseAction(v, { difficulty: 'easy' });
    assert.equal(cadet.action.cardId, 'reinforcement');
    assert.match(cadet.reason, /Building board/);
    for (const difficulty of ['normal', 'hard']) {
        const decision = chooseAction(v, { difficulty });
        assert.ok(['first', 'second'].includes(decision.action.cardId), difficulty);
        assert.equal(decision.memory.plan.targetId, 'human-base', difficulty);
        assert.match(decision.reason, /sequence of attacks/);
    }
});

test('Cadet evaluates trades individually instead of coordinating defense against several attackers', () => {
    const v = view();
    v.players.bot.base.remainingHp = 6;
    v.players.bot.ground = [card('defender', 'bot', { power: 4, hp: 8, remainingHp: 8 })];
    v.players.bot.hand = [card('reinforcement', 'bot', { zone: 'hand', cost: 4, power: 7, hp: 6, remainingHp: 6 })];
    v.players.human.ground = [card('first-threat', 'human'), card('second-threat', 'human')];
    v.legalActions = [action('reinforcement', 'play'), action('defender')];
    assert.equal(chooseAction(v, { difficulty: 'easy' }).action.cardId, 'reinforcement');
    for (const difficulty of ['normal', 'hard']) {
        const decision = chooseAction(v, { difficulty });
        assert.equal(decision.action.cardId, 'defender', difficulty);
        assert.match(decision.reason, /stop a lethal attack/);
    }
});

test('Cadet still plays a Sentinel to block a visible immediate lethal attacker', () => {
    const v = view();
    v.players.bot.base.remainingHp = 3;
    v.players.human.ground = [card('threat', 'human', { power: 3 })];
    v.players.bot.hand = [card('sentinel', 'bot', { zone: 'hand', keywords: [{ name: 'sentinel' }] }),
        card('reinforcement', 'bot', { zone: 'hand', cost: 4, power: 7, hp: 6, remainingHp: 6 })];
    v.legalActions = [action('reinforcement', 'play'), action('sentinel', 'play'), button('claimInitiative')];
    assert.equal(chooseAction(v, { difficulty: 'easy' }).action.cardId, 'sentinel');
});

test('Cadet sometimes selects a weaker productive play while Commander keeps the stronger one', () => {
    const v = view();
    v.players.bot.hand = [card('stronger', 'bot', { zone: 'hand', power: 4 }), card('adequate', 'bot', { zone: 'hand', power: 3 })];
    v.legalActions = [action('stronger', 'play'), action('adequate', 'play'), button('pass')];
    const cadetChoices = new Set();
    for (let round = 1; round <= 20; round++) {
        v.round = round;
        const decision = chooseAction(v, { difficulty: 'easy' });
        assert.ok(['stronger', 'adequate'].includes(decision.action.cardId));
        cadetChoices.add(decision.action.cardId);
        assert.equal(chooseAction(v, { difficulty: 'normal' }).action.cardId, 'stronger');
    }
    assert.deepEqual(cadetChoices, new Set(['stronger', 'adequate']));
});

test('Cadet decisions reproduce after serializing memory and the public observation', () => {
    const v = view();
    v.players.bot.ground = [card('attacker')];
    v.players.bot.hand = [card('reinforcement', 'bot', { zone: 'hand' })];
    v.legalActions = [action('attacker'), action('reinforcement', 'play'), button('claimInitiative')];
    const memory = {};
    for (let step = 0; step < 6; step++) {
        const restoredMemory = JSON.parse(JSON.stringify(memory));
        const restoredView = JSON.parse(JSON.stringify(v));
        const expected = chooseAction(v, { difficulty: 'easy', memory });
        const replayed = chooseAction(restoredView, { difficulty: 'easy', memory: restoredMemory });
        assert.deepEqual(JSON.parse(JSON.stringify(replayed)), JSON.parse(JSON.stringify(expected)));
        assert.ok(v.legalActions.some((candidate) => candidate.type === expected.action.type
            && candidate.cardId === expected.action.cardId && candidate.arg === expected.action.arg));
        if (step % 2) v.round++;
    }
});

test('difficulty names match the UI and legacy aliases remain supported', () => {
    const v = view();
    v.legalActions = [button('pass')];
    for (const [alias, difficulty, name] of [['Cadet', 'easy', 'Cadet'], ['Commander', 'normal', 'Commander'],
        ['Grand Admiral', 'hard', 'Grand Admiral'], ['knight', 'normal', 'Commander'], ['master', 'hard', 'Grand Admiral']]) {
        assert.equal(chooseAction(v, { difficulty: alias }).difficulty, difficulty);
        assert.equal(DIFFICULTIES[difficulty].name, name);
    }
});

test('sentinel blocks planned base lethal and is removed first', () => {
    const v = view();
    v.players.bot.ground = [card('attacker', 'bot', { power: 5 })];
    v.players.human.base.remainingHp = 3;
    v.players.human.ground = [card('sentinel', 'human', { keywords: [{ name: 'sentinel' }] })];
    v.legalActions = [action('attacker')];
    assert.equal(decide(v).memory.plan.targetId, 'sentinel');
});

test('saboteur can plan lethal through sentinel', () => {
    const v = view();
    v.players.bot.ground = [card('attacker', 'bot', { power: 5, keywords: [{ name: 'saboteur' }] })];
    v.players.human.base.remainingHp = 3;
    v.players.human.ground = [card('sentinel', 'human', { keywords: [{ name: 'sentinel' }] })];
    v.legalActions = [action('attacker')];
    assert.equal(decide(v).memory.plan.targetId, 'human-base');
});

test('defensive plays must actually prevent the lethal hit in the right arena', () => {
    const v = view();
    v.players.bot.base.remainingHp = 3;
    v.players.human.space = [card('fighter', 'human', { zone: 'spaceArena' })];
    v.players.bot.hand = [
        card('guard', 'bot', { zone: 'hand', arena: 'ground', sentinel: true, power: 6 }),
        card('escort', 'bot', { zone: 'hand', arena: 'space', sentinel: true, power: 1 }),
        card('reinforcement', 'bot', { zone: 'hand', power: 12, cost: 4, remainingHp: 9 })
    ];
    v.legalActions = v.players.bot.hand.map((unit) => action(unit.uuid, 'play'));
    for (const difficulty of difficulties) {
        assert.equal(chooseAction(v, { difficulty }).action.cardId, 'escort', difficulty);
    }
    v.players.human.space[0].keywords = ['saboteur'];
    assert.equal(decide(v).action.cardId, 'reinforcement', 'Saboteur would bypass either Sentinel.');
    v.players.human.space[0].keywords = ['overwhelm'];
    v.players.human.space[0].power = 7;
    assert.equal(decide(v).action.cardId, 'reinforcement', 'Overwhelm would deal lethal through the small escort.');
});

test('one Sentinel can stop two lethal attackers when a single trade cannot', () => {
    const v = view();
    v.players.bot.base.remainingHp = 3;
    v.players.bot.ground = [card('attacker', 'bot', { power: 4 })];
    v.players.bot.hand = [card('guard', 'bot', { zone: 'hand', sentinel: true })];
    v.players.human.ground = [card('first', 'human'), card('second', 'human')];
    v.legalActions = [action('attacker'), action('guard', 'play')];
    for (const difficulty of ['normal', 'hard']) {
        assert.equal(chooseAction(v, { difficulty }).action.cardId, 'guard');
    }
});

test('a combat trade should not open a lethal attack on the last friendly Sentinel’s lane', () => {
    const v = view();
    v.players.bot.base.remainingHp = 3;
    v.players.bot.ground = [card('last-guard', 'bot', { sentinel: true, remainingHp: 1 })];
    v.players.human.ground = [
        card('tempting-trade', 'human', { cost: 9, power: 9, remainingHp: 3, exhausted: true }),
        card('ready-unit', 'human', { power: 3, remainingHp: 6 })
    ];
    v.legalActions = [action('last-guard'), button('claimInitiative')];
    for (const difficulty of ['normal', 'hard']) {
        assert.equal(chooseAction(v, { difficulty }).memory.plan.targetId, 'human-base');
    }
    v.players.human.passed = true;
    assert.equal(decide(v).memory.plan.targetId, 'tempting-trade', 'The opponent cannot reply after claiming initiative.');
});

test('a small attacker opens a winning lane for the larger one and ignores unrelated pressure', () => {
    const v = view();
    v.players.bot.ground = [card('heavy', 'bot', { power: 7 }), card('scout')];
    v.players.bot.hand = [card('bomb', 'bot', { power: 12, cost: 4, zone: 'hand' })];
    v.players.human.ground = [card('gate', 'human', { sentinel: true, remainingHp: 3, power: 1, exhausted: true })];
    v.players.human.base.remainingHp = 7;
    v.legalActions = [action('heavy'), action('scout'), action('bomb', 'play')];
    for (const difficulty of ['normal', 'hard']) {
        const decision = chooseAction(v, { difficulty });
        assert.equal(decision.action.cardId, 'scout', difficulty);
        assert.equal(decision.memory.plan.targetId, 'gate');
    }
    v.players.human.ground.push(card('second-guard', 'human', { sentinel: true, remainingHp: 8 }));
    assert.equal(decide(v).action.cardId, 'bomb', 'A second Sentinel still protects the base.');
});

test('Grand Admiral attacks with the exposed unit first to survive every visible reply', () => {
    const v = view();
    v.players.bot.ground = [
        card('durable', 'bot', { power: 5, remainingHp: 7 }),
        card('exposed', 'bot', { power: 2, remainingHp: 2 })
    ];
    v.players.human.ground = [card('counter', 'human', { power: 2, remainingHp: 8 })];
    v.players.human.base.remainingHp = 7;
    v.legalActions = [action('durable'), action('exposed'), button('pass')];
    assert.equal(chooseAction(v, { difficulty: 'normal' }).action.cardId, 'durable');
    const before = structuredClone(v);
    const decision = decide(v);
    assert.equal(decision.action.cardId, 'exposed');
    assert.equal(decision.memory.plan.targetId, 'human-base');
    assert.equal(decision.memory.plan.steps, 2);
    assert.deepEqual(v, before);
    v.players.human.ground[0].power = 8;
    assert.equal(decide(v).memory.plan.steps, undefined, 'Either second attacker can now be removed.');
    v.players.human.passed = true;
    assert.equal(decide(v).memory.plan.steps, 2, 'The opponent has already finished the round.');
});

test('a three-action finish saves the heavy attacker while stripping a shield and removing a guard', () => {
    const v = view();
    v.players.bot.ground = [
        card('heavy', 'bot', { power: 8 }), card('scout', 'bot', { power: 1 }), card('support')
    ];
    v.players.bot.hand = [card('reinforcement', 'bot', { zone: 'hand', power: 9, cost: 4 })];
    v.players.human.base.remainingHp = 8;
    v.players.human.ground = [card('guard', 'human', {
        sentinel: true, power: 1, remainingHp: 3, exhausted: true, upgrades: [{ name: 'Shield' }]
    })];
    v.legalActions = [action('heavy'), action('scout'), action('support'), action('reinforcement', 'play')];
    assert.equal(chooseAction(v, { difficulty: 'normal' }).action.cardId, 'reinforcement');
    const decision = decide(v);
    assert.equal(decision.action.cardId, 'scout');
    assert.equal(decision.memory.plan.steps, 3);
    assert.equal(decision.memory.plan.targetId, 'guard');
    assert.match(decision.reason, /shield/);
    const targeting = structuredClone(v);
    targeting.prompt = { ...targeting.prompt, id: 'next', type: 'select', title: 'Choose attack target', attackerId: 'scout' };
    targeting.legalActions = [action('guard')];
    assert.equal(decide(targeting, decision.memory).action.cardId, 'guard');
    assert.equal(decision.memory.plan.steps, undefined);
    v.players.human.ground[0].upgrades.push({ name: 'Shield' });
    assert.equal(decide(v).action.cardId, 'reinforcement', 'Two shields cannot be removed in time.');
});

test('a removal event clears the route to the base, carrying the target through a restored decision', () => {
    const v = view();
    v.players.bot.ground = [card('attacker', 'bot', { power: 6 })];
    v.players.bot.hand = [card('removal', 'bot', { type: 'event', zone: 'hand', text: 'Deal 2 damage to a unit.' }),
        card('reinforcement', 'bot', { zone: 'hand', cost: 4, power: 12 })];
    v.players.human.ground = [
        card('guard', 'human', { sentinel: true, remainingHp: 2, exhausted: true }),
        card('decoy', 'human', { cost: 9, power: 8, remainingHp: 2, exhausted: true })
    ];
    v.players.human.base.remainingHp = 6;
    v.legalActions = [action('reinforcement', 'play'), action('attacker'), action('removal', 'play')];
    const decision = decide(v);
    assert.equal(decision.action.cardId, 'removal');
    assert.equal(decision.memory.plan.targetId, 'guard');
    const memory = JSON.parse(JSON.stringify(decision.memory));
    const restricted = JSON.parse(JSON.stringify(decision.memory));
    v.prompt = { ...v.prompt, id: 'target', type: 'select', title: 'Deal 2 damage to a unit', subtitle: 'removal' };
    v.legalActions = [action('decoy'), action('guard')];
    const restored = decide(v, memory);
    assert.equal(restored.action.cardId, 'guard');
    assert.equal(restored.memory.plan.steps, undefined);
    assert.deepEqual(JSON.parse(JSON.stringify(restored)), JSON.parse(JSON.stringify(decide(v, decision.memory))));
    v.legalActions = [action('decoy')];
    assert.equal(decide(v, restricted).action.cardId, 'decoy');
});

test('damage combinations use legal choices, adjusted costs and one shared pool of available resources', () => {
    const v = view();
    v.players.bot.hand = [
        card('a', 'bot', { zone: 'hand', type: 'event', text: 'Deal 2 damage to a base.', cost: 1 }),
        card('b', 'bot', { zone: 'hand', type: 'event', text: 'Deal 2 damage to a unit or base.', cost: 1 }),
        card('reinforcement', 'bot', { zone: 'hand', power: 12, cost: 3 })
    ];
    v.players.bot.readyResources = 3;
    v.players.human.base.remainingHp = 4;
    v.legalActions = v.players.bot.hand.map(c => action(c.uuid, 'play'));
    v.legalActions[0].abilities[0].cost = 2;
    v.legalActions[1].abilities[0].cost = 2;
    assert.equal(decide(v).action.cardId, 'reinforcement');
    v.players.bot.credits = [{}];
    const combo = decide(v);
    assert.equal(combo.memory.plan.steps, 2);
    assert.equal(combo.memory.plan.targetId, 'human-base');
    v.legalActions[0].abilities[0].targets = ['bot-base'];
    assert.equal(decide(v).action.cardId, 'reinforcement', 'A restricted event cannot target the enemy base.');
    v.legalActions.shift();
    assert.equal(decide(v).action.cardId, 'reinforcement', 'Unavailable hand cards cannot contribute.');
});

test('the planner uses only redacted observations, including for a three-action combination', () => {
    const v = view();
    v.players.bot.hand = [card('event', 'bot', { zone: 'hand', type: 'event', text: 'Deal 2 damage to a base.' })];
    v.players.bot.ground = [card('first'), card('second')];
    v.players.human.base.remainingHp = 8;
    v.legalActions = [action('event', 'play'), action('first'), action('second')];
    const expected = decide(v);
    assert.equal(expected.memory.plan.steps, 3);
    for (const [source, properties] of [
        [v, ['game', 'rng', 'seed']], [v.players.human, ['hand', 'resources', 'deck']], [v.players.bot, ['deck']]
    ]) {
        for (const key of properties) Object.defineProperty(source, key, { get() { throw new Error('Private field ' + key); } });
    }
    assert.deepEqual(decide(v), expected);
});

test('an enemy Restore or lethal counterattack disrupts an otherwise winning attack and damage event', () => {
    const v = view();
    v.players.bot.ground = [card('attacker', 'bot', { power: 3 })];
    v.players.bot.hand = [card('event', 'bot', { type: 'event', zone: 'hand', text: 'Deal 2 damage to a base.' })];
    v.players.human.base.remainingHp = 5;
    v.players.human.base.damage = 25;
    v.players.human.space = [card('medic', 'human', { zone: 'spaceArena', keywords: ['restore 1'] })];
    v.legalActions = [action('attacker'), action('event', 'play')];
    assert.equal(decide(v).memory.plan.steps, undefined);
    v.players.human.space[0].keywords = [];
    assert.equal(decide(v).memory.plan.steps, 2);
    v.players.bot.base.remainingHp = 2;
    assert.equal(decide(v).memory.plan.steps, undefined);
});

test('damage to a friendly base and healing text are never mistaken for a finishing event by the planner', () => {
    const v = view();
    v.players.human.base.remainingHp = 2;
    v.players.bot.hand = [
        card('self', 'bot', { zone: 'hand', type: 'event', text: 'Deal 2 damage to your base. Draw 2 cards.' }),
        card('heal', 'bot', { zone: 'hand', type: 'event', text: 'Deal 3 damage to a unit. Heal 3 damage from your base.' }),
        card('reinforcement', 'bot', { zone: 'hand', power: 10 })
    ];
    v.legalActions = v.players.bot.hand.map(c => action(c.uuid, 'play'));
    assert.equal(decide(v).action.cardId, 'reinforcement');
    v.players.bot.base.remainingHp = 2;
    v.legalActions = [action('self', 'play'), button('pass')];
    assert.equal(decide(v).action.arg, 'pass');
});

test('Grand Admiral uses damage to prevent lethal pressure before developing a more valuable unit', () => {
    const v = view();
    v.players.bot.base.remainingHp = 5;
    v.players.bot.hand = [card('event', 'bot', { zone: 'hand', type: 'event', text: 'Deal 2 damage to a unit.' }),
        card('reinforcement', 'bot', { zone: 'hand', power: 12 })];
    v.players.human.ground = [
        card('threat', 'human', { power: 3, remainingHp: 2 }),
        card('other', 'human', { power: 2, remainingHp: 5 }),
        card('decoy', 'human', { power: 9, cost: 9, remainingHp: 2, exhausted: true })
    ];
    v.legalActions = [action('event', 'play'), action('reinforcement', 'play')];
    const decision = decide(v);
    assert.equal(decision.action.cardId, 'event');
    v.prompt = { ...v.prompt, id: 'target', type: 'select', title: 'Deal 2 damage to a unit.' };
    v.legalActions = v.players.human.ground.map(c => action(c.uuid));
    assert.equal(decide(v, decision.memory).action.cardId, 'threat');
});

test('Restore can save the base from a lethal reply even across arenas', () => {
    const v = view();
    v.players.bot.base.remainingHp = 3;
    v.players.bot.base.damage = 27;
    v.players.bot.ground = [card('medic', 'bot', { keywords: ['restore 1'], power: 1 })];
    v.players.bot.hand = [card('reinforcement', 'bot', { zone: 'hand', power: 10 })];
    v.players.human.space = [card('threat', 'human', { zone: 'spaceArena' })];
    v.legalActions = [action('reinforcement', 'play'), action('medic')];
    assert.equal(decide(v).action.cardId, 'medic');
    v.players.human.passed = true;
    assert.equal(decide(v).action.cardId, 'reinforcement');
});

test('damage picks a kill over wasting the hit on a shield or wounding a big unit', () => {
    const v = view();
    v.players.human.ground = [
        card('shielded', 'human', { remainingHp: 1, power: 8, upgrades: [{ name: 'Shield' }] }),
        card('expensive', 'human', { cost: 9, power: 8, remainingHp: 9 }),
        card('vulnerable', 'human', { power: 2, remainingHp: 2 })
    ];
    v.prompt = { ...v.prompt, type: 'select', title: 'Deal 2 damage to a unit or base' };
    v.legalActions = [action('shielded'), action('expensive'), action('vulnerable'), action('human-base')];
    for (const difficulty of difficulties) {
        v.players.human.base.remainingHp = 3;
        assert.equal(chooseAction(v, { difficulty }).action.cardId, 'vulnerable');
        v.players.human.base.remainingHp = 2;
        assert.equal(chooseAction(v, { difficulty }).action.cardId, 'human-base');
    }
});

test('a suicidal optional Ambush can be declined, but a profitable legal trade is accepted', () => {
    const v = view();
    const ambusher = card('ambusher', 'bot', { exhausted: true, remainingHp: 1 });
    v.players.bot.ground = [ambusher];
    v.players.human.ground = [
        card('guard', 'human', { power: 5, sentinel: true, remainingHp: 9 }),
        card('blocked', 'human', { power: 0, remainingHp: 1 })
    ];
    v.prompt = { ...v.prompt, type: 'optionalTrigger', ability: { label: 'Ambush', optional: true, sourceCard: ambusher } };
    v.legalActions = [button('trigger'), button('pass')];
    assert.equal(decide(v).action.arg, 'pass');
    v.players.human.ground[0].sentinel = false;
    assert.equal(decide(v).action.arg, 'trigger');
});

test('a ready-resource choice helps our own side instead of the opponent', () => {
    const v = view();
    v.prompt = { ...v.prompt, type: 'select', title: 'Select one' };
    v.legalActions = [button('enemy', 'Ready an enemy resource'), button('friendly', 'Ready a friendly resource')];
    for (const difficulty of difficulties) assert.equal(chooseAction(v, { difficulty }).action.arg, 'friendly');
});

test('mulligans a hand without early units', () => {
    const v = view();
    v.prompt.title = 'Choose whether to mulligan or keep your hand';
    v.players.bot.hand = Array.from({ length: 6 }, (_, i) => card(`hand${i}`, 'bot', { zone: 'hand', cost: 6 }));
    v.legalActions = [button('keep'), button('mulligan')];
    assert.equal(decide(v).action.arg, 'mulligan');
});

test('resources expensive redundancy and preserves an early unit', () => {
    const v = view();
    v.players.bot.resourceCount = 0;
    v.players.bot.hand = [card('cheap', 'bot', { zone: 'hand', cost: 2 }), card('expensive', 'bot', { zone: 'hand', cost: 8 })];
    v.prompt = { ...v.prompt, title: 'Select 2 cards to resource', type: 'resource' };
    v.legalActions = [action('cheap'), action('expensive')];
    assert.equal(decide(v).action.cardId, 'expensive');
});

test('confirms resources without deselecting an already selected card', () => {
    const v = view();
    v.players.bot.hand = [card('chosen', 'bot', { zone: 'hand' })];
    v.prompt = { ...v.prompt, title: 'Select 1 card to resource', type: 'resource', selectedCardIds: ['chosen'] };
    v.legalActions = [action('chosen'), button('done', 'Confirm Resources')];
    assert.equal(decide(v).action.arg, 'done');
});

test('skips late optional resources when preserving a small hand', () => {
    const v = view();
    v.players.bot.resourceCount = 9;
    v.players.bot.hand = [card('valuable', 'bot', { zone: 'hand' })];
    v.prompt = { ...v.prompt, title: 'Select between 0 and 1 cards to resource', type: 'resource' };
    v.legalActions = [action('valuable'), button('done', 'Skip Resourcing')];
    assert.equal(decide(v).action.arg, 'done');
});

test('indirect damage uses only legal targets, respects unit HP and protects lethal base', () => {
    const v = view();
    v.players.bot.base.remainingHp = 2;
    v.players.bot.ground = [card('unit', 'bot', { remainingHp: 3 })];
    v.prompt = { ...v.prompt, type: 'distributeAmongTargets', selectableCardIds: ['bot-base', 'unit'],
        distribution: { type: 'distributeIndirectDamage', amount: 3, isIndirectDamage: true } };
    v.legalActions = [{ type: 'stateful', promptId: 'prompt', label: 'Distribute' }];
    for (const difficulty of difficulties) {
        const allocations = chooseAction(v, { difficulty }).action.result.valueDistribution;
        assert.equal(allocations.reduce((a, x) => a + x.amount, 0), 3);
        assert.ok(allocations.every((x) => x.uuid === 'bot-base' ? x.amount < 2 : x.uuid === 'unit' && x.amount <= 3), difficulty);
    }
});

test('damage distribution concentrates lethal on a base and respects maxTargets', () => {
    const v = view();
    v.players.human.base.remainingHp = 3;
    v.players.human.ground = [card('unit', 'human')];
    v.prompt = { ...v.prompt, type: 'distributeAmongTargets', selectableCardIds: ['human-base', 'unit'],
        distribution: { type: 'distributeDamage', amount: 3, maxTargets: 1 } };
    v.legalActions = [{ type: 'stateful', promptId: 'prompt' }];
    for (const difficulty of difficulties) {
        assert.deepEqual(chooseAction(v, { difficulty }).action.result.valueDistribution, [{ uuid: 'human-base', amount: 3 }], difficulty);
    }
});

test('healing fills exact mandatory amount even above damage', () => {
    const v = view();
    v.players.bot.base.damage = 1;
    v.prompt = { ...v.prompt, type: 'distributeAmongTargets', selectableCardIds: ['bot-base'],
        distribution: { type: 'distributeHealing', amount: 3 } };
    v.legalActions = [{ type: 'stateful', promptId: 'prompt' }];
    for (const difficulty of difficulties) {
        assert.deepEqual(chooseAction(v, { difficulty }).action.result.valueDistribution, [{ uuid: 'bot-base', amount: 3 }], difficulty);
    }
});

test('continues useful multiple selection and then confirms without toggling', () => {
    const v = view();
    v.players.bot.ground = [card('first'), card('second')];
    v.prompt = { ...v.prompt, type: 'select', title: 'Give shields to friendly units', selectMode: 'multiple', selectedCardIds: ['first'] };
    v.legalActions = [action('first'), action('second'), button('done')];
    assert.equal(decide(v).action.cardId, 'second');
    v.prompt.selectedCardIds.push('second');
    assert.equal(decide(v).action.arg, 'done');
});

test('handles card display and per-card menu commands with provided IDs', () => {
    const v = view();
    v.prompt = { ...v.prompt, type: 'displayCards', title: 'Choose a card to draw',
        displayCards: [card('reveal', 'bot', { selectionState: 'selectable', cardUuid: 'reveal', zone: 'deck' })] };
    v.legalActions = [{ type: 'perCard', cardId: 'reveal', arg: 'top', label: 'Put on top', promptId: 'prompt' },
        { type: 'perCard', cardId: 'reveal', arg: 'bottom', label: 'Put on bottom', promptId: 'prompt' }];
    assert.equal(decide(v).action.arg, 'top');
});

test('number and dropdown choices are always members of legalActions', () => {
    const v = view();
    v.prompt = { ...v.prompt, type: 'number', number: { min: 1, max: 3 }, title: 'Choose a number' };
    v.legalActions = [button('1'), button('2'), button('3')];
    assert.equal(decide(v).action.arg, '3');
    v.prompt.title = 'Pay resources';
    assert.equal(decide(v).action.arg, '1');
    v.prompt = { ...v.prompt, number: null, dropdown: ['Aggression', 'Cunning'] };
    v.legalActions = [button('Aggression'), button('Cunning')];
    assert.ok(v.legalActions.some((a) => a.arg === decide(v).action.arg));
});

test('never reads opponent hand/resources/deck or own hidden deck', () => {
    const v = view();
    v.players.bot.ground = [card('attacker')];
    v.legalActions = [action('attacker'), button('pass')];
    const forbid = (target, property) => Object.defineProperty(target, property, { get() { throw new Error(`Private ${property} was accessed`); } });
    for (const field of ['hand', 'resources', 'deck', 'drawDeck']) forbid(v.players.human, field);
    for (const field of ['deck', 'drawDeck']) forbid(v.players.bot, field);
    for (const difficulty of difficulties) assert.doesNotThrow(() => chooseAction(v, { difficulty }));
    const safe = observe(v);
    assert.equal('hand' in safe.enemy, false);
    assert.equal('resources' in safe.enemy, false);
    assert.equal('deck' in safe.me, false);
});

test('different opponent hidden identities and deck order cannot change a decision', () => {
    const v = view();
    v.players.bot.ground = [card('attacker')];
    v.legalActions = [action('attacker'), button('claimInitiative')];
    const before = difficulties.map((difficulty) => chooseAction(v, { difficulty }));
    v.players.human.hand = [card('secret-removal', 'human', { power: 1000 })];
    v.players.human.deck = [card('secret-top', 'human')];
    v.players.bot.deck = [card('unknown-top', 'bot')];
    for (const [index, difficulty] of difficulties.entries()) {
        const after = chooseAction(v, { difficulty });
        assert.deepEqual(before[index].action, after.action, difficulty);
        assert.equal(before[index].reason, after.reason, difficulty);
        assert.equal(before[index].score, after.score, difficulty);
    }
});

test('works from either player seat and yields when no legal prompt is present', () => {
    const v = view();
    v.viewerId = 'human';
    v.players.human.ground = [card('human-attacker', 'human', { power: 5 })];
    v.players.bot.base.remainingHp = 4;
    v.legalActions = [action('human-attacker')];
    assert.equal(decide(v).memory.plan.targetId, 'bot-base');
    v.legalActions = [];
    assert.equal(decide(v).action, null);
});

test('repeated unchanged menu prompts choose a different legal option instead of looping', () => {
    const v = view();
    v.prompt = { ...v.prompt, type: 'select', title: 'Choose ability', buttons: [] };
    v.legalActions = [button('one', 'Draw'), button('two', 'Gain experience')];
    const memory = {};
    const first = decide(v, memory).action.arg;
    const second = decide(v, memory).action.arg;
    assert.notEqual(first, second);
});

test('avoids repeated no-op abilities across new prompt IDs', () => {
    const v = view();
    v.players.bot.leaders = [card('leader', 'bot', { type: 'leader', zone: 'base' })];
    v.legalActions = [action('leader', 'action'), button('pass')];
    const memory = {};
    assert.equal(decide(v, memory).action.cardId, 'leader');
    v.prompt = { ...v.prompt, id: 'nested', title: 'Choose a unit', type: 'select' };
    v.legalActions = [button('done')];
    decide(v, memory);
    v.prompt = { ...v.prompt, id: 'new-action', title: 'Choose an action', type: 'actionWindow' };
    v.legalActions = [action('leader', 'action'), button('pass')];
    assert.equal(decide(v, memory).action.arg, 'pass');
});

test('a no-effect warning overrides a presumed winning play until the board changes', () => {
    const v = view();
    v.players.human.base.remainingHp = 1;
    v.players.bot.hand = [card('event', 'bot', { type: 'event', zone: 'hand', text: 'Deal 1 damage to a base.' })];
    v.legalActions = [action('event', 'play'), button('claimInitiative')];
    const memory = {};
    assert.equal(decide(v, memory).action.cardId, 'event');
    const warning = {
        ...v, prompt: { id: 'warning', type: 'select', title: 'Playing Event will have no effect due to an ongoing effect of Blank. Are you sure you want to play it?' },
        legalActions: [button('yes', 'Play anyway'), button('no', 'Cancel')]
    };
    assert.equal(decide(warning, memory).action.label, 'Cancel');
    v.prompt.id = 'next';
    assert.equal(decide(v, memory).action.arg, 'claimInitiative');
    v.round++;
    v.prompt.id = 'new-round';
    assert.equal(decide(v, memory).action.cardId, 'event');
});

test('does not activate play-from-hand ability when only target is unaffordable', () => {
    const v = view();
    v.players.bot.leaders = [card('jabba', 'bot', { type: 'leader', zone: 'base' })];
    v.players.bot.hand = [card('sarlacc', 'bot', { zone: 'hand', cost: 9, traits: ['underworld'] })];
    const playAbility = action('jabba', 'action');
    playAbility.abilities[0].title = 'Play an {trait:underworld} unit unit from your hand';
    v.legalActions = [playAbility, button('pass')];
    assert.equal(decide(v).action.arg, 'pass');
});

test('infers generic target prompt intent from the public source card', () => {
    const v = view();
    v.players.bot.ground = [card('friendly', 'bot', { cost: 8, power: 8, hp: 8, remainingHp: 8 })];
    v.players.human.ground = [card('enemy', 'human')];
    v.players.bot.discard = [card('event', 'bot', { zone: 'discard', type: 'event', name: 'Open Fire', text: 'Deal 4 damage to a unit.' })];
    v.prompt = { ...v.prompt, type: 'select', title: 'Choose a unit', subtitle: 'Open Fire' };
    v.legalActions = [action('friendly'), action('enemy')];
    for (const difficulty of difficulties) {
        assert.equal(chooseAction(v, { difficulty, memory: { plan: { cardId: 'event', ability: { type: 'play', title: 'Play Open Fire' } } } }).action.cardId, 'enemy', difficulty);
    }
});

test('mandatory sacrifice minimizes friendly unit value', () => {
    const v = view();
    v.players.bot.ground = [card('valuable', 'bot', { cost: 8, power: 8, hp: 8, remainingHp: 8 }), card('token', 'bot', { cost: 0, power: 1, hp: 1, remainingHp: 1 })];
    v.prompt = { ...v.prompt, type: 'select', title: 'Defeat a friendly unit' };
    v.legalActions = [action('valuable'), action('token')];
    assert.equal(decide(v).action.cardId, 'token');
});

test('gives Advantage to a friendly unit even after previous attack context', () => {
    const v = view();
    v.players.bot.ground = [card('attacker', 'bot', { text: 'On Attack: Deal 1 damage.' })];
    v.players.human.ground = [card('enemy-sentinel', 'human', { keywords: [{ name: 'sentinel' }] })];
    v.prompt = { ...v.prompt, type: 'select', title: 'Give an Advantage token to a unit', subtitle: 'Regroup Phase' };
    v.legalActions = [action('attacker'), action('enemy-sentinel')];
    for (const difficulty of difficulties) {
        const memory = { plan: { cardId: 'attacker', ability: { type: 'attack', title: 'Attack' } } };
        assert.equal(chooseAction(v, { difficulty, memory }).action.cardId, 'attacker', difficulty);
    }
});
