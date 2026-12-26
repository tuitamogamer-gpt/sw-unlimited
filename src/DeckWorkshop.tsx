import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, CircleAlert, Eye, Layers3, LoaderCircle, Minus, Plus, Search, Shuffle, Sparkles, Undo2 } from 'lucide-react';
import { CardArtwork } from './components/CardArtwork';
import { useCardHover } from './components/CardHoverPreview';
import { isImportedDeck } from './custom-decks';
import { api, GameClientError } from './game-client';
import { useLanguage, t } from './i18n';
import type { Card, Deck, DeckImportResponse, ImportedDeck } from './types';
import { adjust, aspectGap, available, draft, draftMatch, emptyList, fill, finishDraft, fromDeck,
  mainCard, minimum, pack, pick, recipe, sealed, suggestedList, supplyFor, supportsPacks, total,
  DRAFT_ROUNDS, PACK_SIZE, SEALED_PACKS } from './workshop';
import type { Cards, Draft, List, Match, Pool, Section, WorkshopCard, WorkshopMode } from './workshop';
import './workshop.css';

type Seat = 'human' | 'bot';
type Slot = Section | 'leader' | 'base';
type Inspect = (card: Card) => void;
interface Props {
  decks: Deck[];
  initialMode?: WorkshopMode;
  initialSeat?: Seat;
  onInspect: Inspect;
  onSave: (deck: ImportedDeck, seat: Seat) => void | Promise<void>;
  onLimited: (human: ImportedDeck, bot: ImportedDeck) => void | Promise<void>;
}
const useCopy = () => {
  const { language } = useLanguage();
  return (en: string, sr: string) => language === 'sr' ? sr : en;
};
const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const identity = (card: WorkshopCard) => [card.name, card.subtitle, card.code].filter(Boolean).join(' · ');
const aspectLabel = (a: string) => t(a.charAt(0).toUpperCase() + a.slice(1));
const aspects = ['vigilance', 'command', 'aggression', 'cunning', 'heroism', 'villainy'];
const PAGE = 24;

export function DeckWorkshop({ initialMode = 'Builder', ...props }: Props) {
  const [cards, setCards] = useState<Cards>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setError(false);
    api<{ cards: WorkshopCard[] }>('/api/cards/workshop', undefined, 'GET', { signal: abort.signal, timeoutMs: 45000 })
      .then(result => {
        const rows = result.cards.filter(c => c.deckEligible && c.engineSupported && c.engineId && c.code && Array.isArray(c.aspects));
        if (!rows.some(mainCard) || !rows.some(c => c.type === 'leader') || !rows.some(c => c.type === 'base')) throw new Error();
        if (!abort.signal.aborted) setCards(new Map(rows.map(c => [c.code, c])));
      }).catch(() => { if (!abort.signal.aborted) setError(true); });
    return () => abort.abort();
  }, [attempt]);
  if (!cards) return <div className="wk-state">{error
    ? <><p role="alert">{t('The card library could not be loaded.')}</p><button className="secondary-button" onClick={() => retry(n => n + 1)}>{t('Try again')}</button></>
    : <span role="status"><LoaderCircle className="spin" size={17} /> {t('Searching cards…')}</span>}</div>;
  return <div className="wk" data-workshop={initialMode}>{initialMode === 'Builder'
    ? <Editor {...props} cards={cards} mode={initialMode} />
    : <Limited {...props} cards={cards} mode={initialMode} />}</div>;
}

function Face({ card, onInspect }: { card: WorkshopCard; onInspect: Inspect }) {
  const { bindCardHover } = useCardHover();
  return <button type="button" {...bindCardHover(card)} className="wk-face" onClick={() => onInspect(card)}
    aria-label={t('Inspect {name}', { name: identity(card) })} title={identity(card)}>
    <span className="wk-art"><CardArtwork card={card} decorative /></span>
    <span className="wk-code">{card.code}<Eye size={12} /></span>
    <strong>{card.name}</strong><small>{card.subtitle || (card.aspects.map(aspectLabel).join(' · ') || t('Card'))}</small>
  </button>;
}

function Limited({ cards, mode, ...props }: Props & { cards: Cards; mode: 'Draft' | 'Sealed' }) {
  const say = useCopy();
  const choices = useMemo(() => {
    const rows = [...cards.values()];
    return [...new Set(rows.map(c => c.set))].map(set => supplyFor(rows, set)).filter(supportsPacks);
  }, [cards]);
  const [set, setSet] = useState('SOR');
  const [table, setTable] = useState<Draft>();
  const [match, setMatch] = useState<Match>();
  const supply = choices.find(s => s.main[0].set === set) || choices[0];
  const drafting = mode === 'Draft';
  if (match) return <Editor {...props} mode={mode} match={match} cards={cards} />;
  if (table) {
    const leaders = table.round === 0;
    const current = pack(table);
    function advance(next: Draft) {
      if (!pack(next).length) setMatch(draftMatch(next));
      else setTable(next);
    }
    return <div className="wk-draft">
      <div className="wk-line"><div aria-live="polite"><strong>{leaders ? say('Leaders', 'Vođe') : say('Pack ', 'Paketić ') + table.round + ' / ' + DRAFT_ROUNDS}</strong>
        <small>{say('Pick ', 'Izbor ') + ((leaders ? DRAFT_ROUNDS : PACK_SIZE) - current.length + 1)} · {say('Passing ', 'Smer ') + (table.round % 2 ? '→' : '←')}</small></div>
        <button className="secondary-button" onClick={() => advance(finishDraft(table))}><Sparkles size={15} />{say('Auto-pick remaining', 'Automatski izaberi ostatak')}</button></div>
      <div className="wk-grid" key={table.picks[0].length}>{current.map((card, i) => <article key={card.code} data-type={card.type}>
        <Face card={card} onInspect={props.onInspect} />
        <button type="button" className="wk-use" aria-label={say('Pick ', 'Izaberi ') + identity(card)} onClick={() => advance(pick(table, i))}>{say('Pick', 'Izaberi')} <ArrowRight size={14} /></button>
      </article>)}</div>
      <div className="wk-picked"><span>{say('Your picks', 'Tvoj izbor')} · {table.picks[0].length}</span>
        <div>{table.picks[0].map((card, i) => <button type="button" key={i} onClick={() => props.onInspect(card)}>{card.name}</button>)}</div>
      </div>
    </div>;
  }
  if (!supply) return <div className="wk-state" role="alert">{say('No complete set available.', 'Nema dostupnih kompletnih setova.')}</div>;
  return <div className="wk-setup">
    <div className="wk-sample" aria-hidden="true">{[.21, .6, .42].map(f => {
      const card = supply.main[Math.floor(supply.main.length * f)];
      return <div key={card.code}><CardArtwork card={card} decorative /></div>;
    })}</div>
    <div>
      <span className="eyebrow">{say('Limited practice', 'Limited trening')}</span>
      <h3>{drafting ? say('Pick and pass', 'Biraj i prosleđuj') : say('Build from six packs', 'Složi špil iz šest paketića')}</h3>
      <p>{drafting ? say('Draft three leaders, then take one card at a time from three packs of 14. Pass each pack around a table of three AI rivals. Play one of them afterward.',
        'Izaberi tri vođe, zatim biraj po kartu iz tri paketića od po 14 karata. Prosleđuj ih trojici računarskih rivala. Na kraju igraš protiv jednog od njih.')
        : say('You and the AI each open six packs with one leader and 14 cards apiece. Build from your own cards.',
          'Ti i računar otvarate po šest paketića. U svakom je po jedan vođa i 14 karata. Špil slažeš od svojih karata.')}</p>
      <p>{say('Pick one of four bases and build a deck of at least 30 cards. Packs are sampled at random, with no fixed rarity slots.',
        'Izaberi jednu od četiri baze i složi špil od najmanje 30 karata. U paketićima su nasumično izabrane karte bez zadate raspodele retkosti.')}</p>
      <label>{t('Card set')}<select value={supply.main[0].set} onChange={e => setSet(e.target.value)}>{choices.map(s => {
        const { set, setName } = s.main[0];
        return <option key={set} value={set}>{set} · {setName}</option>;
      })}</select></label>
      <button type="button" className="primary-button" onClick={() => drafting ? setTable(draft(supply)) : setMatch(sealed(supply))}>
        <Shuffle size={16}/>{drafting ? say('Start draft', 'Započni draft') : say('Open packs', 'Otvori paketiće')}<ArrowRight size={16}/>
      </button>
    </div>
  </div>;
}

async function validate(list: List, mode: WorkshopMode, signal: AbortSignal, pool?: Pool) {
  const input = recipe(list, mode, pool);
  try {
    const data = await api<DeckImportResponse>('/api/decks/import', { input, ...(pool ? { limited: true } : {}) },
      'POST', { signal, timeoutMs: 45000 });
    if (data.errors.length || !isImportedDeck(data.deck) || data.deck.supported === false) {
      throw new Error(data.errors[0] || 'The import response was incomplete. Please validate the deck again.');
    }
    return data.deck;
  } catch (error) {
    const details = error instanceof GameClientError ? error.details as DeckImportResponse | undefined : undefined;
    const issue = details?.issues?.find(i => i.severity === 'error');
    if (issue) throw new Error(t(issue.message, issue.params));
    if (details?.errors?.length) throw new Error(details.errors[0]);
    throw error;
  }
}

function Editor({ cards, mode, match, decks, initialSeat, onInspect, onSave, onLimited }:
  Props & { cards: Cards; mode: WorkshopMode; match?: Match }) {
  const say = useCopy();
  const { bindCardHover } = useCardHover();
  const pool = match?.human;
  const [list, setList] = useState<List>(() => pool ? suggestedList(pool) : emptyList());
  const [undo, setUndo] = useState<List>();
  const [seat, setSeat] = useState<Seat>(initialSeat || 'human');
  const [slot, setSlot] = useState<Slot>(pool ? 'deck' : 'leader');
  const [showList, setShowList] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inflight = useRef<AbortController | null>(null);
  useEffect(() => () => inflight.current?.abort(), []);
  const rows = useMemo(() => pool?.cards || [...cards.values()], [cards, pool]);
  const leader = cards.get(list.leader), base = cards.get(list.base);
  const identityAspects = [...leader?.aspects || [], ...base?.aspects || []];
  const target = minimum(base, !!pool), count = total(list.deck), sideCount = total(list.sideboard);
  const remaining = available(list, cards, pool);
  const section = slot === 'sideboard' ? 'sideboard' : 'deck';
  const full = section === 'deck' ? count >= 200 : sideCount >= 10;
  const sortedRows = Object.keys(list[section]).map(code => cards.get(code)!).sort((a, b) =>
    (a.cost ?? 0) - (b.cost ?? 0) || a.name.localeCompare(b.name));
  const curve = Array<number>(8).fill(0);
  for (const [code, copies] of Object.entries(list.deck)) curve[Math.min(cards.get(code)?.cost ?? 0, 7)] += copies;
  const defaultName = leader ? (pool ? mode + ' · ' : '') + leader.name : t('My custom deck');
  const edit = (next: List) => {
    setError('');
    setUndo(list);
    setList(next);
  };
  const change = (card: WorkshopCard, delta: 1 | -1) => edit(adjust(list, cards, section, card, delta, pool));
  const selectSlot = (next: Slot) => { setSlot(next); setShowList(false); };
  const choose = (card: WorkshopCard) => {
    if (card.type === 'leader' || card.type === 'base') {
      edit({ ...list, [card.type]: card.code });
      selectSlot(card.type === 'leader' && !base ? 'base' : card.type === 'base' && !leader ? 'leader' : 'deck');
    } else change(card, 1);
  };
  const copy = (source?: Deck) => {
    try {
      const next = source ? fromDeck(source, cards) : emptyList();
      if (source) next.name = (source.name + say(' copy', ' kopija')).slice(0, 120);
      edit(next);
      selectSlot(source ? 'deck' : 'leader');
    } catch { setError(say('This deck contains unavailable cards.', 'Ovaj špil sadrži nedostupne karte.')); }
  };
  const ready = !!leader && !!base && count >= target;
  const save = async () => {
    if (busy || !ready || inflight.current) return;
    const controller = new AbortController();
    inflight.current = controller;
    setBusy(true);
    setError('');
    try {
      const human = await validate({ ...list, name: list.name.trim() || defaultName }, mode, controller.signal, pool);
      if (controller.signal.aborted) return;
      if (match) {
        const bot = fill(suggestedList(match.bot), cards, match.bot);
        bot.name = mode + ' · AI · ' + cards.get(bot.leader)!.name;
        const opponent = await validate(bot, mode, controller.signal, match.bot);
        if (!controller.signal.aborted) await onLimited(human, opponent);
      } else await onSave(human, seat);
    } catch (reason) {
      if (!controller.signal.aborted) setError(t(reason instanceof Error ? reason.message : 'This deck could not be saved.'));
    } finally {
      if (!controller.signal.aborted) { setBusy(false); inflight.current = null; }
    }
  };
  const labels = { leader: t('Leader'), base: t('Base'), deck: say('Main deck', 'Glavni špil'), sideboard: say('Sideboard', 'Rezerva') };
  const slots: Slot[] = pool ? ['leader', 'base', 'deck'] : ['leader', 'base', 'deck', 'sideboard'];
  const selectCard = (card: WorkshopCard) => <div className="wk-qty">
    <button type="button" disabled={!list[section][card.code]} onClick={() => change(card, -1)}
      aria-label={say('Remove ', 'Ukloni ') + identity(card)}><Minus size={15} /></button>
    <span>{list[section][card.code] || 0}{pool ? ' / ' + pool.counts[card.code] : ''}</span>
    <button type="button" disabled={full || remaining(card) <= 0} onClick={() => change(card, 1)}
      aria-label={say('Add ', 'Dodaj ') + identity(card)}><Plus size={15} /></button>
  </div>;
  return <fieldset className="wk-editor" disabled={busy} aria-busy={busy} data-panel={showList ? 'list' : 'cards'}>
    <div className="wk-toolbar">
      <input aria-label={t('Deck name')} value={list.name} maxLength={120} placeholder={defaultName}
        onChange={e => { setError(''); setList({ ...list, name: e.target.value }); }} />
      {pool ? <span className="wk-pool">{pool.cards[0].set} · {mode} · {(mode === 'Draft' ? DRAFT_ROUNDS : SEALED_PACKS) * PACK_SIZE} {say('cards', 'karata')}</span>
        : <select aria-label={say('Copy a deck', 'Kopiraj špil')} value="" onChange={e => copy(decks.find(d => d.id === e.target.value))}>
          <option value="" disabled>{say('Copy a deck…', 'Kopiraj špil…')}</option>
          <option value="clear">{say('Start from scratch', 'Kreni ispočetka')}</option>
          {decks.filter(d => d.supported !== false && d.cards?.length && !['Draft', 'Sealed'].includes(d.format || '')).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>}
      <button type="button" className="icon-button" disabled={!undo} title={say('Undo last change', 'Poništi poslednju izmenu')}
        aria-label={say('Undo last change', 'Poništi poslednju izmenu')} onClick={() => { if (undo) { setList(undo); setUndo(undefined); setError(''); } }}><Undo2 size={16}/></button>
    </div>
    <div className="wk-switch">
      <button type="button" aria-pressed={!showList} onClick={() => setShowList(false)}>{say('Cards', 'Karte')}</button>
      <button type="button" aria-pressed={showList} onClick={() => setShowList(true)}>{say('Your deck', 'Tvoj špil')} · {count}/{target}</button>
    </div>
    <div className="wk-workspace">
      <section className="wk-browser">
        <nav className="wk-tabs" aria-label={t('Deck contents')}>{slots.map(key => <button key={key} type="button" data-slot={key}
          aria-pressed={key === slot} onClick={() => selectSlot(key)}>{labels[key]}
          {key === 'deck' || key === 'sideboard' ? <small>{key === 'deck' ? count : sideCount}</small> : list[key] && <Check size={13}/>}</button>)}</nav>
        <Browser key={slot} cards={rows} slot={slot} limited={!!pool} deckAspects={identityAspects}
          render={card => <article key={card.code} data-type={card.type} data-code={card.code}
            data-selected={card === leader || card === base || !!list[section][card.code]}>
            <Face card={card} onInspect={onInspect} />
            {mainCard(card) ? selectCard(card) : <button type="button" className="wk-use" onClick={() => choose(card)}
              aria-label={say('Choose ', 'Izaberi ') + identity(card)}>{say('Choose', 'Izaberi')}<ArrowRight size={13}/></button>}
          </article>} />
      </section>
      <aside className="wk-list">
        <div className="wk-slots">{(['leader', 'base'] as const).map(key => {
          const card = cards.get(list[key]);
          return <div key={key}>
            {card && <button className="wk-thumb" type="button" {...bindCardHover(card)} onClick={() => onInspect(card)} aria-label={t('Inspect {name}', { name: identity(card) })}><CardArtwork card={card} decorative /></button>}
            <button type="button" className="wk-choose" onClick={() => selectSlot(key)}>
              <small>{labels[key]}</small><strong>{card?.name || say('Choose', 'Izaberi')}</strong>
              <span>{card?.aspects.map(aspectLabel).join(' · ') || '—'}</span>
            </button>
          </div>;
        })}</div>
        <div className="wk-curve" aria-label={t('Resource curve')}>{curve.map((value, cost) =>
          <div key={cost}><small>{value || ''}</small><i style={{ height: (value / Math.max(1, ...curve) * 25) + 'px' }} /><span>{cost === 7 ? '7+' : cost}</span></div>)}</div>
        <div className="wk-totals"><strong>{labels[section]}</strong><span>{section === 'deck' ? count + ' / ' + target : sideCount + ' / 10'}</span></div>
        <div className="wk-rows">
          {!sortedRows.length && <p>{section === 'sideboard' ? say('Add up to 10 reserve cards.', 'Dodaj do 10 rezervnih karata.') :
            say('Choose your leader and base. Use + to add cards or fill the remaining slots automatically.', 'Izaberi vođu i bazu. Dodaj karte tasterom + ili automatski dopuni špil.')}</p>}
          {sortedRows.map(card => <div key={card.code}>
            <button className="wk-name" type="button" {...bindCardHover(card)} title={identity(card)} onClick={() => onInspect(card)}>
              <span>{card.cost ?? '–'}</span><span>{card.name}<small>{card.subtitle || card.code}</small></span>
            </button>{selectCard(card)}
          </div>)}
        </div>
      </aside>
    </div>
    {error && <p role="alert" className="wk-error"><CircleAlert size={16}/>{error}</p>}
    <footer className="wk-actions">
      <div aria-live="polite"><Layers3 size={16}/><strong>{count}/{target}</strong><small>{pool ? mode : labels.sideboard + ' ' + sideCount + '/10'}</small></div>
      <button type="button" className="secondary-button" disabled={!base || !leader || count >= target} onClick={() => {
        edit(fill(list, cards, pool)); selectSlot('deck'); setShowList(true);
      }}><Sparkles size={15}/>{say('Auto-fill', 'Dopuni')}</button>
      {!pool && <select value={seat} aria-label={t('After saving')} onChange={e => setSeat(e.target.value as Seat)}>
        <option value="human">{t('Use as my deck')}</option><option value="bot">{t('Use as AI deck')}</option></select>}
      <button type="button" className="primary-button" disabled={!ready || busy} onClick={() => void save()}>
        {busy ? <LoaderCircle className="spin" size={15}/> : <Check size={15}/>}
        {busy ? t('Saving…') : pool ? say('Use both decks', 'Koristi oba špila') : t('Save deck')}
      </button>
    </footer>
  </fieldset>;
}

function Browser({ cards, slot, limited, deckAspects, render }: {
  cards: WorkshopCard[]; slot: Slot; limited: boolean; deckAspects: string[]; render: (card: WorkshopCard) => React.ReactNode;
}) {
  const say = useCopy();
  const [query, setQuery] = useState('');
  const [set, setSet] = useState('');
  const [type, setType] = useState('');
  const [cost, setCost] = useState('');
  const [aspect, setAspect] = useState('');
  const [page, setPage] = useState(0);
  const main = slot === 'deck' || slot === 'sideboard';
  const indexed = useMemo(() => cards.filter(card => main ? mainCard(card) : slot === card.type).map(card =>
    ({ card, text: fold([card.code, card.name, card.subtitle, card.text, card.pilotText, ...(card.traits || [])].join(' ')) })), [cards, main, slot]);
  const sets = [...new Set(indexed.map(({ card }) => card.set))];
  const terms = fold(query).trim().split(/\s+/);
  const results = indexed.filter(({ card, text }) =>
    (!set || card.set === set) && (!type || card.type === type) &&
    (!cost || Math.min(card.cost ?? 0, 7) === Number(cost)) &&
    (!aspect || (aspect === 'fit' ? !aspectGap(card, deckAspects) : card.aspects.includes(aspect))) &&
    terms.every(term => text.includes(term)));
  const pages = Math.ceil(results.length / PAGE);
  const current = Math.max(0, Math.min(page, pages - 1));
  const change = (setter: (s: string) => void) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setPage(0); setter(e.target.value);
  };
  return <>
    <div className="wk-filters">
      <label><Search size={16}/><input type="search" maxLength={120} aria-label={t('Search all cards')} placeholder={t('Name, card code or rules text')} value={query} onChange={change(setQuery)} /></label>
      {!limited && <select aria-label={t('Card set')} value={set} onChange={change(setSet)}><option value="">{t('All sets')}</option>
        {sets.map(value => <option key={value} value={value}>{value}</option>)}</select>}
      <select aria-label={t('Deck aspects')} value={aspect} onChange={change(setAspect)}>
        <option value="">{say('All aspects', 'Svi aspekti')}</option>
        {main && !!deckAspects.length && <option value="fit">{say('In aspect', 'U aspektu')}</option>}
        {aspects.map(a => <option key={a} value={a}>{aspectLabel(a)}</option>)}
      </select>
      {main && <><select aria-label={t('Card type')} value={type} onChange={change(setType)}><option value="">{t('All types')}</option>
        {['unit', 'upgrade', 'event'].map(k => <option key={k} value={k}>{aspectLabel(k)}</option>)}</select>
        <select aria-label={t('Resource cost')} value={cost} onChange={change(setCost)}><option value="">{say('Cost', 'Cena')}</option>
          {Array.from({ length: 8 }, (_, i) => <option key={i} value={i}>{i === 7 ? '7+' : i}</option>)}</select></>}
    </div>
    <div className="wk-grid" key={[query, set, aspect, type, cost, current].join('|')}>
      {results.slice(current * PAGE, (current + 1) * PAGE).map(({ card }) => render(card))}
      {!results.length && <div className="wk-state"><p>{t('No cards match these filters.')}</p><button type="button" className="text-button" onClick={() => {
        setSet(''); setQuery(''); setType(''); setCost(''); setAspect(''); setPage(0);
      }}>{t('Clear filters')}</button></div>}
    </div>
    <div className="wk-pages"><span aria-live="polite">{t('{count} matching printings', {count: results.length})}</span>
      {pages > 1 && <><button type="button" className="icon-button" disabled={current <= 0} aria-label={t('Previous')} onClick={() => setPage(current - 1)}><ChevronLeft size={16}/></button>
        <span>{current + 1} / {pages}</span><button type="button" className="icon-button" disabled={current >= pages - 1} aria-label={t('Next')} onClick={() => setPage(current + 1)}><ChevronRight size={16}/></button></>}
    </div>
  </>;
}
