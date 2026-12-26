import type { PointerEvent } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowRight, ChevronDown, CircleHelp, LoaderCircle, Radio, Shuffle, Swords } from 'lucide-react';
import type { Deck } from '../types';
import { t } from '../i18n';
import { CardArtwork, CardImage } from './CardArtwork';
import { useCardHover } from './CardHoverPreview';

export const DIFFICULTIES = [
  { id: 'easy', label: 'Kadet', detail: 'Simpler tactics with more varied choices. A good place to learn.' },
  { id: 'normal', label: 'Zapovjednik', detail: 'Weighs tempo, threats and card value.' },
  { id: 'hard', label: 'Veliki admiral', detail: 'Plans resources, combat and card synergies.' },
];

type Seat = 'human' | 'bot';

interface SetupProps {
  selected?: Deck;
  opponent?: Deck;
  slot: Seat;
  chooseSlot: (slot: Seat) => void;
  difficulty: string;
  setDifficulty: (difficulty: string) => void;
  swap: () => void;
  shuffle: () => void;
  start: () => void;
  resume?: () => void;
  busy: boolean;
  launchDisabled: boolean;
  inspectDeck: (deck: Deck, seat: Seat) => void;
}

// Keep the foil highlight local to the card. Pointer movement never renders the rest of the lobby.
function tiltCard(event: PointerEvent<HTMLButtonElement>) {
  if (event.pointerType !== 'mouse' || !matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches) return;
  const card = event.currentTarget;
  const box = card.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width;
  const y = (event.clientY - box.top) / box.height;
  card.style.setProperty('--tilt-x', (0.5 - y) * 12 + 'deg');
  card.style.setProperty('--tilt-y', (x - 0.5) * 14 + 'deg');
  card.style.setProperty('--glint-x', x * 100 + '%');
  card.style.setProperty('--glint-y', y * 100 + '%');
}

function ShowcaseCard({ deck, side, inspect }: { deck?: Deck; side: Seat; inspect: (deck: Deck, side: Seat) => void }) {
  const leader = deck?.leader;
  const back = !!leader?.backImage;
  return <button type="button" className={`hero-card hero-card-${side} ${back ? '' : 'hero-portrait'}`}
    key={deck?.id} onPointerMove={tiltCard} onPointerLeave={e => {
      for (const key of ['--tilt-x', '--tilt-y', '--glint-x', '--glint-y']) e.currentTarget.style.removeProperty(key);
    }} disabled={!deck} onClick={() => deck && inspect(deck, side)}
    aria-label={t('View deck · {name}', { name: deck?.name || '…' })}>
    {leader && back ? <CardArtwork card={leader} face="back" decorative eager /> : <CardImage card={leader} leaderArt decorative />}
  </button>;
}

function SeatPicker({ deck, enemy = false, active, choose }: { deck?: Deck; enemy?: boolean; active: boolean; choose: () => void }) {
  const { bindCardHover } = useCardHover();
  return <button type="button" {...bindCardHover(deck?.leader, { face: 'front' })}
    className={`combatant-select ${enemy ? 'enemy' : ''} ${active ? 'selected' : ''}`} aria-pressed={active} onClick={choose}>
    <div className={`combatant-portrait ${enemy ? '' : 'friendly'}`}><CardImage card={deck?.leader} decorative leaderArt /></div>
    <div>
      <span className="eyebrow"><span className={enemy ? 'enemy-dot' : 'friendly-dot'} />{t(enemy ? 'AI PROTIVNIK' : 'TVOJ ŠPIL')}</span>
      <h3>{deck?.leader?.name || t(enemy ? 'Odaberi protivnika' : 'Odaberi zapovjednika')}</h3>
      <p>{(deck?.custom ? deck.name : deck?.setName || deck?.name) || t('Učitavanje arhive…')}</p>
    </div>
    <span className="combatant-change"><span>{t('Change')}</span><ArrowDown size={15} /></span>
  </button>;
}

export function MatchSetup({ selected, opponent, slot, chooseSlot, difficulty, setDifficulty, swap, shuffle, start, resume, busy, launchDisabled, inspectDeck }: SetupProps) {
  const playerHp = selected?.baseHealth ?? selected?.base?.hp;
  const enemyHp = opponent?.baseHealth ?? opponent?.base?.hp;
  const level = DIFFICULTIES.find(item => item.id === difficulty) || DIFFICULTIES[1];
  return <>
    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow hero-eyebrow"><span className="signal-line" />{t('SOLO BATTLE')}<i />1V1</div>
        <h1>{t('COMMAND THE')}<br /><span>{t('GALAXY')}</span></h1>
        <p>{t('Choose your deck and face a tactical AI in Star Wars: Unlimited.')}</p>
        <div className="hero-actions">
          {resume && <button className="resume-button primary-button" onClick={resume} disabled={busy}><Radio size={18} />{t('Resume last game')}</button>}
          <button className={`launch-button ${resume ? 'secondary-button' : 'primary-button'}`} onClick={start} disabled={launchDisabled}>
            {busy ? <LoaderCircle className="spin" size={19} /> : <Swords size={20} />}
            {busy ? t('Priprema bojišta…') : t('Započni bitku')}{!busy && <ArrowRight size={18} />}
          </button>
          <button className="shuffle-match secondary-button" onClick={shuffle} disabled={busy || !selected || !opponent}
            aria-label={t('Random matchup')} title={t('Random matchup')}><Shuffle size={18} /><span>{t('Random matchup')}</span></button>
        </div>
      </div>
      <div className="hero-art">
        <ShowcaseCard deck={selected} side="human" inspect={inspectDeck} />
        <div className="hero-vs" aria-hidden="true"><span>VS</span></div>
        <ShowcaseCard deck={opponent} side="bot" inspect={inspectDeck} />
      </div>
    </section>
    <section className="mission-panel" aria-label={t('Postavljanje partije')}>
      <div className="mission-content">
        <SeatPicker deck={selected} active={slot === 'human'} choose={() => chooseSlot('human')} />
        <button type="button" className="versus swap-decks" aria-label={t('Swap decks')} title={t('Swap decks')} disabled={busy || !selected || !opponent} onClick={swap}>
          <ArrowLeftRight size={18} />
        </button>
        <SeatPicker deck={opponent} enemy active={slot === 'bot'} choose={() => chooseSlot('bot')} />
        <div className="mission-launch">
          <label htmlFor="difficulty" className="eyebrow">
            <span className="level-signal" aria-hidden="true">{DIFFICULTIES.map((item, i) =>
              <i key={item.id} className={i <= DIFFICULTIES.indexOf(level) ? 'on' : ''} />)}</span>
            {t('RAZINA PROTIVNIKA')}
          </label>
          <div className="select-wrap">
            <select id="difficulty" aria-describedby="difficulty-detail" value={difficulty} onChange={e => setDifficulty(e.target.value)}>
              {DIFFICULTIES.map(item => <option value={item.id} key={item.id}>{t(item.label)}</option>)}
            </select>
            <ChevronDown size={16} />
          </div>
          <small id="difficulty-detail">{t(level.detail)}</small>
        </div>
      </div>
      {playerHp && enemyHp && playerHp !== enemyHp && <p className="base-health-note" role="status">
        <CircleHelp size={15} />{t('Different base health: you {yourHp} HP · opponent {enemyHp} HP.', { yourHp: playerHp, enemyHp })}
      </p>}
    </section>
  </>;
}
