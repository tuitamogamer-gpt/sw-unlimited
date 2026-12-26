'use strict';

// Adapter only: every game rule and card resolution is delegated to the MIT-licensed
// Forceteki engine. Never expose the Game object across the HTTP or bot boundary.
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID, createHash } = require('node:crypto');
const { publicPresentationCard } = require('./public-presentation.cjs');
const ROOT = path.resolve(__dirname, '../vendor/forceteki');
const CARD_IMAGES = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../data/card-images.json'), 'utf8'));
const CARD_BACK_IMAGES = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../data/card-back-images.json'), 'utf8'));
let runtimePromise;

class ActionError extends Error {
    constructor(message, code = 'ILLEGAL_ACTION') { super(message); this.name = 'ActionError'; this.code = code; this.status = 409; }
}

async function runtime() {
    if (!runtimePromise) runtimePromise = (async () => {
        if (!fs.existsSync(path.join(ROOT, 'build/server/game/core/Game.js'))) {
            throw new Error('Forceteki is not built. Run npm run engine:setup.');
        }
        // Literal paths also let the deployment bundler trace engine dependencies.
        const { Game } = require('../vendor/forceteki/build/server/game/core/Game.js');
        const { Deck } = require('../vendor/forceteki/build/server/utils/deck/Deck.js');
        const { LocalFolderCardDataGetter } = require('../vendor/forceteki/build/server/utils/cardData/LocalFolderCardDataGetter.js');
        const { getUserWithDefaultsSet } = require('../vendor/forceteki/build/server/Settings.js');
        const { Card } = require('../vendor/forceteki/build/server/game/core/card/Card.js');
        const HandlerMenuMultipleSelectionPrompt = require('../vendor/forceteki/build/server/game/core/gameSteps/prompts/HandlerMenuMultipleSelectionPrompt.js');
        const { cards, overrideNotImplementedCards } = require('../vendor/forceteki/build/server/game/cards/Index.js');
        const getter = await LocalFolderCardDataGetter.createAsync(path.join(ROOT, 'test/json'));
        // Card definitions are immutable input. Cache the JSON, returning a fresh
        // copy to the engine; replay must not issue hundreds of filesystem reads.
        const cardDefinitions = new Map();
        getter.getCardInternalAsync = async (relativePath) => {
            if (!cardDefinitions.has(relativePath)) {
                cardDefinitions.set(relativePath, JSON.parse(fs.readFileSync(path.join(ROOT, 'test/json', relativePath), 'utf8')));
            }
            return structuredClone(cardDefinitions.get(relativePath));
        };
        return { Game, Deck, getter, getUserWithDefaultsSet, Card, cards, overrideNotImplementedCards, HandlerMenuMultipleSelectionPrompt };
    })();
    return runtimePromise;
}

function setCode(setId) {
    return setId && setId.number != null ? `${String(setId.set).toUpperCase()}_${String(setId.number).padStart(3, '0')}` : null;
}

function catalogCard(data) {
    const code = setCode(data.setId);
    return {
        id: data.id, code, name: data.title, subtitle: data.subtitle || '',
        image: CARD_IMAGES[code] || null,
        backImage: CARD_BACK_IMAGES[code] || null,
        cost: data.cost ?? null, power: data.power ?? null, hp: data.hp ?? null,
        upgradePower: data.upgradePower ?? null, upgradeHp: data.upgradeHp ?? null,
        text: data.text || '', pilotText: data.pilotText || '', deployText: data.deployBox || '', epicAction: data.epicAction || '',
        types: data.types, type: data.types?.join(' '), aspects: data.aspects || [],
        traits: data.traits || [], keywords: data.keywords || [], arena: data.arena,
        unique: !!data.unique, internalName: data.internalName,
    };
}

async function loadCard(code) {
    const { getter } = await runtime();
    const data = await getter.getCardBySetCodeAsync(code);
    return { ...catalogCard(data), code, image: CARD_IMAGES[code] || CARD_IMAGES[setCode(data.setId)] || null,
        backImage: CARD_BACK_IMAGES[code] || CARD_BACK_IMAGES[setCode(data.setId)] || null };
}

// Scoped real timers allow the host to release a session deterministically.
class SessionScheduler {
    tasks = new Set();
    error = null;
    now() { return Date.now(); }
    currentDate() { return new Date(); }
    schedule(callback, ms, repeat) {
        let handle;
        const guarded = () => {
            if (!repeat) this.tasks.delete(handle);
            try { Promise.resolve(callback()).catch((error) => { this.error = error; }); }
            catch (error) { this.error = error; }
        };
        handle = (repeat ? setInterval : setTimeout)(guarded, Math.max(1, ms));
        handle.unref?.();
        this.tasks.add(handle);
        return { cancel: () => { clearTimeout(handle); clearInterval(handle); this.tasks.delete(handle); } };
    }
    setTimeout(callback, ms) { return this.schedule(callback, ms, false); }
    setInterval(callback, ms) { return this.schedule(callback, ms, true); }
    close() { for (const task of this.tasks) { clearTimeout(task); clearInterval(task); } this.tasks.clear(); }
}

function plainMessage(value) {
    if (value == null) return '';
    if (typeof value !== 'object') return String(value);
    if (Array.isArray(value)) return value.map(plainMessage).join('');
    if (value.alert) return plainMessage(value.alert.message);
    return value.name || value.title || plainMessage(value.message);
}

async function normalizeDeckRecipe(deck, { allowUnsupported = false } = {}) {
    const { getter, Card, cards, overrideNotImplementedCards } = await runtime();
    const invalid = (message) => { throw new ActionError(message, 'INVALID_DECK'); };
    if (!deck || !deck.leader?.id || !deck.base?.id || !Array.isArray(deck.deck)) invalid('A leader, base, and main deck are required.');
    if (deck.secondleader != null || deck.secondLeader != null) invalid('Solo 1v1 decks require exactly one leader.');
    if (deck.sideboard != null && !Array.isArray(deck.sideboard)) invalid('The sideboard must be a card list.');
    const limited = ['Draft', 'Sealed'].includes(deck.format);
    if (limited) {
        if (!Array.isArray(deck.pool) || deck.pool.length > 200 || deck.sideboard?.length) invalid('A limited game requires a pool and no sideboard.');
        const available = new Map();
        let size = 0;
        for (const row of deck.pool) {
            const identity = getter.setCodeMap.get(row?.id);
            if (!identity || !Number.isSafeInteger(row.count) || row.count < 1 || (size += row.count) > 200) invalid('Invalid limited pool.');
            available.set(identity, (available.get(identity) || 0) + row.count);
        }
        for (const row of [deck.leader, deck.base, ...deck.deck]) {
            const identity = getter.setCodeMap.get(row?.id);
            const count = row?.count ?? 1;
            if (!Number.isSafeInteger(count) || count < 1 || (available.get(identity) || 0) < count) invalid('Only cards from this limited pool can be used.');
            available.set(identity, available.get(identity) - count);
        }
    }
    const identities = new Map();
    const totals = new Map();
    async function resolve(entry, slot) {
        if (!entry || typeof entry.id !== 'string') invalid('Every card must have a set-and-number ID.');
        const match = entry.id.trim().toUpperCase().match(/^([A-Z0-9]+)_(\d+)$/);
        const code = match ? `${match[1]}_${match[2].padStart(3, '0')}` : null;
        const identity = code && getter.setCodeMap.get(code);
        if (!identity) invalid(`Unknown card ID: ${entry.id}.`);
        const data = await getter.getCardBySetCodeAsync(code);
        const validType = !data.types.includes('token') && (slot === 'leader' ? data.types.includes('leader')
            : slot === 'base' ? data.types.includes('base')
            : data.types.some((type) => ['unit', 'event', 'upgrade'].includes(type)) && !data.types.includes('leader'));
        if (!validType) invalid(`${data.title} cannot be used in the ${slot === 'main' ? 'main deck or sideboard' : slot} slot.`);
        // Upstream preview fixtures can have scripts but only mock printed data.
        // Such fixtures are not complete, verifiable cards for a custom deck.
        if (!/^\d{10}$/.test(data.id) || /mock ability text/i.test([data.text, data.pilotText, data.deployBox, data.epicAction].join(' '))) {
            invalid(`${data.title} has incomplete preview data and is not available for play.`);
        }
        const implemented = !overrideNotImplementedCards.has(data.id) && (cards.has(data.id) || !Card.checkHasNonKeywordAbilityText(data));
        if (!allowUnsupported && !implemented) throw new ActionError(`${data.title} is not fully scripted in this engine.`, 'UNSUPPORTED_CARDS');
        if (!identities.has(identity)) identities.set(identity, { code, data });
        return { identity, ...identities.get(identity) };
    }
    async function slot(entry, name) {
        if (entry.count !== undefined && entry.count !== 1) invalid(`The ${name} slot must contain exactly one card.`);
        const card = await resolve(entry, name);
        return { id: card.code, count: 1, data: card.data };
    }
    const leader = await slot(deck.leader, 'leader');
    const base = await slot(deck.base, 'base');
    async function cardList(entries) {
        const aggregated = new Map();
        for (const entry of entries) {
            if (!entry || !Number.isSafeInteger(entry.count) || entry.count < 1) invalid('Card quantities must be positive whole numbers.');
            const card = await resolve(entry, 'main');
            const combined = (totals.get(card.identity) || 0) + entry.count;
            // These construction exceptions mirror the pinned native
            // DeckValidator. Count all reprints across main deck and sideboard.
            const maxCopies = card.data.id === '2177194044' ? 15 : 3;
            if (!limited && combined > maxCopies) invalid(`${card.data.title} allows at most ${maxCopies} copies across the main deck and sideboard; received ${combined}.`);
            totals.set(card.identity, combined);
            aggregated.set(card.code, (aggregated.get(card.code) || 0) + entry.count);
        }
        return [...aggregated].map(([id, count]) => ({ id, count }));
    }
    const main = await cardList(deck.deck);
    const sideboard = await cardList(deck.sideboard || []);
    const minimum = limited ? 30 : 50 + ({ '4301437393': -5, '4028826022': 10 }[base.data.id] || 0);
    const size = main.reduce((sum, card) => sum + card.count, 0);
    if (size < minimum) invalid(`${base.data.title} requires at least ${minimum} main-deck cards; received ${size}.`);
    return {
        ...(typeof deck.id === 'string' ? { id: deck.id } : {}),
        ...(typeof deck.name === 'string' ? { name: deck.name } : {}),
        metadata: { name: typeof deck.metadata?.name === 'string' ? deck.metadata.name : typeof deck.name === 'string' ? deck.name : 'Custom deck' },
        leader: { id: leader.id, count: 1 }, base: { id: base.id, count: 1 }, deck: main, sideboard,
    };
}

async function makeSession({ playerDeck, botDeck, seed = randomUUID(), difficulty = 'tactical', allowUnsupported = false, id = randomUUID() }) {
    const { Game, Deck, getter, getUserWithDefaultsSet, HandlerMenuMultipleSelectionPrompt } = await runtime();
    const scheduler = new SessionScheduler();
    let version = 0;
    let closed = false;
    let engineError = null;
    const router = {
        id,
        handleError(_game, error) { engineError = error; throw error; },
        handleSerializationFailure(_game, error) { engineError = error; throw error; },
        handleGameEnd() {},
        sendGameState() {},
        handleUndoGameEnd() {},
    };
    const game = new Game({
        id, owner: 'human', allowSpectators: false, format: 'premier',
        players: [getUserWithDefaultsSet({ id: 'human', username: 'Player', settings: { optionSettings: { autoSingleTarget: false } } }),
            getUserWithDefaultsSet({ id: 'bot', username: 'AI', settings: { optionSettings: { autoSingleTarget: false } } })],
        cardDataGetter: getter, scheduler, pushUpdate() {}, userTimeoutDisconnect() {},
        useActionTimer: false, undoMode: 'disabled',
    }, { router });
    game.setRandomSeed(String(seed));
    try {
        game.selectDeck('human', new Deck(await normalizeDeckRecipe(playerDeck, { allowUnsupported }), getter));
        game.selectDeck('bot', new Deck(await normalizeDeckRecipe(botDeck, { allowUnsupported }), getter));
        await game.initialiseAsync();
    } catch (error) { scheduler.close(); throw error; }

    const unsupported = [...new Map(game.allCards.filter((card) => !card.isImplemented).map((card) => [card.cardData.id, catalogCard(card.cardData)])).values()];
    if (unsupported.length && !allowUnsupported) {
        scheduler.close();
        throw new ActionError(`Cards are not fully scripted in this engine: ${unsupported.map((card) => card.name).join(', ')}`, 'UNSUPPORTED_CARDS');
    }

    // Engine object IDs depend on asynchronous deck construction. Keep stable
    // public references based on the ordered physical-card list instead. Tokens
    // receive a new reference the first time an action leaves them in the game;
    // retain removed references so bot memory and logs remain stable too.
    const publicCardIds = new Map();
    const engineCardIds = new Map();
    function refreshCardIds() {
        for (const card of game.allCards) if (!publicCardIds.has(card.uuid)) {
            // The seed is private: an opaque identifier must not reveal the
            // deck-list position (and identity) of a selectable facedown card.
            const opaqueId = createHash('sha256').update(`${seed}:${id}:${publicCardIds.size}`).digest('hex').slice(0, 24);
            const reference = `swucard_${opaqueId}`;
            publicCardIds.set(card.uuid, reference);
            engineCardIds.set(reference, card.uuid);
        }
    }
    function translateIds(value, mapping, outward) {
        if (typeof value === 'string') return value.replace(outward ? /\b[A-Za-z][A-Za-z0-9]*_\d+\b/g : /\bswucard_[a-f0-9]{24}\b/g,
            (reference) => mapping.get(reference) || reference);
        if (Array.isArray(value)) return value.map((item) => translateIds(item, mapping, outward));
        if (!value || typeof value !== 'object') return value;
        return Object.fromEntries(Object.entries(value).map(([key, item]) =>
            [translateIds(key, mapping, outward), translateIds(item, mapping, outward)]));
    }
    refreshCardIds();
    const promptIds = { human: new Map(), bot: new Map() };
    function publicPromptId(playerId) {
        // A prompt must retain its identity while cards are being selected.
        // Refresh both seats in fixed order so observations by either caller
        // produce the same prompt epochs during a subsequent replay.
        for (const player of game.getPlayers()) {
            const uuid = player.promptState.getState().promptUuid;
            if (uuid && !promptIds[player.id].has(uuid)) promptIds[player.id].set(uuid, promptIds[player.id].size);
        }
        const uuid = game.getPlayerById(playerId).promptState.getState().promptUuid;
        return uuid ? `${id}:${playerId}:${promptIds[playerId].get(uuid)}` : null;
    }

    function checkSession(playerId) {
        if (closed) throw new ActionError('This game session is closed.', 'SESSION_CLOSED');
        if (engineError || scheduler.error) throw engineError || scheduler.error;
        if (!['human', 'bot'].includes(playerId)) throw new ActionError('Unknown player.', 'INVALID_PLAYER');
        return game.getPlayerById(playerId);
    }

    function summarizeCard(card, viewer, forceVisible = false, depth = 0) {
        const summary = card.getSummary(viewer, forceVisible);
        if (!summary.id) return { hidden: true, ownerId: summary.ownerId, controllerId: summary.controllerId, zone: summary.zone, exhausted: summary.exhausted };
        const data = card.cardData;
        const deployedLeader = data.types.includes('leader') && (card.deployed === true || summary.type !== 'leader');
        const backImage = CARD_BACK_IMAGES[setCode(data.setId)] || null;
        const result = {
            ...catalogCard(data), ...summary,
            hidden: false, subtitle: card.subtitle || '',
            // Pilot units attached as upgrades have no enabled damage property.
            damage: summary.damage ?? 0,
            exhausted: !!summary.exhausted,
            keywords: card.keywords.map((keyword) => ({ name: keyword.name, value: keyword.value, cost: keyword.cost })),
            traits: [...card.traits], text: data.text || '', deployText: data.deployBox || '', epicAction: data.epicAction || '',
            upgrades: [], captured: [],
        };
        result.frontImage = CARD_IMAGES[setCode(data.setId)] || null;
        result.backImage = backImage;
        result.deployed = deployedLeader;
        result.frontText = data.text || '';
        if (deployedLeader) result.text = data.deployBox || data.text || '';
        // A unit played with Piloting uses its attached ability text. Keep the
        // original unit text available in frontText for the card inspector.
        if (card.isUpgrade?.() && data.pilotText) result.text = data.pilotText;
        if (deployedLeader && backImage) result.image = backImage;
        if (typeof result.hp === 'number') result.remainingHp = result.hp - result.damage;
        const inPlayUnit = card.isUnit?.() && card.isInPlay?.();
        if (depth < 2 && (inPlayUnit || card.isBase?.())) {
            if (inPlayUnit) {
                result.attacking = card.isAttacking();
                result.attackPower = card.getPower() + (result.attacking ? 0 : card.getNumericKeywordTotal('raid'));
            }
            // Fortify upgrades and cards captured by a base need the same
            // inspectable public attachment tree as arena units.
            result.upgrades = (card.upgrades || []).map((upgrade) => summarizeCard(upgrade, viewer, false, depth + 1));
            result.captured = (card.capturedUnits || []).map((unit) => summarizeCard(unit, viewer, false, depth + 1));
        }
        return result;
    }

    // Presentation history must come from successful public plays, not changes
    // to a hidden hand or arena (which can also be resources, captures, tokens,
    // or control changes). Keep printed snapshots so later moves into hidden
    // zones cannot add private state to an earlier, already public reveal.
    const publicPlayEvents = [];
    const publicDamageEvents = [];
    let publicPlaySequence = 0;
    let publicDamageSequence = 0;
    let presentationOrder = 0;
    const publicAttackIds = new Map();
    function recordPublicPlay(kind, event) {
        const playerId = event.player?.id || event.context?.player?.id;
        if (!event.isResolved || !event.card?.cardData || !['human', 'bot'].includes(playerId)) return;
        const data = event.card.cardData;
        const printed = catalogCard(data);
        const deployed = kind === 'deploy';
        const sequence = ++publicPlaySequence;
        publicPlayEvents.push({
            id: `${id}:public-play:${sequence}`, sequence, order: ++presentationOrder, playerId, kind,
            card: JSON.parse(JSON.stringify({
                ...printed, uuid: event.card.uuid, hidden: false, zone: event.card.zoneName,
                frontImage: printed.image, frontText: data.text || '', deployed,
                image: deployed && printed.backImage ? printed.backImage : printed.image,
                text: deployed ? data.deployBox || data.text || '' : data.text || '',
            })),
        });
        if (publicPlayEvents.length > 200) publicPlayEvents.shift();
    }
    game.on('onCardPlayed', event => recordPublicPlay('play', event));
    game.on('onLeaderDeployed', event => recordPublicPlay('deploy', event));

    function publicDamageCard(card) {
        return publicPresentationCard(card, game.getPlayers(), catalogCard);
    }

    function publicDamageAttack(attack) {
        if (!attack || !Number.isSafeInteger(attack.id)) return undefined;
        const attacker = publicDamageCard(attack.attacker);
        const nativeDefenders = attack.getAllTargets();
        const defenders = nativeDefenders.map(publicDamageCard);
        // Unknown combatants cannot be reconstructed from hidden card state.
        if (!attacker || defenders.some(card => !card)) return undefined;
        if (!publicAttackIds.has(attack.id)) publicAttackIds.set(attack.id, `${id}:public-attack:${publicAttackIds.size + 1}`);
        return { id: publicAttackIds.get(attack.id), attacker,
            ...(defenders.length === 1 ? { defender: defenders[0] } : {}), defenders };
    }

    function recordPublicDamage(event) {
        if (!event.isResolved || !Number.isFinite(event.damageDealt) || event.damageDealt <= 0) return;
        const targetCard = publicDamageCard(event.card);
        if (!targetCard) return;
        const source = event.damageSource;
        const combat = source?.type === 'attack';
        const nativeSources = combat ? source.damageDealtBy || [] : source?.card ? [source.card] : [];
        const visibleSources = nativeSources.map(publicDamageCard);
        const allSourcesPublic = visibleSources.every(card => !!card);
        const sourceCard = nativeSources.length === 1 && allSourcesPublic ? visibleSources[0] : undefined;
        // The native attack context's player is the attacker for both directions.
        // Retaliation belongs to its actual defender(s), not to that player.
        const playerId = combat
            ? nativeSources[0]?.controller?.id || source?.player?.id
            : source?.controller?.id || source?.player?.id || event.context?.player?.id;
        if (!['human', 'bot'].includes(playerId)) return;
        const attack = source?.attack || event.context?.event?.attack || game.currentAttack;
        const sequence = ++publicDamageSequence;
        publicDamageEvents.push(JSON.parse(JSON.stringify({
            id: `${id}:public-damage:${sequence}`, sequence, order: ++presentationOrder,
            playerId, kind: 'damage',
            damageType: ['combat', 'ability', 'overwhelm', 'excess'].includes(event.type) ? event.type : 'other',
            amount: event.damageDealt,
            ...(event.isIndirect !== undefined ? { isIndirect: !!event.isIndirect } : {}),
            sourceCard,
            ...(nativeSources.length > 1 && allSourcesPublic ? { sourceCards: visibleSources } : {}),
            targetCard, attack: publicDamageAttack(attack),
        })));
        if (publicDamageEvents.length > 200) publicDamageEvents.shift();
    }
    // The native engine emits this after damage and mitigation resolve, before
    // defeated cards leave play. Zero damage / Shield prevention is not a hit.
    game.on('onDamageDealt', recordPublicDamage);

    function promptSourceCard(source, viewer) {
        if (!source?.uuid) return undefined;
        const card = game.findAnyCardInAnyList(source.uuid);
        if (!card) return undefined;
        const summary = summarizeCard(card, viewer);
        // A prompt may outlive its source moving to a hidden zone. Never turn
        // ability metadata into a way to inspect that private card.
        return summary.hidden ? undefined : summary;
    }

    function abilityLabel(text) {
        return typeof text === 'string' ? text.replace(/\{keyword:([a-z]+)\}/gi,
            (_match, keyword) => keyword[0].toUpperCase() + keyword.slice(1))
            .replace(/\{resource:(\d+)\}/g, (_match, amount) => `${amount} resource${Number(amount) === 1 ? '' : 's'}`) : text;
    }

    function legalActionsFor(viewer, state) {
        const openPrompt = game.getCurrentOpenPrompt();
        if (game.isEnded || !state.promptUuid || !openPrompt?.activeCondition(viewer)) return [];
        const promptId = state.promptUuid;
        const actions = [];
        const selected = new Set(viewer.selectedCards.map((card) => card.uuid));
        const resourceLimit = state.promptType === 'resource' ? openPrompt.nCardsToResource : undefined;
        if (!state.distributeAmongTargets) {
            for (const card of viewer.selectableCards) {
                if (resourceLimit !== undefined && selected.size >= resourceLimit && !selected.has(card.uuid)) continue;
                const abilities = state.promptType === 'actionWindow'
                    ? openPrompt.getCardLegalActions(card, viewer).map((ability, index) => {
                        const context = ability.createContext(viewer);
                        const title = ability.getTitle(context);
                        // Names such as "Droid Deployment" are still ordinary
                        // plays. Native ability predicates take precedence.
                        return { index, title, type: ability.isAttackAction?.() ? 'attack' : ability.isPlayCardAbility?.() ? 'play'
                            : card.isDeployableLeader?.() && /^Deploy\b/.test(title) ? 'deploy' : 'action', cost: ability.getAdjustedCost?.(context) ?? null };
                    }) : undefined;
                const visible = card.getSummary(viewer).id;
                const label = visible ? card.title : 'Face-down card';
                const abilityTypes = new Set((abilities || []).map((ability) => ability.type));
                const intent = state.promptType === 'resource' ? 'resource'
                    : abilityTypes.has('play') ? 'play'
                    : abilityTypes.has('attack') ? 'attack'
                    : abilityTypes.has('deploy') ? 'deploy'
                    : abilities?.length ? 'ability' : 'select';
                const verb = { resource: selected.has(card.uuid) ? 'Unselect resource' : 'Resource', play: 'Play',
                    attack: 'Attack with', deploy: 'Deploy', ability: 'Use ability on', select: 'Select' }[intent];
                actions.push({ type: 'card', cardId: card.uuid, promptId, label, abilities, intent, displayLabel: `${verb} ${label}` });
            }
        }
        for (const button of state.buttons || []) {
            if (button.disabled || button.command === 'statefulPromptResults') continue;
            // Native resolution-order choices put the ability name in text.
            // Keep the command text intact and expose its readable display label.
            actions.push({ type: 'button', arg: String(button.arg), method: button.method || 'menuButton', promptId,
                label: button.text, abilityLabel: abilityLabel(button.label || (state.promptType === 'triggerWindow' ? button.text : undefined)),
                sourceCard: promptSourceCard(button.sourceCard, viewer), hasLegalEffects: button.hasLegalEffects });
        }
        for (const display of state.displayCards || []) {
            if (!['selectable', 'selected'].includes(display.selectionState)) continue;
            if (state.perCardButtons?.length) {
                for (const button of state.perCardButtons) {
                    if (!button.disabled) actions.push({ type: 'perCard', cardId: display.cardUuid, arg: String(button.arg), method: 'perCardMenuButton', promptId, label: button.text });
                }
            } else actions.push({ type: 'button', cardId: display.cardUuid, arg: display.cardUuid, method: 'menuButton', promptId, label: display.internalName });
        }
        if (state.selectNumber) {
            for (let number = state.selectNumber.min; number <= state.selectNumber.max; number++) actions.push({ type: 'button', arg: String(number), method: 'menuButton', promptId, label: String(number) });
        }
        for (const option of state.dropdownListOptions || []) actions.push({ type: 'button', arg: option, method: 'menuButton', promptId, label: option });
        if (state.distributeAmongTargets) actions.push({ type: 'stateful', promptId, label: 'Distribute' });
        return actions;
    }

    function handPlayability(card, viewer, state, legalActions) {
        const cardAction = legalActions.find((action) => action.type === 'card' && action.cardId === card.uuid);
        const legalPlayTitles = new Set((cardAction?.abilities || []).filter((ability) => ability.type === 'play').map((ability) => ability.title));
        const stageReason = game.isEnded ? 'gameEnded'
            : state.promptType === 'resource' ? 'resourceStep'
            : game.currentPhase !== 'action' ? 'phase'
            : state.promptType !== 'actionWindow' ? 'notYourAction' : null;
        const reasons = {
            gameEnded: 'The game has ended.',
            resourceStep: 'Choose resources now. Cards can be played during the action phase.',
            phase: 'Cards can be played during the action phase.',
            notYourAction: 'Wait for your next action before playing a card.',
            cost: 'You cannot pay this card’s cost with the available resources and payment options.',
            attachTarget: 'There is no legal target to attach this card to.',
            gameStateChange: 'This card has no legal effect right now.',
            restriction: 'An active card effect prevents this card from being played.',
            cannotTrigger: 'An active card effect prevents this card from being played.',
            otherActionRequired: 'Resolve the current required action first.',
        };
        const playOptions = card.getActions().filter((ability) => ability.isPlayCardAbility?.()).map((ability) => {
            const context = ability.createContext(viewer);
            const title = ability.getTitle(context);
            const cost = ability.getAdjustedCost(context);
            const legal = legalPlayTitles.has(title);
            const requirement = ability.meetsRequirements(context);
            const reasonCode = legal ? null : stageReason || requirement || 'otherActionRequired';
            return { title, cost, legal, reasonCode, reason: legal ? null : reasons[reasonCode] || 'This play option is not available right now.' };
        });
        const legalOptions = playOptions.filter((option) => option.legal);
        const preferred = legalOptions.length ? legalOptions : playOptions;
        const playCost = preferred.length ? Math.min(...preferred.map((option) => option.cost)) : card.cardData.cost ?? null;
        return { playOptions, playCost, playable: legalOptions.length > 0,
            playBlockedReason: legalOptions.length ? null : playOptions[0]?.reason || 'This card cannot be played from your hand right now.' };
    }

    function view(playerId = 'human') {
        const viewer = checkSession(playerId);
        refreshCardIds();
        const state = viewer.promptState.getState();
        const promptId = publicPromptId(playerId);
        const legalActions = legalActionsFor(viewer, state).map((action) => ({ ...action, promptId }));
        const players = {};
        for (const player of game.getPlayers()) {
            const summarize = (card) => summarizeCard(card, viewer);
            players[player.id] = {
                id: player.id, name: player.name, base: summarize(player.base), leader: summarize(player.getSingleLeader()),
                leaders: player.getAllDeckLeaders().map(summarize),
                hand: player.hand.map(summarize), resources: player.resourceZone.cards.map(summarize),
                // Arena zones also contain attached upgrades. They are already nested under
                // their host; expose only units as combatants on the board and to the bot.
                ground: player.getCardsInZone('groundArena').filter((card) => card.isUnit()).map(summarize),
                space: player.getCardsInZone('spaceArena').filter((card) => card.isUnit()).map(summarize),
                discard: player.discardZone.cards.map(summarize), outsideTheGame: player.getCardsInZone('outsideTheGame').map(summarize),
                handCount: player.hand.length, deckCount: player.drawDeck.length,
                resourceCount: player.resourceZone.cards.length, readyResources: player.readyResourceCount,
                hasInitiative: game.initiativePlayer === player, active: game.actionPhaseActivePlayer === player,
                passed: player.passedActionPhase, force: player.hasTheForce,
                forceToken: { active: player.hasTheForce, uuid: player.baseZone.forceToken?.uuid,
                    selectable: player.baseZone.forceToken ? viewer.selectableCards.includes(player.baseZone.forceToken) : false },
                credits: player.baseZone.credits.map(summarize),
            };
        }
        // Hand affordability is public only to its owner. A card click has a
        // different purpose in setup/regroup than in an action window, so keep
        // the current play options explicit for the human UI.
        players[playerId].hand = players[playerId].hand.map((summary, index) => ({
            ...summary, ...handPlayability(viewer.hand[index], viewer, state, legalActions),
        }));
        const displayCards = (state.displayCards || []).map((display) => {
            const card = game.findAnyCardInAnyList(display.cardUuid);
            return { ...(card ? summarizeCard(card, viewer, true) : {}), ...display, uuid: display.cardUuid };
        });
        const legalIds = new Set(legalActions.filter((action) => action.type === 'card').map((action) => action.cardId));
        const openPrompt = game.getCurrentOpenPrompt();
        const active = legalActions.length > 0;
        const resourceSelection = active && state.promptType === 'resource' ? {
            min: openPrompt.minCardsToResource ?? openPrompt.nCardsToResource,
            max: openPrompt.maxCardsToResource ?? openPrompt.nCardsToResource,
            selected: viewer.selectedCards.length,
            canSkip: (openPrompt.minCardsToResource ?? openPrompt.nCardsToResource) === 0,
        } : null;
        const stage = game.isEnded ? 'finished' : !active ? 'waiting'
            : state.promptType === 'resource' ? 'resource'
            : state.promptType === 'actionWindow' ? 'action'
            : state.promptType === 'initiative' ? 'initiative'
            : /mulligan/i.test(state.menuTitle) ? 'mulligan'
            : viewer.selectableCards.length > 0 ? 'target' : 'choice';
        const optionalTrigger = state.promptType === 'optionalTrigger'
            ? state.buttons.find((button) => button.arg === 'trigger') : null;
        // These are native ability flags, not guesses from printed card text:
        // a unit can gain/lose Ambush, and other effects can also attack while
        // exhausted. Expose enough context to explain the legal attack in UI.
        const attackContext = active && openPrompt?.context?.ability?.isAttackAction?.()
            ? openPrompt.context : null;
        const attacker = viewer.promptState.attackTargetingHighlightAttacker || attackContext?.source;
        const ambushTargeting = attackContext?.ability?.attackProperties?.isAmbush === true;
        const ability = optionalTrigger ? {
            label: abilityLabel(optionalTrigger.label || optionalTrigger.text),
            sourceCard: promptSourceCard(optionalTrigger.sourceCard, viewer), optional: true,
        } : ambushTargeting ? {
            label: 'Ambush', sourceCard: promptSourceCard(attacker, viewer), optional: false,
        } : undefined;
        const prompt = {
            id: promptId, title: state.menuTitle, subtitle: state.promptTitle, type: state.promptType || 'select',
            stage, resourceSelection,
            selectMode: state.selectCardMode, selectOrder: state.selectOrder,
            selectedCardIds: viewer.selectedCards.map((card) => card.uuid),
            selectableCardIds: state.distributeAmongTargets ? viewer.selectableCards.map((card) => card.uuid) : [...legalIds],
            buttons: state.buttons.map(({ text, arg, command, disabled, selected, method, label, sourceCard, hasLegalEffects }) => ({
                text, arg: String(arg), command, disabled, selected, method,
                label: abilityLabel(label || (state.promptType === 'triggerWindow' ? text : undefined)),
                sourceCard: promptSourceCard(sourceCard, viewer), hasLegalEffects,
            })), displayCards,
            ability,
            perCardButtons: state.perCardButtons.map(({ text, arg, command, disabled, method }) => ({ text, arg: String(arg), command, disabled, method })),
            number: state.selectNumber || null, dropdown: state.dropdownListOptions || [],
            distribution: state.distributeAmongTargets || null,
            attackerId: attacker?.uuid || null,
            active,
        };
        return translateIds(JSON.parse(JSON.stringify({
            id, version, difficulty, phase: game.currentPhase, round: game.roundNumber,
            initiativePlayerId: game.initiativePlayer?.id || null, initiativeClaimed: game.isInitiativeClaimed,
            winnerIds: game.getPlayers().filter((player) => game.winnerNames.includes(player.name)).map((player) => player.id),
            ended: game.isEnded, viewerId: playerId, players, prompt, legalActions,
            publicPlayEvents, publicDamageEvents,
            log: game.gameChat.messages.map((entry, index) => ({ id: index, at: entry.date, text: plainMessage(entry.message) })),
        })), publicCardIds, true);
    }

    function validateDistribution(action, player, state) {
        const spec = state.distributeAmongTargets;
        const result = action.result;
        if (!spec || !result || result.type !== spec.type || !Array.isArray(result.valueDistribution)) throw new ActionError('Invalid distribution result.');
        const targets = new Map(player.selectableCards.map((card) => [card.uuid, card]));
        const seen = new Set();
        let sum = 0;
        let count = 0;
        for (const target of result.valueDistribution) {
            if (!targets.has(target.uuid) || seen.has(target.uuid) || !Number.isSafeInteger(target.amount) || target.amount < 0) throw new ActionError('Distribution targets and amounts must be legal, unique, nonnegative integers.');
            seen.add(target.uuid); sum += target.amount;
            if (target.amount > 0) count++;
            const card = targets.get(target.uuid);
            if (spec.isIndirectDamage && card.isUnit() && target.amount > card.remainingHp) throw new ActionError('Indirect damage cannot exceed a unit’s remaining HP.');
        }
        if (sum === 0 ? !spec.canChooseNoTargets : spec.canDistributeLess ? sum > spec.amount : sum !== spec.amount) throw new ActionError('The distributed total is not allowed by this ability.');
        if (spec.maxTargets && count > spec.maxTargets) throw new ActionError('Too many targets selected.');
    }

    // Only the authenticated replay reader supplies this third argument. Never
    // read rulesRevision from an action received through the public API.
    function resolveAction(action, playerId, { rulesRevision = 1 } = {}) {
        const player = checkSession(playerId);
        if (rulesRevision !== 0 && rulesRevision !== 1) throw new ActionError('Unsupported replay rules revision.');
        if (!action || typeof action !== 'object') throw new ActionError('An action is required.');
        if (game.isEnded) throw new ActionError('This game has ended.', 'GAME_ENDED');
        const state = player.promptState.getState();
        if (!action.promptId || action.promptId !== publicPromptId(playerId)) throw new ActionError('The prompt changed; refresh the game state.', 'STALE_PROMPT');
        if (action.version !== undefined && action.version !== version) throw new ActionError('The game state changed; refresh the game state.', 'STALE_STATE');
        refreshCardIds();
        action = { ...translateIds(action, engineCardIds, false), promptId: state.promptUuid };
        const actions = legalActionsFor(player, state);
        const match = actions.find((candidate) => candidate.type === action.type &&
            (candidate.type !== 'card' && candidate.type !== 'perCard' || candidate.cardId === action.cardId) &&
            (candidate.type !== 'button' && candidate.type !== 'perCard' || candidate.arg === String(action.arg)));
        if (!match) throw new ActionError('This action is not legal for the current prompt.');
        if (action.type === 'stateful') validateDistribution(action, player, state);
        switch (action.type) {
            case 'card': game.cardClicked(playerId, action.cardId); break;
            case 'button': {
                // HandlerMenuPrompt uses numeric indices; dropdown/number prompts use strings.
                // Preserve the engine's typed value after comparing the public string token.
                const native = state.buttons.find((button) => String(button.arg) === match.arg);
                if (rulesRevision === 0 && Number.isInteger(native?.arg)) {
                    const prompt = game.getCurrentOpenPrompt();
                    if (prompt instanceof HandlerMenuMultipleSelectionPrompt) {
                        const selected = prompt.getCurrentSelection();
                        const index = selected.indexOf(prompt.properties.choices[native.arg]);
                        // Historical deselection removed the selected suffix. Trim
                        // its tail after legality checks, then let the corrected
                        // native handler remove the clicked choice and continue.
                        if (index >= 0) selected.splice(index + 1);
                    }
                }
                game.menuButton(playerId, native ? native.arg : match.arg, action.promptId, match.method);
                break;
            }
            case 'perCard': game.perCardMenuButton(playerId, match.arg, match.cardId, action.promptId, 'perCardMenuButton'); break;
            case 'stateful': game.statefulPromptResults(playerId, {
                type: action.result.type,
                valueDistribution: action.result.valueDistribution.filter((target) => target.amount > 0),
            }, action.promptId); break;
            default: throw new ActionError('Unknown action type.');
        }
        game.continue();
        version++;
    }

    function submit(action, playerId = 'human', options) {
        resolveAction(action, playerId, options);
        return view(playerId);
    }

    // Rebuild the same prompt and card references and run the same legality
    // checks as live play. No client consumes the intermediate boards or logs.
    function replayAction(action, playerId, rulesRevision) {
        checkSession(playerId);
        resolveAction({ ...action, promptId: publicPromptId(playerId), version }, playerId, { rulesRevision });
        checkSession(playerId);
        refreshCardIds();
        publicPromptId(playerId);
    }

    return {
        id, view, submit, replayAction, botView: () => view('bot'), unsupported,
        canonicalView(playerId = 'human') {
            const result = view(playerId);
            result.log = result.log.map(({ at, ...entry }) => entry);
            return result;
        },
        close() { closed = true; scheduler.close(); game.getPlayers().forEach((player) => player.actionTimer.stop()); game.removeAllListeners(); },
    };
}

async function createGame(options) { return makeSession(options); }

const statusCache = new Map();
async function listDeckStatus(decks) {
    const result = [];
    for (const deck of decks) {
        const key = createHash('sha256').update(JSON.stringify(deck)).digest('hex');
        if (!statusCache.has(key)) {
            let session;
            try {
                session = await makeSession({ playerDeck: deck, botDeck: deck, seed: 'coverage-audit', allowUnsupported: true });
                const leaderCard = await loadCard(deck.leader.id);
                const baseCard = await loadCard(deck.base.id);
                const cards = await Promise.all(deck.deck.map(async (entry) => ({ count: entry.count, card: await loadCard(entry.id) })));
                statusCache.set(key, {
                    ...deck, playable: session.unsupported.length === 0, supported: session.unsupported.length === 0,
                    unsupportedCards: session.unsupported,
                    coverage: { total: deck.deck.length + 2, implemented: deck.deck.length + 2 - session.unsupported.length, missing: session.unsupported.map((card) => card.name) },
                    cardCount: deck.deck.reduce((sum, entry) => sum + entry.count, 0),
                    leaderRef: deck.leader, baseRef: deck.base, leader: leaderCard, base: baseCard,
                    leaderCard, baseCard, cards,
                });
            } catch (error) {
                statusCache.set(key, { ...deck, playable: false, supported: false, error: error.message, unsupportedCards: [] });
            } finally { session?.close(); }
        }
        result.push(statusCache.get(key));
    }
    return result;
}

module.exports = { createGame, listDeckStatus, loadCard, normalizeDeckRecipe, ActionError, ENGINE_ROOT: ROOT };
