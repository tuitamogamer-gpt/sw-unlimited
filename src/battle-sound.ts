import { useEffect, useRef } from 'react';
import type { GameView } from './types';

// A short envelope avoids clicks at the edges of each synthesized note.
function note(ctx: AudioContext, from: number, to: number, length: number, gain: number, delay = 0) {
  const start = ctx.currentTime + delay;
  const tone = ctx.createOscillator(), volume = ctx.createGain();
  tone.type = 'sine';
  tone.frequency.setValueAtTime(from, start);
  tone.frequency.exponentialRampToValueAtTime(to, start + length);
  volume.gain.setValueAtTime(0, start);
  volume.gain.linearRampToValueAtTime(gain, start + .008);
  volume.gain.exponentialRampToValueAtTime(.0001, start + length);
  tone.connect(volume).connect(ctx.destination);
  tone.start(start);
  tone.stop(start + length);
}

export function useBattleSound(enabled: boolean, game: GameView | null, previewId?: string, hitId?: string, duration = 1600) {
  const audio = useRef<AudioContext | null>(null);
  // Start only on a gesture. A muted game never needs a context.
  useEffect(() => {
    if (!enabled || typeof AudioContext === 'undefined') return;
    const unlock = () => {
      try {
        const ctx = audio.current ??= new AudioContext();
        if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      } catch { /* Devices without an audio output can play silently. */ }
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, [enabled]);

  useEffect(() => {
    if (previewId && audio.current) note(audio.current, 290, 780, .21, .06);
  }, [previewId]);
  useEffect(() => {
    if (!hitId) return;
    const timer = setTimeout(() => {
      const ctx = audio.current;
      if (!ctx) return;
      note(ctx, 176, 46, .34, .19);
      note(ctx, 640, 90, .16, .06);
    }, duration * .27);
    return () => clearTimeout(timer);
  }, [hitId, duration]);

  const previous = useRef<GameView | null>(null);
  useEffect(() => {
    const last = previous.current;
    previous.current = game;
    const ctx = audio.current;
    if (!ctx || !game || game.id !== last?.id || !last) return;
    if (game.winnerIds.length && !last.winnerIds.length) {
      const melody = game.winnerIds.includes(game.viewerId) ? [392, 494, 587, 784] : [330, 294, 220];
      melody.forEach((pitch, i) => note(ctx, pitch, pitch, .58, .07, .12 * i));
    } else if (last.round !== game.round) {
      note(ctx, 330, 330, .38, .07);
      note(ctx, 494, 494, .4, .06, .11);
    } else if (game.publicPlayEvents?.at(-1)?.id !== last.publicPlayEvents?.at(-1)?.id
        && game.publicPlayEvents?.at(-1)?.playerId === game.viewerId) {
      note(ctx, 475, 185, .16, .08);
    } else if (game.prompt.stage === 'resource' && game.prompt.selectedCardIds.length > last.prompt.selectedCardIds.length) {
      note(ctx, 620, 880, .11, .05);
    }
  }, [game]);
}
