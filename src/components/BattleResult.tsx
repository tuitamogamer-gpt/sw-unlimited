import { ArrowRight, Crown, Orbit, RotateCcw, Shield } from 'lucide-react';
import type { GameView, Player } from '../types';
import { t } from '../i18n';
import { MatchReviewSummary } from './MatchReview';
import './battle-result.css';

function BaseResult({ player, enemy }: { player: Player; enemy?: boolean }) {
  const base = player.base;
  const hp = Math.max(0, base.remainingHp ?? (base.hp || 30) - (base.damage || 0));
  return <div className={enemy ? 'opposing' : ''}>
    <span>{t(enemy ? 'Opponent' : 'You')}</span>
    <strong><Shield size={15} />{hp} <small>{t('HP')}</small></strong>
    <span>{base.name}</span>
  </div>;
}

interface ResultProps {
  game: GameView;
  busy: boolean;
  review: () => void;
  restart: () => void;
  close: () => void;
}

export function BattleResult({ game, busy, review, restart, close }: ResultProps) {
  const draw = game.winnerIds.length > 1;
  const won = !draw && game.winnerIds.includes('human');
  const Mark = draw ? Orbit : won ? Crown : Shield;
  return <div className="victory-content" data-outcome={draw ? 'draw' : won ? 'win' : 'loss'}>
    <div className={`victory-symbol ${won ? 'won' : ''}`}><Mark size={42} /></div>
    <span className="eyebrow">{t('Round {round}', { round: game.round })}</span>
    <h2>{t(draw ? 'RAVNOTEŽA U GALAKSIJI.' : won ? 'POBJEDA JE TVOJA.' : 'GALAKSIJA PAMTI HRABRE.')}</h2>
    <div className="final-bases">
      <BaseResult player={game.players.human} />
      <BaseResult player={game.players.bot} enemy />
    </div>
    {game.review && <MatchReviewSummary review={game.review} onOpen={review} />}
    <button className="primary-button" onClick={restart} disabled={busy}><RotateCcw size={17} /> {t('Nova partija')}</button>
    <button className="text-button" onClick={close}>{t('Pregledaj završno stanje ')}<ArrowRight size={15} /></button>
  </div>;
}
