import { useCallback, useEffect, useState } from 'react';
import { Castle, ChevronsUp, Compass, Crown, Flame, Gem, Orbit, Rocket, Shield, Zap } from 'lucide-react';
import type { Card } from '../types';
import { t } from '../i18n';
import './card-artwork.css';

export type CardFace = 'front' | 'back';

export function activeCardFace(card: Partial<Card>): CardFace {
  return card.backImage && (card.deployed || card.image === card.backImage) ? 'back' : 'front';
}

export function cardImage(card: Partial<Card>, face: CardFace = activeCardFace(card)): string | undefined {
  if (card.hidden) return undefined;
  if (face === 'back') return card.backImage || card.image;
  if (card.frontImage) return card.frontImage;
  if (card.image && card.image !== card.backImage) return card.image;
  if (card.code) {
    const [set, number] = card.code.split('_');
    if (set && number) return `https://cdn.swu-db.com/images/cards/${set.toUpperCase()}/${number}.png`;
  }
  return card.image;
}

export function isLandscapeCard(card: Card, face: CardFace = activeCardFace(card)): boolean {
  const type = (card.type || '').toLowerCase();
  const leader = type.includes('leader') && !type.includes('nonleader');
  return type.includes('base') || (face === 'front' && (leader || !!card.backImage));
}

export function cardType(card: Partial<Card>): 'leader' | 'base' | 'unit' | 'event' | 'upgrade' | 'card' {
  const type = (card.type || '').toLowerCase();
  if (type.includes('base')) return 'base';
  if (type.includes('upgrade')) return 'upgrade';
  if (type.includes('leader') && !type.includes('nonleader')) return 'leader';
  if (type.includes('unit')) return 'unit';
  if (type.includes('event')) return 'event';
  return 'card';
}

const SYMBOLS = { leader: Compass, base: Castle, unit: Rocket, event: Zap, upgrade: ChevronsUp, card: Orbit };
const LEADER_SYMBOLS = new Map([['command', Crown], ['vigilance', Shield], ['aggression', Flame], ['cunning', Gem]]);

interface ArtProps {
  card?: Partial<Card>;
  face?: CardFace;
  className?: string;
  decorative?: boolean;
  eager?: boolean;
  leaderArt?: boolean;
  cropped?: boolean;
}

/** A local, aspect-coloured card face while the network image is unavailable.
 * Hidden cards deliberately supply no metadata, even to the decorative layers. */
function OrbitalArt({ card, className = '', decorative, cropped }: ArtProps) {
  const visible = card?.hidden ? undefined : card;
  const aspects = visible?.aspects?.map(value => value.toLowerCase()) || [];
  const aspect = aspects.find(value => !['heroism', 'villainy'].includes(value)) || aspects[0];
  const type = cardType(visible || {});
  const Emblem = type === 'leader' ? LEADER_SYMBOLS.get(aspect) || Compass : SYMBOLS[type];
  const name = card?.hidden ? t('Hidden card') : visible?.name || t('Card');
  return <div className={`orbital-art ${cropped ? 'card-art-fallback' : 'inspector-art-fallback'} ${className}`}
    data-aspect={aspect} data-villainy={aspects.includes('villainy') || undefined}
    role={decorative ? undefined : 'img'} aria-hidden={decorative} aria-label={decorative ? undefined : name}>
    <div className="orbital-seal" aria-hidden="true"><Emblem strokeWidth={1.35} /></div>
    <div className="orbital-caption" aria-hidden="true">
      <strong>{name}</strong>
      {visible?.subtitle && <small>{visible.subtitle}</small>}
    </div>
    {visible?.code && <div className="orbital-code" aria-hidden="true">{visible.code.replace('_', ' · ')}</div>}
  </div>;
}

/** Keyed by URL so a failed request never masks the next face or deck.
 * Cached images paint immediately. Slow requests retain their local face and
 * lazy-loading position. An offline failure retries once connectivity returns. */
function CardMedia({ url, ...props }: ArtProps & { url?: string }) {
  const { card, face, className = '', decorative, eager, leaderArt } = props;
  const [status, setStatus] = useState<'pending' | 'ready' | 'revealed' | 'failed'>('pending');
  const attach = useCallback((node: HTMLImageElement | null) => {
    if (node?.complete && node.naturalWidth > 0) setStatus('ready');
  }, []);
  useEffect(() => {
    if (status !== 'failed') return;
    const retry = () => setStatus('pending');
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [status]);
  if (!url || status === 'failed') return <OrbitalArt {...props} />;
  const pending = status === 'pending';
  const alt = `${card?.name || t('Card')}${face === 'back' ? ` · ${t('Unit side')}` : ''}`;
  return <>
    <img ref={attach} className={`card-image ${leaderArt ? 'art-leader' : ''} ${status === 'revealed' ? 'is-revealed' : ''} ${className}`}
      src={url} alt={decorative ? '' : alt} data-art-pending={pending || undefined}
      loading={eager ? 'eager' : 'lazy'} decoding={eager ? 'auto' : 'async'} fetchPriority={eager ? 'high' : 'auto'} draggable={false}
      onLoad={() => setStatus(old => old === 'ready' ? old : 'revealed')} onError={() => setStatus('failed')} />
    {pending && <OrbitalArt {...props} decorative />}
  </>;
}

export function CardArtwork({ card, face, className = '', decorative = false, eager = false }: {
  card: Card;
  face?: CardFace;
  className?: string;
  decorative?: boolean;
  eager?: boolean;
}) {
  const url = cardImage(card, face);
  return <CardMedia key={url} url={url} card={card} face={face} className={className} decorative={decorative} eager={eager} />;
}

/** Lobby and battlefield artwork. `leaderArt` shows the leader side and lets
 * the stylesheet zoom into its illustration instead of the printed rules box. */
export function CardImage({ card, className = '', decorative = false, leaderArt = false }: {
  card?: Partial<Card>;
  className?: string;
  decorative?: boolean;
  leaderArt?: boolean;
}) {
  const url = card && cardImage(card, leaderArt ? 'front' : undefined);
  return <CardMedia key={url} url={url} card={card} className={className} decorative={decorative} leaderArt={leaderArt} cropped />;
}
