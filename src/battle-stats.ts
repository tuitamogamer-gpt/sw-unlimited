import type { SavedBattle } from './player-progress';

export type GroupBy = 'leader' | 'deck' | 'opponent' | 'matchup';
export function battleStats(history: SavedBattle[], group: GroupBy) {
  const groups = new Map<string, { id: string; name: string; win: number; loss: number; draw: number; rounds: number }>();
  const label = (text: unknown) => typeof text === 'string' ? text.trim() : '';
  for (const item of history) {
    const player = label(item.playerLeader), enemy = label(item.opponentLeader);
    const name = group === 'leader' ? player : group === 'opponent' ? enemy :
      group === 'matchup' ? player + ' / ' + enemy : label(item.playerDeckName);
    const id = group === 'deck' ? label(item.playerDeckId) || name : name;
    const row = groups.get(id) || { id, name, win: 0, loss: 0, draw: 0, rounds: 0 };
    row[item.review.outcome]++;
    row.rounds += Number.isFinite(item.review.rounds) ? item.review.rounds : 0;
    groups.set(id, row);
  }
  return [...groups.values()].map(row => {
    const games = row.win + row.loss + row.draw;
    return { ...row, games, rate: Math.round(100 * row.win / games), average: (row.rounds / games).toFixed(1) };
  }).sort((a,b) => b.games - a.games || b.rate - a.rate || a.name.localeCompare(b.name));
}
