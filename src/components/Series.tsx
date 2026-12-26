import { useState } from 'react';
import { ArrowLeftRight, Undo2 } from 'lucide-react';
import { useLanguage } from '../i18n';
import type { GameView, SeriesCard } from '../types';
export type Swap = { out: string; in: string };

export function Series({ series, next, busy }: {
  series: NonNullable<GameView['series']>; next: (swaps: Swap[]) => Promise<void>; busy: boolean;
}) {
  const sr = useLanguage().language === 'sr';
  const [swaps, setSwaps] = useState<Swap[]>([]);
  const [out, setOut] = useState('');
  const [incoming, setIncoming] = useState('');
  const [error, setError] = useState('');
  const { done, gameNumber, wins, losses, reserve, main } = series;
  const result = wins === losses ? (sr ? 'Neriješena serija' : 'Series drawn') :
    wins > losses ? (sr ? 'Osvojio si seriju' : 'Series won') : (sr ? 'Izgubio si seriju' : 'Series lost');
  const options = (rows: SeriesCard[], key: keyof Swap) => rows.map(row => {
    const left = row.count - swaps.filter(s => s[key] === row.id).length;
    return left ? <option key={row.id} value={row.id}>{left}× {row.name}</option> : null;
  });
  const replacement = (cards: SeriesCard[], id: string) => cards.find(c => c.id === id)?.name;
  return <section className="series-block">
    <div className="series-score"><strong>{done ? result : (sr ? 'Na dvije pobjede' : 'Best of 3')}</strong><b>{wins} – {losses}</b></div>
    {!done && reserve && main && <fieldset disabled={busy}>
      <legend>{sr ? 'Zamjene iz rezerve' : 'Sideboard swaps'}</legend>
      <select aria-label={sr ? 'Iz špila' : 'Remove from deck'} value={out} onChange={e=>setOut(e.target.value)}>
        <option value="">{sr ? 'Iz špila' : 'Remove from deck'}</option>{options(main,'out')}
      </select>
      <select aria-label={sr ? 'Iz rezerve' : 'Add from sideboard'} value={incoming} onChange={e=>setIncoming(e.target.value)}>
        <option value="">{sr ? 'Iz rezerve' : 'Add from sideboard'}</option>{options(reserve,'in')}
      </select>
      <button type="button" className="secondary-button" disabled={!out || !incoming || out === incoming}
        onClick={() => { setSwaps([...swaps, {out, in: incoming}]); setOut(''); setIncoming(''); }}>
        <ArrowLeftRight size={14} />{sr ? 'Zamijeni' : 'Swap cards'}
      </button>
      {swaps.map((swap,i) => <button key={i} type="button" className="swap-undo" onClick={() => setSwaps(swaps.filter((_,j)=>j!==i))}>
        <span>{replacement(main,swap.out)} → {replacement(reserve,swap.in)}</span><Undo2 size={16}/>{sr ? 'Vrati' : 'Undo'}</button>)}
    </fieldset>}
    {error && <p role="alert">{error}</p>}
    {!done && <button disabled={busy || !!out || !!incoming} className="primary-button" onClick={async () => {
      setError('');
      try { await next(swaps); } catch (e) { setError((e as Error).message); }
    }}>{sr ? 'Pokreni partiju' : 'Start game'} {gameNumber+1}</button>}
  </section>;
}
