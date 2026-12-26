import { useEffect, useRef, useState } from 'react';
import { Check, Maximize, Minimize, Pause, Play } from 'lucide-react';
import { t } from '../i18n';
import './scenery.css';

const worlds = [
  { id: 'glacier', name: 'Glacier outpost', ground: '/glacier.webp', space: '/aurora.webp' },
  { id: 'canyon', name: 'Canyon frontier', ground: '/ground.webp', space: '/space.webp' },
] as const;
export type World = typeof worlds[number]['id'];

/** Honor motion and bandwidth preferences before attaching the video URL. */
export function LobbySky({ paused, onPause }: { paused: boolean; onPause: (value: boolean) => void }) {
  const sky = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [still, setStill] = useState(true);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    const check = () => setStill(media.matches || !!connection?.saveData);
    check();
    media.addEventListener('change', check);
    connection?.addEventListener('change', check);
    // The bottom of the backdrop fades out behind the matchup panel. It can
    // intersect the viewport under the sticky header even after the art is gone.
    let inView = typeof IntersectionObserver === 'undefined';
    const sync = () => setVisible(inView && !document.hidden);
    const observer = typeof IntersectionObserver === 'undefined' ? null
      : new IntersectionObserver(([entry]) => { inView = entry.intersectionRatio >= .16; sync(); }, { threshold: .16 });
    if (sky.current) observer?.observe(sky.current);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', sync);
      media.removeEventListener('change', check);
      connection?.removeEventListener('change', check);
    };
  }, []);

  const enabled = !still && !failed;
  useEffect(() => {
    const clip = video.current;
    if (!clip) return;
    if (!visible || paused || blocked) { clip.pause(); return; }
    let active = true;
    // No autoplay request or download for a previously paused background.
    if (!clip.hasAttribute('src')) clip.src = '/eclipse.webm';
    void clip.play().catch(() => { if (active) setBlocked(true); });
    return () => { active = false; clip.pause(); };
  }, [enabled, visible, paused, blocked]);
  const stopped = paused || blocked;
  const label = t(stopped ? 'Play background' : 'Pause background');

  return <>
    <div className="lobby-sky" ref={sky} aria-hidden="true">
      <img src="/eclipse.webp" fetchPriority="high" alt="" />
      {enabled && <video ref={video} className={ready ? 'playing' : ''} muted playsInline loop preload="none"
        onEmptied={() => setReady(false)} onPlaying={() => setReady(true)} onError={() => setFailed(true)} />}
    </div>
    {enabled && <button type="button" className="sky-toggle" title={label} aria-label={label}
      onClick={() => { setBlocked(false); onPause(!stopped); }}>
      {stopped ? <Play size={14} /> : <Pause size={14} />}
    </button>}
  </>;
}

export function WorldPicker({ world, choose }: { world: World; choose: (value: World) => void }) {
  return <fieldset className="world-picker">
    <legend>{t('Battlefield')}</legend>
    {worlds.map(item => <label key={item.id}>
      <input type="radio" name="world" value={item.id} checked={world === item.id} onChange={() => choose(item.id)} />
      <span className="world-art">
        <img src={item.space} alt="" /><img src={item.ground} alt="" />
        <span>{t(item.name)}</span>
        {world === item.id && <Check size={17} aria-hidden />}
      </span>
    </label>)}
  </fieldset>;
}

function toggleFullscreen() {
  if (!document.fullscreenEnabled) return;
  const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  // A browser or an embedding page can disallow this operation.
  void request.catch(() => {});
}

export function useFullscreenKey() {
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented || event.isComposing) return;
      if (event.key.toLowerCase() !== 'f' || (event.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]')) return;
      toggleFullscreen();
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);
}

export function FullscreenButton() {
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return <button className="secondary-button fullscreen-toggle" type="button" aria-keyshortcuts="f" onClick={toggleFullscreen}>
    {full ? <Minimize size={16} /> : <Maximize size={16} />}{t(full ? 'Exit full screen' : 'Full screen')}<kbd>F</kbd>
  </button>;
}
