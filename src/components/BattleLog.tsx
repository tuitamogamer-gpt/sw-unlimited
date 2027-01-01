import { useMemo, useRef, useState } from 'react';
import { ArrowUpToLine, Crosshair, Layers3, Maximize2, Shield, Swords, Zap } from 'lucide-react';
import type { GameView } from '../types';
import { t } from '../i18n';

// Checkpoints include phase transitions in the public log. Keep unknown entries
// verbatim, including any card names, and group them with their preceding phase.
function describeLog(log: GameView['log']) {
  let round = 0;
  return log.map((entry, index) => {
    const item = typeof entry === 'string' ? { text: entry } : entry;
    const text = (item.message || item.text || '').replace(/\{keyword:([a-z]+)\}/gi,
      (_, keyword: string) => keyword[0].toUpperCase() + keyword.slice(1));
    const phase = /^Round:\s*(\d+)\s*-\s*(Action|Regroup) Phase$/i.exec(text);
    round = phase ? Number(phase[1]) : item.round ?? round;
    const side = /^Player\b/.test(text) ? 'friendly' : /^AI\b/.test(text) ? 'opponent' : 'system';
    const Icon = /\battack(s| with)\b/i.test(text) ? Swords
      : /\bclaims initiative\b/i.test(text) ? Crosshair
      : /\bresourc(?:e|ed|es)\b/i.test(text) ? Zap
      : /\b(?:plays|draws|deploys)\b/i.test(text) ? Layers3
      : /\b(?:damage|shield)\b/i.test(text) ? Shield : null;
    return { key: item.id ?? index, text, side, round, phase: phase?.[2].toLowerCase(), Icon };
  }).reverse();
}

export function BattleLog({ log, expand }: { log: GameView['log']; expand?: () => void }) {
  const list = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const entries = useMemo(() => describeLog(log), [log]);
  const rounds = [...new Set(entries.map(entry => String(entry.round)))];
  const selected = rounds.includes(filter) ? filter : '';
  const visible = selected ? entries.filter(entry => String(entry.round) === selected) : entries;
  function selectRound(round: string) {
    setFilter(round);
    if (list.current) list.current.scrollTop = 0;
    setScrolled(false);
  }
  return <>
    <div className="log-heading">
      <h3>{t('Battle log')}</h3>
      {scrolled || selected
        ? <button className="log-latest" type="button" title={t('Latest move')} aria-label={t('Latest move')}
            onClick={() => { selectRound(''); list.current?.focus(); }}><ArrowUpToLine size={14} /></button>
        : <span>{visible.length}</span>}
      {rounds.length > 1 && <select aria-label={t('Filter battle log by round')} value={selected} onChange={event => selectRound(event.target.value)}>
        <option value="">{t('All rounds')}</option>
        {rounds.map(round => <option key={round} value={round}>{round === '0' ? t('Setup') : t('Round {round}', { round })}</option>)}
      </select>}
      {expand && <button className="log-expand" type="button" aria-label={t('Expand battle log')}
        title={t('Expand battle log')} onClick={expand}><Maximize2 size={13} /></button>}
    </div>
    <div className="game-log" ref={list} role="log" aria-label={t('Battle log')} tabIndex={0}
      onScroll={event => setScrolled(event.currentTarget.scrollTop > 32)}>
      {visible.map(({ key, text, side, round, phase, Icon }) => phase
        ? <div key={key} className="log-phase"><b>{t('Round {round}', { round })}</b>{t(phase === 'action' ? 'Action phase' : 'Regroup')}</div>
        : <div key={key} data-side={side} className={`log-entry ${key === entries[0].key ? 'latest' : ''}`}>
            <span className="log-symbol" aria-hidden="true">{Icon ? <Icon size={13} /> : <span className="log-marker" />}</span>
            <p>{t(text)}</p>
          </div>)}
      {!visible.length && <div className="log-empty">{t('Awaiting your first orders.')}</div>}
    </div>
  </>;
}
