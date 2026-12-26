import { useState } from 'react';
import { battleStats, type GroupBy } from '../battle-stats';
import type { SavedBattle } from '../player-progress';
import { t, useLanguage } from '../i18n';

export function BattleStats({ history }: { history: SavedBattle[] }) {
  const sr = useLanguage().language === 'sr';
  const [group, setGroup] = useState<GroupBy>('leader');
  const [level, setLevel] = useState('');
  const [format, setFormat] = useState('');
  const filtered = history.filter(row => (!level || row.difficulty === level) && (!format || (row.matchFormat || 'Single') === format));
  const rows = battleStats(filtered, group);
  const wins = filtered.filter(row => row.review.outcome === 'win').length;
  return <section className="modal-body battle-stats">
    <div className="stats-intro"><strong>{filtered.length ? Math.round(100 * wins / filtered.length) + '%' : '—'}</strong>
      <div><span className="eyebrow">{sr ? 'Procenat pobjeda' : 'Win rate'}</span>
        <p>{sr ? 'Pobjede' : 'Wins'} · {wins} / {filtered.length}</p></div>
      <div className="stats-filters">
        <select aria-label={sr ? 'Težina' : 'Difficulty'} value={level} onChange={e => setLevel(e.target.value)}>
          <option value="">{sr ? 'Svi nivoi' : 'All difficulties'}</option>
          <option value="easy">{t('Kadet')}</option><option value="normal">{t('Zapovjednik')}</option><option value="hard">{t('Veliki admiral')}</option>
        </select>
        <select aria-label={sr ? 'Format partije' : 'Match format'} value={format} onChange={e => setFormat(e.target.value)}>
          <option value="">{sr ? 'Svi formati' : 'All formats'}</option>
          <option value="Single">{sr ? 'Jedna partija' : 'Single game'}</option><option value="BO3">{sr ? 'Na dvije pobjede' : 'Best of 3'}</option>
          <option>Draft</option><option>Sealed</option>
        </select>
      </div>
    </div>
    <div className="stats-groups">{(['leader','deck','opponent','matchup'] as const).map((id,i) =>
      <button key={id} aria-pressed={group === id} onClick={() => setGroup(id)}>
        {(sr ? ['Lider','Špil','Protivnik','Duel'] : ['Leader','Deck','Opponent','Matchup'])[i]}</button>)}</div>
    <p className="muted">{sr ? 'Do 50 sačuvanih partija protiv računara. Svaka partija u seriji računa se zasebno.' : 'Based on up to 50 saved games against the AI. Each game in a series counts separately.'}</p>
    {!rows.length && <div className="empty-state">{history.length ? (sr ? 'Nema rezultata za ove filtere.' : 'No games match these filters.') : (sr ? 'Završi prvu partiju za prikaz statistike.' : 'Finish a game to see your results here.')}</div>}
    {rows.map(row => <article key={row.id} className="stats-row">
      <div><strong>{row.name || (sr ? 'Špil nije zabilježen' : 'Deck not recorded')}</strong>
        <small>{sr ? 'P' : 'W'} {row.win} · {sr ? 'I' : 'L'} {row.loss} · {sr ? 'N' : 'D'} {row.draw} · {row.average} {sr ? 'rundi u prosjeku' : 'rounds on average'}</small></div>
      <div className="stats-bar"><i style={{width: row.rate + '%'}} /></div><b>{row.rate}%</b>
    </article>)}
  </section>;
}
