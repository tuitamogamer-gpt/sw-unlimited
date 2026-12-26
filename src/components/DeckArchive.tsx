import { ArrowUpRight, Check, Crosshair, Search, Star, X } from 'lucide-react';
import { useRef } from 'react';
import { t } from '../i18n';
import type { Deck } from '../types';
import { CardImage } from './CardArtwork';
import { useCardHover } from './CardHoverPreview';

function normalize(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[-'’]/g, ' ');
}

export function filterDecks(decks: Deck[], set: string, query: string, favorites: string[]) {
  const terms = normalize(query).trim().split(/\s+/);
  return decks.filter(deck => {
    if (set === 'favorites' ? !favorites.includes(deck.id) : set !== 'all' && deck.set !== set) return false;
    const text = normalize([deck.name, deck.leader?.name, deck.leader?.subtitle, deck.set, deck.setName,
      deck.playstyle, deck.base?.name, ...(deck.aspects || [])].join(' '));
    return terms.every(term => text.includes(term));
  });
}

interface FiltersProps {
  decks: Deck[];
  search: string;
  setSearch: (query: string) => void;
  setFilter: string;
  onFilter: (set: string) => void;
  count: number;
}

export function ArchiveFilters({ decks, search, setSearch, setFilter, onFilter, count }: FiltersProps) {
  const input = useRef<HTMLInputElement>(null);
  const sets = new Map(decks.map(deck => [deck.set, deck.setName]));
  return <div className="library-toolbar">
    <div className="set-filters" role="group" aria-label={t('Filter set')}>
      <button className={setFilter === 'all' ? 'active' : ''} aria-pressed={setFilter === 'all'} onClick={() => onFilter('all')}>{t('Svi špilovi')}</button>
      <button className={setFilter === 'favorites' ? 'active' : ''} aria-pressed={setFilter === 'favorites'}
        onClick={() => onFilter('favorites')} title={t('Favorites')} aria-label={t('Favorites')}>
        <Star size={15} fill={setFilter === 'favorites' ? 'currentColor' : 'none'} />
      </button>
      {Array.from(sets, ([set, name]) => <button title={name} className={setFilter === set ? 'active' : ''}
        aria-pressed={setFilter === set} key={set} onClick={() => onFilter(set)}>{set}</button>)}
    </div>
    <div className="search-field">
      <Search size={16} />
      <input ref={input} aria-label={t('Search decks')} placeholder={t('Pronađi zapovjednika…')} value={search}
        onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setSearch(''); }} />
      {search && <button className="clear-search" aria-label={t('Clear search')}
        onClick={() => { setSearch(''); input.current?.focus(); }}><X size={15} /></button>}
    </div>
    <span role="status" className="sr-only">{t('Matching decks: {count}', { count })}</span>
  </div>;
}

interface TileProps {
  deck: Deck;
  index: number;
  playerSelected: boolean;
  botSelected: boolean;
  activeSelected: boolean;
  favorite: boolean;
  toggleFavorite: () => void;
  select: () => void;
  inspect: () => void;
}

export function DeckTile({ deck, index, playerSelected, botSelected, activeSelected, select, inspect, favorite, toggleFavorite }: TileProps) {
  const { bindCardHover } = useCardHover();
  const format = deck.format?.includes('Intro') ? 'INTRO BATTLE · 20 HP' : deck.product?.includes('Spotlight') ? 'SPOTLIGHT DECK' : 'STARTER DECK';
  const starLabel = t(favorite ? 'Remove {name} from favorites' : 'Add {name} to favorites', { name: deck.name });
  return <article className={`deck-tile ${activeSelected ? 'deck-selected' : ''} ${deck.supported === false ? 'deck-unsupported' : ''}`}
    style={{ '--tile-delay': `${Math.min(index, 8) * 28}ms` } as React.CSSProperties}>
    <button {...bindCardHover(deck.leader, { face: 'front' })} className="deck-tile-main" onClick={select}
      aria-label={t(`Odaberi špil ${deck.name}`)} aria-pressed={activeSelected}>
      <div className="deck-art">
        <CardImage card={deck.leader} decorative leaderArt />
        <span className="deck-set">{deck.set}</span>
        <div className="deck-selection-badges">
          {playerSelected && <span className="your-deck"><Check size={10} /> {t('TVOJ ŠPIL')}</span>}
          {botSelected && <span className="bot-deck"><Crosshair size={10} /> {t('AI')}</span>}
        </div>
      </div>
      <div className="deck-info">
        <div className="deck-faction">
          <span>{t(format)}</span>
          <div className="aspects" aria-label={deck.aspects?.join(', ')}>
            {deck.aspects?.map((aspect, i) => <span key={i} className={`aspect aspect-${aspect.toLowerCase()}`} title={aspect} />)}
          </div>
        </div>
        <h3>{deck.leader?.name || deck.name}</h3>
        <p>{deck.leader?.subtitle || deck.name}</p>
      </div>
    </button>
    <button type="button" className="deck-star" data-starred={favorite} onClick={toggleFavorite} aria-label={starLabel} title={starLabel}>
      <Star size={16} fill={favorite ? 'currentColor' : 'none'} />
    </button>
    <div className="deck-tile-footer">
      <span className={deck.supported === false ? 'unsupported-label' : ''}>
        {deck.supported === false ? t('Skripte nedostaju') : t('{count} cards', { count: deck.count || deck.cards?.reduce((sum, row) => sum + row.count, 0) || 50 })}
      </span>
      <button onClick={inspect}>{t('Pregled špila ')}<ArrowUpRight size={14} /></button>
    </div>
  </article>;
}
