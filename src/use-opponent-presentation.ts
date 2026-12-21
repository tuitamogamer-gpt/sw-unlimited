import { useEffect, useRef, useState } from 'react';
import type { GameView, PublicPlayEvent } from './types';
import { newBattlePresentations, DAMAGE_PRESENTATION_MS, OPPONENT_PREVIEW_MS, withUnrevealedPlaysHidden } from './opponent-presentation';
import type { BattlePresentation } from './opponent-presentation';

export type BattleSpeed = 'normal' | 'fast' | 'instant';

type StepResult = 'next' | 'skip' | 'cancel';
type Frame = {
  step: BattlePresentation;
  position: number;
  total: number;
  damageClosing: boolean;
  survivorIds: ReadonlySet<string>;
  start: () => void;
  finish: (result: StepResult) => void;
};

export function useOpponentPresentation(speed: BattleSpeed = 'normal') {
  const previewMs = speed === 'fast' ? 1200 : OPPONENT_PREVIEW_MS;
  const damageMs = speed === 'fast' ? 800 : DAMAGE_PRESENTATION_MS;
  const [frame, setFrame] = useState<Frame | null>(null);
  const pending = useRef<Frame | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current?.finish('cancel');
    };
  }, []);

  // Count the hold from the committed frame. The play spotlight starts its
  // own countdown only after the artwork or fallback is readable.
  useEffect(() => {
    if (frame?.step.kind === 'damage') frame.start();
  }, [frame]);

  const present = async (before: GameView, after: GameView, restored: boolean, showFrame: (view: GameView, revealed: PublicPlayEvent) => void) => {
    if (!mounted.current) return false;
    const steps = newBattlePresentations(before, after, restored);
    if (!steps.length) return true;
    const plays = steps.flatMap(step => step.kind === 'play' ? [step.event] : []);
    const survivorIds = new Set(Object.values(after.players).flatMap(player => [...player.ground, ...player.space]).map(card => card.uuid));
    const revealedIds = new Set<string>();
    let revealedPlays = 0;
    for (const [index, step] of steps.entries()) {
      // Each callback belongs to a single step. A late image load or a click
      // coinciding with timer expiry must never advance the following step.
      const result = speed === 'instant' ? 'skip' : await new Promise<StepResult>(resolve => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const active: Frame = {
          step, position: index + 1, total: steps.length, survivorIds,
          damageClosing: steps[index + 1]?.kind !== 'damage',
          start() {
            if (pending.current !== active || timer !== undefined) return;
            timer = setTimeout(() => active.finish('next'), step.kind === 'play' ? previewMs : damageMs);
          },
          finish(action) {
            if (pending.current !== active) return;
            clearTimeout(timer);
            pending.current = null;
            resolve(action);
          },
        };
        pending.current = active;
        setFrame(active);
      });
      if (result === 'cancel' || !mounted.current) return false;
      if (result === 'skip') {
        // The caller installs the authoritative result. Follow the last
        // surviving play on mobile, without rendering intermediate boards.
        const last = plays.slice(revealedPlays).reverse().find(play => survivorIds.has(play.card.uuid));
        if (last) showFrame(after, last);
        break;
      }
      if (step.kind === 'play') {
        revealedIds.add(step.event.card.uuid);
        revealedPlays++;
        showFrame(withUnrevealedPlaysHidden(after, plays.slice(revealedPlays), revealedIds, before), step.event);
      }
    }
    setFrame(null);
    return true;
  };

  const preview = frame?.step.kind === 'play' ? frame.step.event : null;
  const damagePreview = frame?.step.kind === 'damage' ? frame.step.events : null;
  const onPreviewReady = (id: string) => { if (preview?.id === id) frame?.start(); };
  const playback = frame && {
    position: frame.position, total: frame.total,
    onNext: () => frame.finish('next'), onSkipAll: () => frame.finish('skip'),
  };
  return {
    preview, damagePreview, damageClosing: frame?.damageClosing, survivorIds: frame?.survivorIds,
    present, onPreviewReady, previewMs, damageMs, playback,
  };
}
