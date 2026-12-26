'use strict';
const { importCustomDeck } = require('./custom-decks.cjs');
const { getCardCatalog } = require('./card-catalog.cjs');

function invalid(message) {
  throw Object.assign(new Error(message), { status: 422, publicMessage: message });
}
function deckInfo(record, decks) {
  const player = record.playerDeck || decks.find(d => d.id === record.deckId);
  const opponent = record.opponentDeck || decks.find(d => d.id === record.opponentDeckId);
  return {
    playerDeckId: record.series?.originalId || player?.id,
    playerDeckName: player?.name, opponentDeckName: opponent?.name, opponentDeckId: opponent?.id,
    matchFormat: record.series ? 'BO3' : record.playerDeck?.format || 'Single',
  };
}
// Only completed games enter the authenticated history of the next game.
// Rendering an end screen twice must never award a second point.
function seriesView(record, winners) {
  if (!record.series) return undefined;
  const { outcomes, id } = record.series;
  const results = [...outcomes];
  if (winners.length) results.push(winners.length > 1 ? 'draw' : winners[0] === 'human' ? 'win' : 'loss');
  const wins = results.filter(r => r === 'win').length;
  const losses = results.filter(r => r === 'loss').length;
  const done = Math.max(wins, losses) === 2 || results.length === 3;
  const view = { id, gameNumber: outcomes.length + 1, wins, losses, results, done };
  if (winners.length && !done && record.playerDeck?.sideboard.length) {
    const cards = new Map(getCardCatalog().cards.map(c => [c.code, c]));
    const describe = ({ id, count }) => {
      const card = cards.get(id);
      return { id, count, name: [card?.name, card?.subtitle].filter(Boolean).join(' · ') || id, cost: card?.cost };
    };
    view.main = record.playerDeck.deck.map(describe);
    view.reserve = record.playerDeck.sideboard.map(describe);
  }
  return view;
}
async function swapCards(player, swaps) {
  if (!Array.isArray(swaps) || swaps.length > 10) invalid('Choose up to ten sideboard swaps.');
  if (!swaps.length) return player;
  if (!player.custom || !player.sideboard?.length) invalid('This deck has no sideboard.');
  const remaining = rows => new Map(rows.map(r => [r.id, r.count]));
  const main = remaining(player.deck), reserve = remaining(player.sideboard);
  function take(pile, id) {
    if (!pile.get(id)) invalid('Choose cards that are still available in each pile.');
    pile.set(id, pile.get(id) - 1);
  }
  for (const swap of swaps) {
    take(main, swap?.out);
    take(reserve, swap?.in);
  }
  // Apply additions after removals so a card cannot be used twice.
  for (const swap of swaps) {
    main.set(swap.in, (main.get(swap.in) || 0) + 1);
    reserve.set(swap.out, (reserve.get(swap.out) || 0) + 1);
  }
  const rows = pile => Array.from(pile, ([id, count]) => ({ id, count })).filter(r => r.count);
  const checked = await importCustomDeck({ ...player, deck: rows(main), sideboard: rows(reserve) }, { allowUrl: false });
  if (checked.errors.length) invalid(checked.errors[0]);
  return checked.deck.recipe;
}
module.exports = { deckInfo, seriesView, swapCards };
