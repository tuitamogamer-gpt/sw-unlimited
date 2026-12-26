'use strict';

// Small, deterministic model of visible combat. It receives projected numbers,
// identities and available plays from the policy, never a game or a deck.
// A line must still work if the opponent passes or makes any visible attack.
const MAX_NODES = 1800;
const MAX_ACTIONS = 3;

function canTarget(source, id) {
    return !source.targets?.length || source.targets.includes(id);
}

function* moves(player, opponent) {
    for (const unit of player.units) {
        if (!unit.ready) continue;
        const blocked = !unit.saboteur && opponent.units.some(other => other.arena === unit.arena && other.guard);
        if (!blocked && canTarget(unit, opponent.id)) yield { unit, target: null };
        for (const target of opponent.units) {
            if (target.arena !== unit.arena || target.protected || (blocked && !target.guard)) continue;
            if (canTarget(unit, target.id)) yield { unit, target };
        }
    }
    for (const event of player.events) {
        if (event.cost > player.budget) continue;
        if (event.base && canTarget(event, opponent.id)) yield { event, target: null };
        if (!event.unit) continue;
        for (const target of opponent.units) {
            if (event.arena && target.arena !== event.arena) continue;
            if (event.nonVehicle && target.vehicle) continue;
            if (canTarget(event, target.id)) yield { event, target };
        }
    }
}

function hit(units, victim, damage, exhaust, stripShields = false) {
    const blocked = damage > 0 && !stripShields && victim.shields > 0;
    const hp = blocked ? victim.hp : victim.hp - damage;
    if (hp <= 0) return units.filter(unit => unit !== victim);
    const shields = stripShields ? 0 : victim.shields - Number(blocked);
    const survivor = { ...victim, hp, shields, ready: victim.ready && !exhaust };
    return units.map(unit => unit === victim ? survivor : unit);
}

function resolve(player, opponent, { unit, event, target }) {
    const actor = { ...player };
    const defender = { ...opponent };
    const strength = unit ? unit.attack : event.damage;
    if (unit) {
        actor.hp = Math.min(actor.maxHp, actor.hp + unit.restore);
        actor.units = hit(actor.units, unit, target?.power || 0, true);
    } else {
        actor.budget -= event.cost;
        actor.events = actor.events.filter(card => card !== event);
    }
    if (!target) {
        defender.hp -= strength;
    } else {
        if (unit?.overwhelm && (!target.shields || unit.saboteur)) {
            defender.hp -= Math.max(0, strength - target.hp);
        }
        defender.units = hit(defender.units, target, strength, event?.exhaust, unit?.saboteur);
    }
    return [actor, defender];
}

// This optimistic ceiling may overestimate available damage. It only rejects
// lines that cannot finish even with open lanes and perfect resource use.
function enoughDamage(player, hp, depth) {
    const hits = player.units.filter(unit => unit.ready).map(unit => unit.attack);
    for (const event of player.events) {
        if (event.base && event.cost <= player.budget) hits.push(event.damage);
    }
    hits.sort((a, b) => b - a);
    return hits.slice(0, depth).reduce((total, value) => total + value, 0) >= hp;
}

function findFinish(player, opponent) {
    // Iterative deepening prefers short lines. Spending a fixed number of nodes
    // instead of wall time gives identical choices on every replay and device.
    let nodes = MAX_NODES;
    function search(me, enemy, depth) {
        if (nodes <= 0 || me.hp <= 0 || !enoughDamage(me, enemy.hp, depth)) return null;
        for (const move of moves(me, enemy)) {
            if (--nodes < 0) return null;
            const [next, other] = resolve(me, enemy, move);
            if (other.hp <= 0) return move;
            if (depth <= 1 || !search(next, other, depth - 1)) continue; // Opponent passes.
            let survives = true;
            for (const reply of moves(other, next)) {
                if (--nodes < 0) return null;
                const [them, us] = resolve(other, next, reply);
                if (!search(us, them, depth - 1)) {
                    survives = false;
                    break;
                }
            }
            if (survives) return move;
        }
        return null;
    }
    for (let depth = 1; depth <= MAX_ACTIONS && nodes > 0; depth++) {
        const move = search(player, opponent, depth);
        if (move) return { ...move, depth };
    }
    return null;
}

module.exports = { findFinish };
