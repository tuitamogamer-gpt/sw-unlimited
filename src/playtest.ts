/// <reference types="vite/client" />

// The game is server-driven. Only inspect rendered information, never the
// session checkpoint. A turn advances through legal inputs, not elapsed time.
declare global {
  interface Window {
    render_game_to_text?: () => string;
    advanceTime?: (ms: number) => Promise<void>;
  }
}

const label = (element: HTMLElement) => element.getAttribute('aria-label') || element.innerText.trim();
const visible = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
  .filter(element => element.getClientRects().length && !element.closest('[inert]'));

if (import.meta.env.DEV) {
  window.render_game_to_text = () => {
    const game = document.querySelector<HTMLElement>('.game-shell');
    const dialog = visible('[role=dialog]').at(-1);
    const board = game ? {
      stage: game.dataset.stage, round: visible('.round-label').map(label),
      bases: visible('.base-panel').map(label), resources: visible('.resource-mini strong').map(label),
      units: visible('.arena .game-card-click').map(label), hand: visible('.hand-card .game-card-click').map(label),
      prompt: visible('.prompt-copy').map(label),
    } : {
      leaders: visible('.combatant-select h3').map(label),
      level: document.querySelector<HTMLSelectElement>('#difficulty')?.value,
      decks: visible('.deck-tile').length,
    };
    const buttons = visible('button:enabled').filter(button => dialog ? dialog.contains(button)
      : button.matches('.hero-actions button,.mode-switcher button,.prompt-panel button,.playback-controls button,.training-next,.training-exit'));
    return JSON.stringify({ mode: game ? 'battle' : 'lobby', ...board,
      dialog: dialog?.getAttribute('aria-label'), coordinates: 'CSS px, top left origin, x right, y down',
      buttons: buttons.map(button => {
        const box = button.getBoundingClientRect();
        return { label: label(button), x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
      }),
    });
  };
  window.advanceTime ??= async ms => {
    for (const motion of document.getAnimations()) {
      if (motion.playState === 'running' && typeof motion.currentTime === 'number') motion.currentTime += ms;
    }
    await new Promise(resolve => requestAnimationFrame(resolve));
  };
}

export {};
