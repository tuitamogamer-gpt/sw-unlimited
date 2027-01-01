import type { Card, GameView } from '../types';
import { t } from '../i18n';
import { CardArtwork, isLandscapeCard } from './CardArtwork';

/** Show only public plays. Before the first play, preview the viewer's opening hand. */
export function BattleFocus({ game, inspect }: { game: GameView; inspect: (card: Card) => void }) {
  const recent = game.publicPlayEvents?.filter(event => !event.card.hidden).slice(-2) || [];
  const { leader, hand: ownHand } = game.players.human;
  const hand = ownHand.filter(card => !card.hidden);
  const selected = hand.filter(card => card.selected);
  const cards = recent.length ? recent.map(event => event.card)
    : selected.length ? selected.slice(-2) : hand.slice(0, 2).reverse();
  if (!cards.length && leader && !leader.hidden) cards.push(leader);
  const label = recent.length ? t('Last played') : hand.length ? t('Your hand') : t('Leader');

  return <section className="battle-focus" aria-label={label}>
    <div className="focus-stack">
      {cards.map((card, i) => <button type="button" key={recent[i]?.id || card.uuid}
        className={isLandscapeCard(card) ? 'focus-landscape' : undefined}
        aria-label={`${recent.length === 2 && i === 0 ? t('Previous play') : label} · ${card.name || t('Card')}`}
        onClick={() => inspect(card)}>
        <CardArtwork card={card} decorative />
      </button>)}
      <span>{label}</span>
    </div>
  </section>;
}
