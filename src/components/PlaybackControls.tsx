import { useEffect } from 'react';
import { FastForward, SkipForward } from 'lucide-react';
import { t } from '../i18n';
import './playback-controls.css';

type PlaybackControlsProps = {
  position: number;
  total: number;
  onNext: () => void;
  onSkipAll: () => void;
};

/** Outside the inert table and the live region, so a step remains readable
 * and a click can only affect these controls. Never steal button focus. */
export function PlaybackControls({ position, total, onNext, onSkipAll }: PlaybackControlsProps) {
  const more = position < total;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== 'ArrowRight' && event.key !== 'End') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) (event.key === 'End' ? onSkipAll : onNext)();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onNext, onSkipAll]);

  return <div className="playback-controls">
    <div className="playback-buttons">
      {total > 1 && <span className="playback-index">{position} / {total}</span>}
      <button type="button" onClick={onNext} aria-keyshortcuts="ArrowRight">
        <SkipForward size={15} aria-hidden="true" />
        {t(more ? 'Next preview' : 'Skip preview')}
        <kbd aria-hidden="true">→</kbd>
      </button>
      {more && <button type="button" onClick={onSkipAll} aria-keyshortcuts="End">
        <FastForward size={15} aria-hidden="true" />{t('Skip all')}<kbd aria-hidden="true">End</kbd>
      </button>}
    </div>
  </div>;
}
