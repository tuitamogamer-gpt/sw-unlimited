import { useCallback, useEffect, useRef, useState } from 'react';
import type { Deck, GameAction, GameView, SavedCustomDeck } from './types';

type Seat = { code: string; key: string };
type Snapshot = { code: string; status: 'waiting' | 'playing'; revision: number; expiresAt: number; view?: GameView };
type Options = { scope: string; onView: (game: GameView) => void; onExit: () => void };
export const validRoom = (code: string) => /^[A-HJ-NP-Z2-9]{12}$/.test(code);

function storedSeat(key: string): Seat | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (saved && validRoom(saved.code) && /^[a-f0-9]{64}$/.test(saved.key)) return saved;
  } catch { /* A blocked storage area does not prevent playing in this tab. */ }
  return null;
}

function newKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('');
}

async function request(path: string, payload: object): Promise<Snapshot> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 24_000);
  try {
    const response = await fetch('/api/rooms/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      cache: 'no-store', redirect: 'error', body: JSON.stringify(payload), signal: controller.signal,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error || 'ROOM_FAILED');
    if (path === 'leave' ? data?.status !== 'closed' : !validRoom(data?.code) || !Number.isSafeInteger(data.revision)) {
      throw new Error('ROOM_FAILED');
    }
    return data;
  } finally { window.clearTimeout(timeout); }
}

export function useRooms(options: Options) {
  const callbacks = useRef(options);
  callbacks.current = options;
  const storageKey = 'swu-private-seat:' + options.scope;
  const [seat, setSeat] = useState(() => storedSeat(storageKey));
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [isOpen, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const epoch = useRef(0);
  const active = !!snapshot?.view;
  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => {
    if (pending.current) return;
    epoch.current++;
    setOpen(false);
    setError('');
  }, []);
  useEffect(() => () => { epoch.current++; }, []);

  function remember(value: Seat | null) {
    setSeat(value);
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
      else sessionStorage.removeItem(storageKey);
    } catch { /* The in-memory seat remains active. */ }
  }
  function accept(next: Snapshot) {
    setError('');
    setSnapshot(next);
    if (next.view) {
      if (!active) { setOpen(false); window.scrollTo({ top: 0 }); }
      callbacks.current.onView(next.view);
    }
  }
  function exit() {
    remember(null);
    setSnapshot(null);
    if (active) callbacks.current.onExit();
  }
  function failed(reason: unknown) {
    const code = reason instanceof Error && reason.message.startsWith('ROOM_') ? reason.message : 'ROOM_NETWORK';
    if (code === 'ROOM_GONE' || code === 'ROOM_AUTH') exit();
    setError(code);
    setOpen(true);
  }
  async function run(work: (current: () => boolean) => Promise<void>) {
    if (pending.current) return;
    const serial = ++epoch.current;
    const current = () => serial === epoch.current;
    pending.current = true;
    setBusy(true);
    setError('');
    try { await work(current); }
    catch (reason) { if (current()) failed(reason); }
    finally { pending.current = false; if (current()) setBusy(false); }
  }

  // A poll may overlap a local move. Only the response of the newest operation
  // is accepted. Pausing the waiting dialog also stops automatic game entry.
  useEffect(() => {
    if (!seat || !snapshot || busy || (!active && !isOpen) || snapshot.view?.winnerIds.length) return;
    const serial = epoch.current;
    let disposed = false;
    let timer: number;
    let failures = 0;
    const schedule = () => {
      const delay = document.hidden ? 8000 : snapshot.view?.prompt.active ? 3500 : 1600;
      timer = window.setTimeout(poll, failures ? 4500 : delay);
    };
    const valid = () => !disposed && serial === epoch.current;
    async function poll() {
      try {
        const next = await request('state', { ...seat, after: snapshot?.revision });
        if (!valid()) return;
        if (next.view) { accept(next); return; }
        if (failures) setError('');
        failures = 0;
      } catch (reason) {
        if (!valid()) return;
        if (reason instanceof Error && ['ROOM_GONE', 'ROOM_AUTH'].includes(reason.message)) { failed(reason); return; }
        if (++failures === 2) failed(reason);
      }
      schedule();
    }
    schedule();
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [seat, snapshot, busy, active, isOpen]);

  function start(deck: Deck, code = '') {
    return run(async current => {
      const key = newKey();
      const choice = deck.custom ? { playerDeck: (deck as SavedCustomDeck).recipe } : { deckId: deck.id };
      // Save a joining seat before the request. If its reply is lost, the same
      // tab can retrieve its committed seat without trying to join twice.
      if (code) remember({ code, key });
      try {
        const next = await request(code ? 'join' : 'create', { code, key, ...choice });
        if (!current()) return;
        remember({ code: next.code, key });
        accept(next);
      } catch (reason) {
        if (current() && code && reason instanceof Error && ['ROOM_INPUT', 'ROOM_FULL', 'ROOM_DECK', 'ROOM_LIMIT', 'ROOM_STORE'].includes(reason.message)) remember(null);
        throw reason;
      }
    });
  }
  function resume() {
    return run(async current => {
      if (!seat) return;
      const latest = await request('state', seat);
      if (current()) { accept(latest); if (latest.view) setOpen(false); }
    });
  }
  function leave() {
    return run(async current => {
      if (!seat) return;
      await request('leave', seat);
      if (current()) { exit(); setOpen(false); }
    });
  }
  function pause() {
    if (pending.current) return;
    close();
    setSnapshot(null);
    if (active) callbacks.current.onExit();
  }
  function act(action: GameAction) {
    return run(async current => {
      if (!seat || !snapshot?.view) return;
      try {
        const next = await request('actions', { ...seat, revision: snapshot.revision,
          action: { ...action, version: snapshot.view.version } });
        if (current()) accept(next);
      } catch (reason) {
        // Never replay an uncertain move. Read the room's committed revision.
        if (!current()) return;
        const latest = await request('state', seat);
        if (!current()) return;
        accept(latest);
        if (latest.revision === snapshot.revision) throw reason;
      }
    });
  }
  return { isOpen, open, close, saved: !!seat, code: seat?.code, snapshot, active, start, resume, leave, pause, act, busy, error };
}
