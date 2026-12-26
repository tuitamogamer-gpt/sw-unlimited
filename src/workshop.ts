import type { Card, Deck } from './types';

export type WorkshopMode = 'Builder' | 'Draft' | 'Sealed';
export type WorkshopCard = Card & {
  code: string; engineId: string; set: string; setName: string; name: string;
  type: string; aspects: string[]; engineSupported: boolean; deckEligible: boolean;
};
export type Cards = Map<string, WorkshopCard>;
export type Counts = Record<string, number>;
export type List = { name: string; leader: string; base: string; deck: Counts; sideboard: Counts };
export type Section = 'deck' | 'sideboard';
export type Pool = { cards: WorkshopCard[]; counts: Counts };
export type Match = { human: Pool; bot: Pool };

export const emptyList = (): List => ({ name: '', leader: '', base: '', deck: {}, sideboard: {} });
export const total = (counts: Counts) => Object.values(counts).reduce((a, b) => a + b, 0);
export const mainCard = (card: WorkshopCard) => ['unit', 'event', 'upgrade'].includes(card.type);
export const entries = (counts: Counts) => Object.entries(counts).map(([id, count]) => ({ id, count }));
export const minimum = (base?: WorkshopCard, limited = false) => {
  if (limited) return 30;
  return base?.engineId === '4301437393' ? 45 : base?.engineId === '4028826022' ? 60 : 50;
};

export function fromDeck(source: Deck, cards: Cards): List {
  const resolve = (card?: Card) => {
    const code = card?.code || '';
    if (!cards.has(code)) throw new Error('Unknown card');
    return code;
  };
  function read(rows: Deck['cards']): Counts {
    const result: Counts = {};
    for (const { card, count } of rows || []) {
      const code = resolve(card);
      result[code] = (result[code] || 0) + count;
    }
    return result;
  }
  return { name: source.name, leader: resolve(source.leader), base: resolve(source.base),
    deck: read(source.cards), sideboard: read(source.sideboardCards) };
}

export function recipe(list: List, mode: WorkshopMode, pool?: Pool) {
  return { metadata: { name: list.name.trim() }, leader: { id: list.leader, count: 1 },
    base: { id: list.base, count: 1 }, deck: entries(list.deck), sideboard: entries(list.sideboard),
    ...(pool && mode !== 'Builder' ? { format: mode, pool: entries(pool.counts) } : {}) };
}

export function available(list: List, cards: Cards, pool?: Pool) {
  const taken: Counts = {};
  for (const rows of [list.deck, list.sideboard]) {
    for (const [code, count] of Object.entries(rows)) {
      const key = pool ? code : cards.get(code)!.engineId;
      taken[key] = (taken[key] || 0) + count;
    }
  }
  return (card: WorkshopCard) => pool
    ? (pool.counts[card.code] || 0) - (taken[card.code] || 0)
    : (card.engineId === '2177194044' ? 15 : 3) - (taken[card.engineId] || 0);
}

export function adjust(list: List, cards: Cards, section: Section, card: WorkshopCard, delta: 1 | -1, pool?: Pool): List {
  if (!mainCard(card) || pool && (section === 'sideboard' || !pool.counts[card.code])) return list;
  if (delta === 1 && (available(list, cards, pool)(card) <= 0 || total(list[section]) >= (section === 'deck' ? 200 : 10))) return list;
  const rows = { ...list[section] };
  const next = (rows[card.code] || 0) + delta;
  if (next < 0) return list;
  if (next === 0) delete rows[card.code];
  else rows[card.code] = next;
  return { ...list, [section]: rows };
}

export function aspectGap(card: WorkshopCard, aspects: string[]) {
  const left = aspects.slice();
  let missing = 0;
  for (const aspect of card.aspects) {
    const found = left.indexOf(aspect);
    if (found < 0) missing++;
    else left.splice(found, 1);
  }
  return missing;
}

// Local practice uses uniformly sampled packs. No commercial booster odds or
// rare slots are implied. Packs cannot contain two copies of the same printing.
export const PACK_SIZE = 14;
export const DRAFT_ROUNDS = 3;
export const SEALED_PACKS = 6;
const SEATS = 4;
export type Supply = { leaders: WorkshopCard[]; bases: WorkshopCard[]; main: WorkshopCard[] };
export function supplyFor(cards: WorkshopCard[], set: string): Supply {
  const rows = cards.filter(card => card.set === set && card.deckEligible && card.engineSupported);
  const bases = rows.filter(card => card.type === 'base' && card.aspects.length === 1 && minimum(card) === 50);
  // Give each seat the same four aspect choices. Prefer a simple base within each aspect.
  const byAspect = new Map<string, WorkshopCard>();
  for (const base of bases) {
    const current = byAspect.get(base.aspects[0]);
    if (!current || current.text && !base.text) byAspect.set(base.aspects[0], base);
  }
  return { leaders: rows.filter(c => c.type === 'leader'), bases: [...byAspect.values()], main: rows.filter(mainCard) };
}
export function supportsPacks(supply: Supply) {
  return supply.leaders.length >= SEALED_PACKS && supply.bases.length >= 4 && supply.main.length >= PACK_SIZE;
}

function draw(rows: WorkshopCard[], size: number, random: () => number) {
  if (rows.length < size) throw new Error('Not enough cards for a pack');
  const copy = rows.slice();
  for (let i = 0; i < size; i++) {
    const j = i + Math.floor(random() * (copy.length - i));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, size);
}

function makePool(rows: WorkshopCard[], bases: WorkshopCard[]): Pool {
  const cards: WorkshopCard[] = [], counts: Counts = {};
  for (const card of [...rows, ...bases]) {
    if (!counts[card.code]) cards.push(card);
    counts[card.code] = (counts[card.code] || 0) + 1;
  }
  return { cards, counts };
}

export function sealed(supply: Supply, random = Math.random): Match {
  const open = () => makePool([
    ...draw(supply.leaders, SEALED_PACKS, random),
    ...Array.from({ length: SEALED_PACKS }, () => draw(supply.main, PACK_SIZE, random)).flat(),
  ], supply.bases);
  return { human: open(), bot: open() };
}

// First pass three leaders, then alternate the direction for each card round.
// The other seats only evaluate their own cards and the pack in front of them.
export interface Draft {
  rounds: WorkshopCard[][][];
  picks: WorkshopCard[][];
  round: number;
  bases: WorkshopCard[];
}
export function draft(supply: Supply, random = Math.random): Draft {
  const packs = (cards: WorkshopCard[], size: number) => Array.from({ length: SEATS }, () => draw(cards, size, random));
  return { rounds: [packs(supply.leaders, DRAFT_ROUNDS),
    ...Array.from({ length: DRAFT_ROUNDS }, () => packs(supply.main, PACK_SIZE))],
    picks: Array.from({ length: SEATS }, () => []), round: 0, bases: supply.bases };
}
export const pack = (state: Draft) => state.rounds[state.round]?.[0] || [];
export function draftMatch(state: Draft): Match {
  if (pack(state).length) throw new Error('Finish drafting first');
  return { human: makePool(state.picks[0], state.bases), bot: makePool(state.picks[1], state.bases) };
}

function pickIndex(options: WorkshopCard[], picks: WorkshopCard[]) {
  const leader = picks[0];
  let best = -Infinity, index = 0;
  options.forEach((card, i) => {
    const matching = card.aspects.filter(a => leader?.aspects.includes(a)).length;
    const same = picks.filter(c => c.engineId === card.engineId).length;
    const synergy = card.aspects.reduce((n, a) => n + picks.filter(c => c.aspects.includes(a)).length, 0);
    const score = matching * 3 + synergy * .12 + (card.type === 'unit' ? 1 : 0)
      - (card.cost ?? 0) * .16 - same * (card.type === 'leader' ? 10 : .35);
    if (score > best) { index = i; best = score; }
  });
  return index;
}

export function pick(state: Draft, chosen?: number): Draft {
  const packs = state.rounds[state.round];
  if (!packs || chosen !== undefined && !packs[0][chosen]) return state;
  const remaining: WorkshopCard[][] = [];
  const picks = packs.map((options, seat) => {
    const choice = seat === 0 && chosen !== undefined ? chosen : pickIndex(options, state.picks[seat]);
    const recipient = (seat + (state.round % 2 ? 1 : -1) + SEATS) % SEATS;
    remaining[recipient] = options.filter((_, i) => i !== choice);
    return [...state.picks[seat], options[choice]];
  });
  const rounds = state.rounds.slice();
  rounds[state.round] = remaining;
  return { ...state, rounds, picks, round: state.round + (remaining[0].length ? 0 : 1) };
}

export function finishDraft(state: Draft) {
  while (pack(state).length) state = pick(state);
  return state;
}

// Find a leader and base that cover as many of the opened cards as possible.
export function suggestedList(pool: Pool): List {
  const list = emptyList();
  let best = -Infinity;
  for (const leader of pool.cards.filter(c => c.type === 'leader')) {
    for (const base of pool.cards.filter(c => c.type === 'base')) {
      const aspects = [...leader.aspects, ...base.aspects];
      const value = pool.cards.filter(mainCard).reduce((score, card) =>
        score + (aspectGap(card, aspects) === 0 ? pool.counts[card.code] * (card.type === 'unit' ? 2 : 1) : 0), 0);
      if (value > best) { list.leader = leader.code; list.base = base.code; best = value; }
    }
  }
  return list;
}

// Keep every manual choice. Prefer in-aspect units and balance the cost curve.
export function fill(list: List, cards: Cards, pool?: Pool): List {
  const leader = cards.get(list.leader), base = cards.get(list.base);
  if (!leader || !base) return list;
  const target = minimum(base, !!pool), deck = { ...list.deck };
  const aspects = [...leader.aspects, ...base.aspects];
  const seen = new Set<string>(), remaining = available(list, cards, pool);
  const candidates = (pool?.cards || [...cards.values()]).filter(card => {
    if (!mainCard(card) || remaining(card) <= 0 || !pool && seen.has(card.engineId)) return false;
    seen.add(card.engineId);
    return true;
  }).map(card => ({ card, left: remaining(card), cost: Math.min(7, card.cost ?? 0),
    fit: -aspectGap(card, aspects) * 8 + (card.type === 'unit' ? 1 : 0) + (card.set === leader.set ? .4 : 0)
      + (card.traits || []).filter(trait => leader.traits?.includes(trait)).length * .3 }));
  const curve = Array(8).fill(0), weights = [.03, .1, .24, .19, .16, .13, .08, .07];
  for (const [code, count] of Object.entries(deck)) curve[Math.min(7, cards.get(code)?.cost ?? 0)] += count;
  for (let i = total(deck); i < target; i++) {
    let best = -Infinity, slot: typeof candidates[number] | undefined;
    for (const row of candidates) {
      if (!row.left) continue;
      const score = row.fit - curve[row.cost] / (target * weights[row.cost]) * 3
        - (deck[row.card.code] || 0) * .8;
      if (score > best) { best = score; slot = row; }
    }
    if (!slot) break;
    deck[slot.card.code] = (deck[slot.card.code] || 0) + 1;
    slot.left--;
    curve[slot.cost]++;
  }
  return { ...list, deck };
}
