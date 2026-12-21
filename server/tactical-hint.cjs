'use strict';

const { chooseAction } = require('./bot.cjs');

function supportedPrompt(prompt) {
  if (!prompt?.active || !prompt.id || prompt.distribution || prompt.number || prompt.dropdown?.length
    || prompt.displayCards?.length || prompt.selectOrder) return false;
  switch (prompt.stage) {
    case 'initiative': return prompt.type === 'initiative';
    case 'mulligan': return prompt.type === 'select';
    case 'resource': return prompt.type === 'resource';
    case 'action': return prompt.type === 'actionWindow';
    case 'target': return prompt.type === 'select' && !!prompt.attackerId && prompt.selectMode !== 'multiple';
    default: return false;
  }
}

// Only the already-redacted human observation belongs here. Never pass a game,
// record or the opponent's decision memory to the adviser.
function tacticalHint(view) {
  const { prompt, legalActions } = view;
  if (view.viewerId !== 'human' || view.ended || view.winnerIds?.length || view.training || view.tutorial
    || !supportedPrompt(prompt) || !legalActions?.length
    || legalActions.some(action => action.type !== 'card' && action.type !== 'button')) return;

  // The bot makes its own allowlisted observation. A fresh memory makes the
  // same checkpoint reproducible without consuming a turn or changing a plan.
  const { action, reason, memory } = chooseAction(view, { difficulty: 'hard', memory: {} });
  if (!action || action.promptId !== prompt.id || !reason) return;
  if (action.type === 'card') {
    if (!action.cardId || prompt.selectedCardIds?.includes(action.cardId)) return;
  } else if (action.type !== 'button' || action.arg == null || prompt.stage === 'target') return;

  // Use the same identity as the native submit path. Labels are not unique
  // when a hand contains two copies of the same card.
  const matches = candidate => candidate.type === action.type && !candidate.disabled
    && candidate.promptId === prompt.id
    && (action.type === 'card' ? candidate.cardId === action.cardId : candidate.arg === String(action.arg));
  const actionIndex = legalActions.findIndex(matches);
  if (actionIndex < 0 || legalActions.findLastIndex(matches) !== actionIndex) return;
  const candidate = legalActions[actionIndex];
  if (prompt.stage === 'action' && candidate.type === 'card' && candidate.label === 'Force Choke') {
    // The targeted unit's controller draws. Recommend it only as removal
    // when the opponent has a visible non-Vehicle vulnerable to its 5 damage.
    const { bot } = view.players;
    const vulnerable = [...bot.ground, ...bot.space].some(unit => !unit.hidden
      && unit.remainingHp > 0 && unit.remainingHp <= 5
      && !unit.traits?.some(trait => /^vehicle$/i.test(trait))
      && !unit.upgrades?.some(upgrade => /^shield(?: token)?$/i.test(upgrade.name)));
    if (!vulnerable) return;
    return { actionIndex, reason: 'Using removal against a major threat.' };
  }
  if (prompt.stage === 'action' && candidate.abilities?.length > 1) {
    // A unit can offer both Attack and a separate ability. The card's default
    // display verb must not contradict the suggested follow-up.
    const defaultType = candidate.intent === 'ability' ? 'action' : candidate.intent;
    if (memory.plan?.ability?.type !== defaultType) return;
  }
  if (prompt.stage === 'target') {
    const { human, bot } = view.players;
    if (![...human.ground, ...human.space].some(unit => !unit.hidden && unit.uuid === prompt.attackerId)
      || ![bot.base, ...bot.ground, ...bot.space].some(card => !card.hidden && card.uuid === action.cardId)) return;
  }
  return { actionIndex, reason };
}

module.exports = { tacticalHint };
