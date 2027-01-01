import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ChartNoAxesColumn, Layers, PackageOpen, PanelsTopLeft, Trophy, Users, Lightbulb, ShieldCheck, GraduationCap, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, CircleHelp, Crosshair, Crown, ExternalLink, Eye, Flag, Layers3, LoaderCircle, Maximize2, Minus, Orbit, Plus, Radio, RotateCcw, Settings2, Shield, Swords, Target, X, Zap, Download, Trash2, Upload } from 'lucide-react';
import type { Card, Deck, GameAction, GameView, Player, PromptButton, ImportedDeck, SavedCustomDeck, PublicPlayEvent } from './types';
import { t, useLanguage, translatePrompt as translate, phaseName } from './i18n';
import { createGameClient, SESSION_KEY } from './game-client';
import { createAccountStorage } from './account/storage';
import type { AccountStorage } from './account/storage';
import { useAccount } from './account/use-account';
import type { AccountController } from './account/use-account';
import { AccountButton, AccountPanel } from './account/AccountPanel';
import './account/account.css';
import { BattleFeedbackContext, DuelContext, useBattleFeedback, useDefeatGhosts, useOverflowCues, useRise, useRoundCue } from './battle-feedback';
import type { DefeatGhost as DefeatGhostEntry } from './battle-feedback';
import { duelRoles } from './battle-duel';
import { CardInspector } from './components/CardInspector';
import { CardArtwork, CardImage, cardType, isLandscapeCard } from './components/CardArtwork';
import { CardEffects, ArenaDefeats, DefeatGhost, DuelMark, RoundBanner } from './components/BattleEffects';
import { CardHoverProvider, useCardHover } from './components/CardHoverPreview';
import { OpponentPlayPreview } from './components/OpponentPlayPreview';
import { DamagePresentation } from './components/DamagePresentation';
import { useOpponentPresentation } from './use-opponent-presentation';
import type { BattleSpeed } from './use-opponent-presentation';
import { PlaybackControls } from './components/PlaybackControls';
import { useBattleSound } from './battle-sound';
import { DeckInspector } from './components/DeckInspector';
import { CustomDeckImport } from './components/CustomDeckImport';
import { CardCatalog } from './components/CardCatalog';
import { CUSTOM_DECKS_KEY, readCustomDecks, upsertCustomDeck, removeStoredCustomDeck, exportCustomDeck } from './custom-decks';
import './components/custom-decks.css';
import { TrainingSelector, TrainingGuidance } from './components/Training';
import type { TrainingLesson } from './components/Training';
import { DeckWorkshop } from './DeckWorkshop';
import { RoomDialog, useRooms } from './RoomDialog';
import { BattleFocus } from './components/BattleFocus';
import { BattleStats } from './components/BattleStats';
import type { Swap } from './components/Series';
import './modes.css';
import { BattleResult } from './components/BattleResult';
import { MatchReview, MatchReviewSummary } from './components/MatchReview';
import type { MatchReviewData } from './components/MatchReview';
import { createCloudSaveClient } from './account/cloud-saves';
import type { CloudSaveClient, CloudSaveStatus as CloudStatus } from './account/cloud-saves';
import { CloudSaveStatus } from './account/CloudSaveStatus';
import { readBattleHistory, rememberBattle, removeBattle, isBattleDeleted, readCompletedLessons, rememberLesson } from './player-progress';
import { publicData } from './public-data';
import { HandTray } from './components/HandTray';
import { BattleLog } from './components/BattleLog';
import { FullscreenButton, LobbySky, WorldPicker, useFullscreenKey, type World } from './components/Scenery';
import { ArchiveFilters, DeckTile, filterDecks } from './components/DeckArchive';
import { MatchSetup, DIFFICULTIES } from './components/MatchSetup';
import type { HandView } from './components/HandTray';

type Source = { title?: string; name?: string; url: string; description?: string; kind?: string };
type ArenaReveal = { id: string; arena: 'ground' | 'space' } | null;
type Drawer = 'rules' | 'sources' | 'settings' | null;
const OnlineContext = createContext(false);
type Launch = { bestOfThree?: boolean; limited?: [ImportedDeck, ImportedDeck] };
const modalStack: symbol[] = [];
let modalBodyOverflow = '';
const PREFERENCES_KEY = 'swu-command-preferences';
const DEFAULT_SOURCES: Source[] = [
  { title: 'Službena pravila i errata', url: 'https://starwarsunlimited.com/how-to-play', description: 'Fantasy Flight Games · referentna pravila' },
  { title: 'SWUDB', url: 'https://swudb.com', description: 'Baza karata i javni API' },
  { title: 'Forceteki / Karabast', url: 'https://github.com/SWU-Karabast/forceteki', description: 'Otvoreni sustav pravila i skripte karata' },
  { title: 'Reddit · r/starwarsunlimited', url: 'https://www.reddit.com/r/starwarsunlimited/', description: 'Rasprave o kartama i situacijama u igri' },
  { title: 'BoardGameGeek', url: 'https://boardgamegeek.com/boardgame/393040/star-wars-unlimited', description: 'Pitanja o pravilima i rasprave zajednice' },
];

function preference(storage: AccountStorage): { deckId?: string; opponentDeckId?: string; difficulty?: string; compact?: boolean; showLog?: boolean; handView?: HandView; battleSpeed?: BattleSpeed; soundEffects?: boolean; world?: World; skyPaused?: boolean; favorites?: string[] } {
  try {
    const saved = JSON.parse(storage.getItem(PREFERENCES_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return {
      deckId: typeof saved.deckId === 'string' ? saved.deckId : undefined,
      opponentDeckId: typeof saved.opponentDeckId === 'string' ? saved.opponentDeckId : undefined,
      difficulty: DIFFICULTIES.some(item => item.id === saved.difficulty) ? saved.difficulty : undefined,
      compact: typeof saved.compact === 'boolean' ? saved.compact : undefined,
      showLog: typeof saved.showLog === 'boolean' ? saved.showLog : undefined,
      battleSpeed: ['normal', 'fast', 'instant'].includes(saved.battleSpeed) ? saved.battleSpeed : undefined,
      soundEffects: saved.soundEffects === true,
      world: saved.world === 'canyon' ? 'canyon' : 'glacier',
      skyPaused: saved.skyPaused === true,
      favorites: Array.isArray(saved.favorites)
        ? saved.favorites.filter((id: unknown) => typeof id === 'string' && /^[\w-]{1,128}$/.test(id)).slice(0, 100) : [],
      handView: saved.handView === 'fan' || saved.handView === 'classic' ? saved.handView : undefined,
    };
  } catch { return {}; }
}
const TRANSIENT_NOTICES = ['Deck saved to your collection.', 'Deck removed from your collection.'];
function smoothScroll(): ScrollBehavior { return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; }
function scrollToTop() { window.scrollTo({ top: 0, behavior: smoothScroll() }); }
function IconButton({ children, label, onClick, className = '', disabled }: { children: ReactNode; label: string; onClick: () => void; className?: string; disabled?: boolean }) { return <button type="button" className={`icon-button ${className}`} onClick={onClick} aria-label={label} title={label} disabled={disabled}>{children}</button>; }
function Brand({ small = false }: { small?: boolean }) { return <div className={`brand ${small ? 'brand-small' : ''}`}><div className="brand-emblem"><Orbit strokeWidth={1.3} /></div><div className="brand-wordmark"><span>{t("STAR WARS")}</span><strong>{t("UNLIMITED")}</strong></div><span className="brand-divider" /><span className="brand-app">{t("COMMAND")}<span>{t("SOLO PLAY SYSTEM")}</span></span></div>; }
function Modal({ title, children, close, wide = false, eyebrow = 'COMMAND DATABASE' }: { title: string; children: ReactNode; close: () => void; wide?: boolean; eyebrow?: string }) {
  const dialog = useRef<HTMLDivElement>(null);
  const modalId = useRef(Symbol('modal'));
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const id = modalId.current;
    if (!modalStack.length) modalBodyOverflow = document.body.style.overflow;
    modalStack.push(id);
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (modalStack.at(-1) !== id) return;
      if (event.key === 'Escape') close();
      if (event.key === 'Tab') {
        const nodes = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]') || [])].filter(node => node.getClientRects().length > 0);
        if (!nodes?.length) return;
        const first = nodes[0], last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey); dialog.current?.querySelector<HTMLElement>('button')?.focus();
    return () => { document.removeEventListener('keydown', onKey); const index = modalStack.indexOf(id); if (index !== -1) modalStack.splice(index, 1); if (!modalStack.length) document.body.style.overflow = modalBodyOverflow; if (previous && document.contains(previous)) previous.focus(); };
  }, [close]);
  return <div className="modal-scrim" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}><div ref={dialog} className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}><header className="modal-header"><div><span className="eyebrow">{t(eyebrow)}</span><h2>{title}</h2></div><IconButton label={t("Zatvori")} onClick={close}><X size={20} /></IconButton></header>{children}</div></div>;
}

export default function App() {
  const [hoverDisabled, setHoverDisabled] = useState(false);
  const account = useAccount();
  const ownerId = account.user?.id ?? null;
  const localStorage = useMemo(() => createAccountStorage(ownerId), [ownerId]);
  const [cloud, setCloud] = useState<{ ownerId: string; client: CloudSaveClient; ready: boolean; status: CloudStatus } | null>(null);
  const [cloudEpoch, setCloudEpoch] = useState(0);
  useEffect(() => {
    if (!ownerId) { setCloud(null); return; }
    let alive = true;
    const sync = createCloudSaveClient({ ownerId, storage: localStorage, getAccessToken: account.getAccessToken,
      onStatus: status => { if (alive) setCloud(current => current?.client === sync ? { ...current, status } : current); },
      onChange: () => { if (alive) window.dispatchEvent(new CustomEvent('swu-cloud-saves-updated', { detail: { ownerId } })); },
    });
    setCloud({ ownerId, client: sync, ready: false, status: sync.getStatus() });
    void sync.load().catch(() => {}).finally(() => {
      if (alive) setCloud(current => current?.client === sync ? { ...current, ready: true, status: sync.getStatus() } : current);
    });
    return () => { alive = false; sync.dispose(); };
  }, [ownerId, localStorage, account.getAccessToken]);
  const currentCloud = cloud?.ownerId === ownerId ? cloud : null;
  const storage = currentCloud?.ready ? currentCloud.client.storage : localStorage;
  const client = useMemo(() => createGameClient({ storage }), [storage]);
  if (ownerId && !currentCloud?.ready) return <div className="app account-save-loading"><header className="site-header"><Brand /></header><main className="loading-state" role="status"><LoaderCircle className="spin" size={26} /><p>{t('Loading account saves…')}</p></main></div>;
  return <CardHoverProvider disabled={hoverDisabled}><CommandApp key={`${ownerId ?? 'guest'}:${cloudEpoch}`} account={account} storage={storage} client={client}
    cloud={currentCloud?.client || null} cloudStatus={currentCloud?.status || null} onCloudRefresh={() => setCloudEpoch(value => value + 1)}
    onHoverDisabledChange={setHoverDisabled} /></CardHoverProvider>;
}

function CommandApp({ account, storage, client, cloud, cloudStatus, onCloudRefresh, onHoverDisabledChange }: { account: AccountController; storage: AccountStorage; client: ReturnType<typeof createGameClient>; cloud: CloudSaveClient | null; cloudStatus: CloudStatus | null; onCloudRefresh: () => void; onHoverDisabledChange: (disabled: boolean) => void }) {
  const { api, storedValue, rememberGame, forgetGame, mutateGame, resumeGame, checkpointNotice } = client;
  const { bindCardHover } = useCardHover();
  const { language, setLanguage } = useLanguage();
  const prefs = useMemo(() => preference(storage), [storage]);
  const [customDecks, setCustomDecks] = useState<SavedCustomDeck[]>(() => readCustomDecks(storage));
  const [lessons, setLessons] = useState<TrainingLesson[]>([]);
  const [lessonsLoading, setLessonsLoading] = useState(true);
  const [lessonsError, setLessonsError] = useState(false);
  const [lessonsRetry, setLessonsRetry] = useState(0);
  const [completedLessons, setCompletedLessons] = useState(() => readCompletedLessons(storage));
  const [battleHistory, setBattleHistory] = useState(() => readBattleHistory(storage));
  const [review, setReview] = useState<MatchReviewData | null>(null);
  const sr = language === 'sr';
  const [statsOpen, setStatsOpen] = useState(false);
  const [workshop, setWorkshop] = useState<'Builder' | 'Draft' | 'Sealed' | null>(null);
  const [pendingLaunch, setPendingLaunch] = useState<Launch>({});
  const closeStats = useCallback(() => setStatsOpen(false), []);
  const closeWorkshop = useCallback(() => setWorkshop(null), []);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pendingLesson, setPendingLesson] = useState<string | null>(null);
  const closeReview = useCallback(() => setReview(null), []);
  const closeHistory = useCallback(() => setHistoryOpen(false), []);
  const recordedCompletion = useRef(new Set<string>());
  const [accountOpen, setAccountOpen] = useState(() => new URLSearchParams(window.location.search).has('authError'));
  const closeAccount = useCallback(() => setAccountOpen(false), []);
  const customDecksRef = useRef(customDecks); customDecksRef.current = customDecks;
  const [importOpen, setImportOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [removeDeck, setRemoveDeck] = useState<SavedCustomDeck | null>(null);
  const closeImport = useCallback(() => setImportOpen(false), []);
  const closeCatalog = useCallback(() => setCatalogOpen(false), []);
  const closeRemoveDeck = useCallback(() => setRemoveDeck(null), []);
  const [decks, setDecks] = useState<Deck[]>([]); const [sources, setSources] = useState<Source[]>(DEFAULT_SOURCES);
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [deckId, setDeckId] = useState(prefs.deckId || ''); const [opponentDeckId, setOpponentDeckId] = useState(prefs.opponentDeckId || '');
  const [difficulty, setDifficulty] = useState(prefs.difficulty || 'normal'); const [game, setGame] = useState<GameView | null>(null);
  const [savedSession, setSavedSession] = useState(() => storedValue(SESSION_KEY));
  const requestPending = useRef(false);
  const [connectionNotice, setConnectionNotice] = useState('');
  const [feedbackEpoch, setFeedbackEpoch] = useState(0);
  const [presentationRevision, setPresentationRevision] = useState(0);
  const [arenaReveal, setArenaReveal] = useState<ArenaReveal>(null);
  const [battleSpeed, setBattleSpeed] = useState<BattleSpeed>(prefs.battleSpeed || 'normal');
  useFullscreenKey();
  const [world, setWorld] = useState<World>(prefs.world ?? 'glacier');
  const [favorites, setFavorites] = useState<string[]>(prefs.favorites ?? []);
  const [skyPaused, setSkyPaused] = useState(prefs.skyPaused === true);
  const [soundEffects, setSoundEffects] = useState(prefs.soundEffects === true);
  const { preview, damagePreview, damageClosing, survivorIds, present, onPreviewReady, previewMs, damageMs, playback } = useOpponentPresentation(battleSpeed);
  useBattleSound(soundEffects, game, preview?.id, damagePreview?.[0]?.id, damageMs);
  const duel = useMemo(() => duelRoles(damagePreview), [damagePreview]);
  useEffect(() => onHoverDisabledChange(busy || !!preview), [busy, preview, onHoverDisabledChange]);
  useEffect(() => {
    if (!damagePreview?.length) return;
    const event = damagePreview[0];
    const zone = event.attack?.attacker.zone || event.targetCard.zone;
    if (zone === 'groundArena' || zone === 'spaceArena') setArenaReveal({ id: event.id, arena: zone === 'spaceArena' ? 'space' : 'ground' });
  }, [damagePreview]);
  const [newGameOpen, setNewGameOpen] = useState(false);
  const [drawer, setDrawer] = useState<Drawer>(null); const [inspect, setInspect] = useState<Card | null>(null);
  const [inspectHistory, setInspectHistory] = useState<Card[]>([]);
  const [inspectDeck, setInspectDeck] = useState<Deck | null>(null); const [rulesVersion, setRulesVersion] = useState('');
  const [slot, setSlot] = useState<'human' | 'bot'>('human'); const [setFilter, setSetFilter] = useState('all'); const [search, setSearch] = useState('');
  const [showLog, setShowLog] = useState(prefs.showLog !== false); const [finishedDismissed, setFinishedDismissed] = useState(false);
  const closeResult = useCallback(() => setFinishedDismissed(true), []);
  const [compact, setCompact] = useState(prefs.compact === true);
  const [handView, setHandView] = useState<HandView>(prefs.handView || 'classic');
  const allDecks = [...decks, ...customDecks];
  const selected = allDecks.find(deck => deck.id === deckId); const opponent = allDecks.find(deck => deck.id === opponentDeckId);
  const closeInspect = useCallback(() => { setInspect(null); setInspectHistory([]); }, []);
  const openInspect = (card: Card) => { setInspectHistory([]); setInspect(card); };
  const inspectRelated = (card: Card) => { if (inspect) setInspectHistory(history => [...history, inspect]); setInspect(card); };
  const previousInspect = () => { setInspect(inspectHistory.at(-1) || null); setInspectHistory(history => history.slice(0, -1)); }; const closeDeck = useCallback(() => setInspectDeck(null), []); const closeDrawer = useCallback(() => setDrawer(null), []);
  const inspectedCard = useMemo(() => {
    if (!inspect || !game || !inspect.uuid) return inspect;
    const flatten = (cards: Card[]): Card[] => cards.filter(Boolean).flatMap(card => [card, ...flatten(card.upgrades || []), ...flatten(card.captured || [])]);
    const visible = Object.values(game.players).flatMap(player => flatten([player.base, ...player.leaders, ...player.hand, ...player.ground, ...player.space, ...player.resources, ...player.discard, ...(player.credits || []), ...(player.outsideTheGame || [])]));
    return visible.find(card => card.uuid === inspect.uuid) || inspect;
  }, [inspect, game]);
  const loadDecks = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await publicData.loadDecks();
      const list = data.decks.map(deck => ({ ...deck, aspects: deck.aspects || [...(deck.leader?.aspects || []), ...(deck.base?.aspects || [])] }));
      setDecks(list); setDeckId(old => list.some(d => d.id === old) || customDecksRef.current.some(d => d.id === old) ? old : list[0]?.id || ''); setOpponentDeckId(old => list.some(d => d.id === old) || customDecksRef.current.some(d => d.id === old) ? old : list[1]?.id || list[0]?.id || '');
      if (data.sources?.length) setSources(data.sources); setRulesVersion(data.rulesVersion || '');
    } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void loadDecks(); }, [loadDecks]);
  useEffect(() => {
    let alive = true;
    setLessonsLoading(true); setLessonsError(false);
    void publicData.loadTraining().then(data => { if (alive) setLessons(data); })
      .catch(() => { if (alive) setLessonsError(true); })
      .finally(() => { if (alive) setLessonsLoading(false); });
    return () => { alive = false; };
  }, [lessonsRetry]);
  useEffect(() => {
    if (!game?.sessionToken) return;
    const key = `${game.id}:${game.version}`;
    if (recordedCompletion.current.has(key)) return;
    if (game.training?.status === 'complete') {
      recordedCompletion.current.add(key);
      setCompletedLessons(rememberLesson(storage, game.training.lessonId));
      cloud?.saveTraining(game);
    } else if (game.review && game.winnerIds.length) {
      recordedCompletion.current.add(key);
      const savedMatch = cloud?.getSnapshot()?.matches.find(item => item.id === game.id);
      if (isBattleDeleted(storage, game.id) || savedMatch?.value === null) return;
      setBattleHistory(rememberBattle(storage, game));
      if (!savedMatch) cloud?.saveMatch(game);
    }
  }, [game, storage, cloud]);
  useEffect(() => {
    const refreshCollection = () => {
      const latest = readCustomDecks(storage);
      setBattleHistory(readBattleHistory(storage));
      setCompletedLessons(readCompletedLessons(storage));
      setCustomDecks(current => JSON.stringify(current) === JSON.stringify(latest) ? current : latest);
      setInspectDeck(current => current?.custom ? latest.find(deck => deck.id === current.id) || null : current);
      setRemoveDeck(current => current ? latest.find(deck => deck.id === current.id) || null : current);
      if (!decks.length) return;
      const exists = (id: string) => decks.some(deck => deck.id === id) || latest.some(deck => deck.id === id);
      setDeckId(current => exists(current) ? current : decks[0].id);
      setOpponentDeckId(current => exists(current) ? current : (decks[1] || decks[0]).id);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.endsWith(CUSTOM_DECKS_KEY)) refreshCollection();
    };
    const onCloudChange = (event: Event) => {
      if ((event as CustomEvent<{ ownerId: string }>).detail?.ownerId === account.user?.id) {
        refreshCollection();
        if (!game) setSavedSession(storedValue(SESSION_KEY));
      }
    };
    window.addEventListener('swu-cloud-saves-updated', onCloudChange);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', refreshCollection);
    return () => {
      window.removeEventListener('swu-cloud-saves-updated', onCloudChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', refreshCollection);
    };
  }, [storage, decks, account.user?.id, game, storedValue]);
  useEffect(() => { try { storage.setItem(PREFERENCES_KEY, JSON.stringify({ deckId, opponentDeckId, difficulty, compact, showLog, handView, battleSpeed, soundEffects, world, skyPaused, favorites })); } catch { /* Preferences are optional. */ } }, [storage, deckId, opponentDeckId, difficulty, compact, showLog, handView, battleSpeed, soundEffects, world, skyPaused, favorites]);
  const showGameFrame = (view: GameView, revealed?: PublicPlayEvent) => {
    setGame(view); setPresentationRevision(value => value + 1);
    if (revealed) {
      const arena = (['ground', 'space'] as const).find(zone => view.players.bot[zone].some(card => card.uuid === revealed.card.uuid));
      if (arena) setArenaReveal({ id: revealed.id, arena });
    }
  };
  const acceptGame = (view: GameView, resetFeedback = false) => { rememberGame(view); if (resetFeedback) setFeedbackEpoch(value => value + 1); showGameFrame(view); setSavedSession(view.id); setConnectionNotice(checkpointNotice(view.id) || ''); };
  const rooms = useRooms({ scope: account.user?.id || 'guest',
    onView: view => {
      if (!game) { setFinishedDismissed(false); setError(''); setConnectionNotice(''); setFeedbackEpoch(v => v+1); }
      showGameFrame(view);
    },
    onExit: () => { closeInspect(); setGame(null); },
  });
  const closeNewGame = useCallback(() => setNewGameOpen(false), []);
  // Once the mission panel scrolls away, a compact launch bar keeps the matchup and Start within reach.
  const missionPanel = useRef<HTMLDivElement>(null);
  const [missionPassed, setMissionPassed] = useState(false);
  const [trainingVisible, setTrainingVisible] = useState(false);
  const inLobby = !game;
  useEffect(() => {
    const node = missionPanel.current;
    if (!inLobby || !node || typeof IntersectionObserver === 'undefined') { setMissionPassed(false); return; }
    const observer = new IntersectionObserver(([entry]) => {
      setMissionPassed(!entry.isIntersecting && entry.boundingClientRect.bottom < 80);
    }, { rootMargin: '-72px 0px 0px' });
    const training = document.getElementById('training');
    const lessonsObserver = new IntersectionObserver(([entry]) => setTrainingVisible(entry.isIntersecting));
    observer.observe(node);
    if (training) lessonsObserver.observe(training);
    return () => { observer.disconnect(); lessonsObserver.disconnect(); };
  }, [inLobby]);
  const chooseSlot = (next: 'human' | 'bot') => {
    setSlot(next);
    document.getElementById('deck-library')?.scrollIntoView({ behavior: smoothScroll(), block: 'start' });
  };
  // Confirmations about the collection are informational; they clear themselves.
  useEffect(() => {
    if (!TRANSIENT_NOTICES.includes(connectionNotice)) return;
    const timer = window.setTimeout(() => setConnectionNotice(current => current === connectionNotice ? '' : current), 6000);
    return () => window.clearTimeout(timer);
  }, [connectionNotice]);
  const startGame = async (launch: Launch = {}) => {
    if (!deckId || !opponentDeckId || requestPending.current || account.loading || account.authBusy) return;
    requestPending.current = true;
    setBusy(true); setError(''); setConnectionNotice(''); setNewGameOpen(false); setFinishedDismissed(false);
    try {
      const previous = game?.id || savedSession;
      const playerRecipe = launch.limited?.[0].recipe || customDecks.find(deck => deck.id === deckId)?.recipe;
      const opponentRecipe = launch.limited?.[1].recipe || customDecks.find(deck => deck.id === opponentDeckId)?.recipe;
      const next = await api<GameView>('/api/games', {
        ...(playerRecipe ? { playerDeck: playerRecipe } : { deckId }), ...(opponentRecipe ? { opponentDeck: opponentRecipe } : { opponentDeckId }),
        difficulty, ...(launch.bestOfThree && { bestOfThree: true }), ...(launch.limited && { limited: true }),
      });
      acceptGame(next, true); closeWorkshop(); setPendingLaunch({});
      if (previous && previous !== next.id) void api(`/api/games/${encodeURIComponent(previous)}`, {}, 'DELETE').catch(() => {}).finally(() => forgetGame(previous));
      window.scrollTo({ top: 0 });
    }
    catch (e) { setError((e as Error).message); } finally { requestPending.current = false; setBusy(false); }
  };
  const nextGame = async (swaps: Swap[]) => {
    if (!game || requestPending.current) return;
    requestPending.current = true; setBusy(true);
    try {
      const next = await api<GameView>(`/api/games/${encodeURIComponent(game.id)}/next`, { swaps });
      acceptGame(next, true); setFinishedDismissed(false); setReview(null);
      forgetGame(game.id);
    } finally { requestPending.current = false; setBusy(false); }
  };
  const startTraining = async (lessonId: string) => {
    if (requestPending.current || account.loading || account.authBusy) return;
    requestPending.current = true; setBusy(true); setError(''); setConnectionNotice(''); setNewGameOpen(false); setPendingLesson(null); setFinishedDismissed(false);
    try {
      const previous = game?.id || savedSession;
      const next = await api<GameView>(`/api/training/${encodeURIComponent(lessonId)}`, {});
      acceptGame(next, true);
      if (previous && previous !== next.id) void api(`/api/games/${encodeURIComponent(previous)}`, {}, 'DELETE').catch(() => {}).finally(() => forgetGame(previous));
      window.scrollTo({ top: 0 });
    } catch (caught) { setError((caught as Error).message); }
    finally { requestPending.current = false; setBusy(false); }
  };
  const requestTraining = (lessonId: string) => {
    if (busy || account.loading || account.authBusy) return;
    if (game ? !game.winnerIds.length && game.training?.status !== 'complete' : !!savedSession) {
      setPendingLesson(lessonId); setNewGameOpen(true);
    } else void startTraining(lessonId);
  };
  const resume = async () => {
    if (requestPending.current || account.loading || account.authBusy) return;
    requestPending.current = true;
    setBusy(true); setError('');
    try { acceptGame(await resumeGame(savedSession), true); }
    catch (e) {
      if ((e as { status?: number }).status === 410 && cloud?.getSnapshot()?.currentGame.value) {
        try { acceptGame(await cloud.restoreCurrentGame(), true); return; }
        catch (restoredError) { setError(t((restoredError as Error).message)); return; }
      }
      setError(t(`Spremljena sesija nije dostupna. ${(e as Error).message}`));
      if ([400, 401, 403, 404, 410].includes((e as Error & { status?: number }).status || 0)) { forgetGame(savedSession); setSavedSession(''); }
    }
    finally { requestPending.current = false; setBusy(false); }
  };
  const act = async (action: GameAction) => {
    if (rooms.active) return rooms.act(action);
    if (!game || requestPending.current) return;
    requestPending.current = true;
    setBusy(true); setError('');
    try { const result = await mutateGame(game, action); if (await present(game, result.view, result.restored, showGameFrame)) { acceptGame(result.view, result.restored); setConnectionNotice(result.notice || ''); } }
    catch (e) { setError((e as Error).message); } finally { requestPending.current = false; setBusy(false); }
  };
  const continueBot = async () => {
    if (!game || requestPending.current) return; requestPending.current = true; setBusy(true); setError('');
    try { const result = await mutateGame(game, 'bot'); if (await present(game, result.view, result.restored, showGameFrame)) { acceptGame(result.view, result.restored); setConnectionNotice(result.notice || ''); } }
    catch (e) { setError((e as Error).message); } finally { requestPending.current = false; setBusy(false); }
  };
  const requestLaunch = async (launch: Launch) => {
    setPendingLesson(null); setPendingLaunch(launch);
    if (game ? !game.winnerIds.length && game.training?.status !== 'complete' : !!savedSession) setNewGameOpen(true);
    else await startGame(launch);
  };
  const requestNewGame = async () => {
    if (rooms.active) { closeResult(); rooms.open(); return; }
    if (game?.series && game.winnerIds.length && !game.series.done) { setFinishedDismissed(false); return; }
    if (game?.matchFormat === 'Draft' || game?.matchFormat === 'Sealed') { setGame(null); setWorkshop(game.matchFormat); return; }
    await requestLaunch({bestOfThree: !!game?.series});
  };
  const reconnect = async () => {
    if (requestPending.current || !(game?.id || savedSession)) return;
    requestPending.current = true; setBusy(true); setError('');
    try { const restored = await resumeGame(game?.id || savedSession); acceptGame(restored, true); setConnectionNotice(checkpointNotice(restored.id) || 'Reconnected. Your saved game is ready.'); }
    catch (e) { setError((e as Error).message); }
    finally { requestPending.current = false; setBusy(false); }
  };
  const saveCustomDeck = (deck: ImportedDeck, seat?: 'human' | 'bot') => {
    const stored: SavedCustomDeck = { ...deck, aspects: deck.aspects || [...(deck.leader.aspects || []), ...(deck.base?.aspects || [])], savedAt: Date.now() };
    const next = upsertCustomDeck(stored, storage);
    setCustomDecks(next);
    if (seat === 'human') { setDeckId(stored.id); setSlot('human'); }
    if (seat === 'bot') { setOpponentDeckId(stored.id); setSlot('bot'); }
    setImportOpen(false); closeWorkshop();
    setConnectionNotice('Deck saved to your collection.');
  };
  const removeCustomDeck = () => {
    if (!removeDeck) return;
    try {
      const next = removeStoredCustomDeck(removeDeck.id, storage);
      setCustomDecks(next);
      if (deckId === removeDeck.id) setDeckId(decks[0]?.id || next[0]?.id || '');
      if (opponentDeckId === removeDeck.id) setOpponentDeckId(decks[1]?.id || decks[0]?.id || next[0]?.id || '');
      if (inspectDeck?.id === removeDeck.id) setInspectDeck(null);
      setRemoveDeck(null); setConnectionNotice('Deck removed from your collection.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'This deck could not be removed.'); setRemoveDeck(null); }
  };
  const deleteHistory = (id: string) => {
    try { setBattleHistory(removeBattle(storage, id)); cloud?.removeMatch(id); }
    catch { setError('This history entry could not be removed.'); }
  };
  const historyRows = (all = false) => <div className="battle-history-rows">{(all ? battleHistory : battleHistory.slice(0, 5)).map(item => <article key={item.gameId} data-history-game-id={item.gameId}>
    <button type="button" className="history-review-button" onClick={() => { setHistoryOpen(false); setReview(item.review); }}><span className={`history-result history-${item.review.outcome}`}>{t(item.review.outcome === 'win' ? 'Victory' : item.review.outcome === 'loss' ? 'Defeat' : 'Draw')}</span><span><strong>{item.playerLeader} · {item.opponentLeader}</strong><small>{new Intl.DateTimeFormat(language === 'sr' ? 'sr-Latn-BA' : 'en-GB', { dateStyle: 'medium' }).format(item.completedAt)} · {t('{rounds} rounds', { rounds: item.review.rounds })}</small></span><ArrowUpRight size={15} /></button>
    <IconButton label={t('Remove battle review')} onClick={() => deleteHistory(item.gameId)}><Trash2 size={15} /></IconButton>
  </article>)}</div>;
  const randomMatch = () => {
    const playable = decks.filter(deck => deck.supported !== false);
    // Keep random games on even base health. Intro decks pair with each other.
    const pairs = playable.flatMap(a => playable.filter(b => a.id !== b.id &&
      (a.baseHealth ?? a.base?.hp) === (b.baseHealth ?? b.base?.hp) &&
      (a.id !== deckId || b.id !== opponentDeckId)).map(b => [a, b]));
    if (!pairs.length) return;
    const [player, bot] = pairs[Math.floor(Math.random() * pairs.length)];
    setDeckId(player.id);
    setOpponentDeckId(bot.id);
  };
  const jumpTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: smoothScroll(), block: 'start' });
  const filtered = filterDecks(decks, setFilter, search, favorites);
  const toggleFavorite = (id: string) => {
    setFavorites(current => current.includes(id) ? current.filter(key => key !== id) : [...current, id].slice(-100));
  };
  const launchDisabled = busy || account.loading || account.authBusy || loading || !selected || !opponent || selected?.supported === false || opponent?.supported === false;
  return <OnlineContext.Provider value={rooms.active}><DuelContext.Provider value={duel}><div data-game-content data-world={world} data-speed={battleSpeed} inert={!!preview || !!damagePreview || (!game && busy)} className={`app ${game ? 'in-game' : ''} ${compact ? 'compact' : ''} ${duel ? 'is-dueling' : ''} ${!game && missionPassed ? 'has-mission-dock' : ''}`}>
    {!game && <header className="site-header"><button className="brand-button" onClick={scrollToTop} aria-label={t('Back to top')}><Brand /></button><nav aria-label={t("Glavna navigacija")}><button className={`nav-link ${!missionPassed ? 'active' : ''}`} aria-current={!missionPassed ? 'location' : undefined} aria-label={t('Zapovjedništvo')} title={t('Zapovjedništvo')} onClick={scrollToTop}><Swords size={16} /><span>{t("Zapovjedništvo")}</span></button>
      <button className={`nav-link ${missionPassed && !trainingVisible ? 'active' : ''}`} aria-current={missionPassed && !trainingVisible ? 'location' : undefined} aria-label={t('Decks')} title={t('Decks')} onClick={() => jumpTo('deck-library')}><Layers3 size={16} /><span>{t('Decks')}</span></button>
      <button className={`nav-link ${missionPassed && trainingVisible ? 'active' : ''}`} aria-current={missionPassed && trainingVisible ? 'location' : undefined} aria-label={t('Training')} title={t('Training')} onClick={() => jumpTo('training')}><GraduationCap size={17} /><span>{t('Training')}</span></button>
      <button className="nav-link" aria-label={t('Pravila igre')} title={t('Pravila igre')} onClick={() => setDrawer('rules')}><BookOpen size={16} /><span>{t('Pravila igre')}</span></button>
    </nav><div className="header-right"><AccountButton account={account} onClick={() => setAccountOpen(true)} disabled={busy} /><select className="language-select" aria-label={t('Language')} value={language} onChange={event => setLanguage(event.target.value as 'en' | 'sr')}><option value="en">{t("EN")}</option><option value="sr">{t("SR")}</option></select><span className="system-status" data-state={loading ? 'connecting' : decks.length ? 'online' : 'offline'}><i /> {t(loading ? 'CONNECTING' : decks.length ? 'SUSTAV AKTIVAN' : 'OFFLINE')}</span><IconButton label={t("Postavke")} onClick={() => setDrawer('settings')}><Settings2 size={18} /></IconButton></div></header>}
    <div className="toast-stack">{error && <div className="error-banner" role="alert"><CircleHelp size={18} /><span>{t(error)}</span>{game && <button className="reconnect-button" disabled={busy} onClick={() => void reconnect()}>{t('Reconnect')}</button>}<button onClick={() => setError('')} aria-label={t("Zatvori obavijest")}><X size={18} /></button></div>}
    {connectionNotice && <div className="connection-notice" role="status"><Radio size={16} /><span>{t(connectionNotice)}</span><button onClick={() => setConnectionNotice('')} aria-label={t('Dismiss')}><X size={17} /></button></div>}</div>
    {game ? <GameTable key={game.id} handView={handView} setHandView={setHandView} game={game} feedbackEpoch={feedbackEpoch} presentationRevision={presentationRevision} arenaReveal={arenaReveal} busy={busy || rooms.busy} act={act} inspect={openInspect} showLog={showLog} setShowLog={setShowLog} restart={requestNewGame} continueBot={continueBot} back={rooms.active ? rooms.open : () => setGame(null)} help={() => setDrawer('rules')} settings={() => setDrawer('settings')} nextTraining={startTraining} openReview={() => game.review && setReview(game.review)} accountControl={<AccountButton account={account} onClick={() => setAccountOpen(true)} disabled={busy} compact />} /> : <main className="lobby">
      <div ref={missionPanel} className="launch-area">
        <LobbySky paused={skyPaused} onPause={setSkyPaused} />
        <MatchSetup selected={selected} opponent={opponent} slot={slot} chooseSlot={chooseSlot}
          difficulty={difficulty} setDifficulty={setDifficulty}
          swap={() => { setDeckId(opponentDeckId); setOpponentDeckId(deckId); }}
          shuffle={randomMatch} start={requestNewGame} resume={savedSession ? resume : undefined}
          busy={busy || account.loading || account.authBusy} launchDisabled={launchDisabled}
          inspectDeck={(deck, seat) => { setSlot(seat); setInspectDeck(deck); }} />
      </div>
      <nav className="mode-switcher" aria-label={sr ? 'Režimi igre i alati' : 'Game modes and tools'}>
        <button disabled={loading} onClick={() => setWorkshop('Builder')}><PanelsTopLeft />{sr ? 'Napravi špil' : 'Deck builder'}</button>
        <button disabled={launchDisabled} onClick={() => void requestLaunch({ bestOfThree: true })}><Trophy />{sr ? 'Na dvije pobjede' : 'Best of 3'}</button>
        <button disabled={loading} onClick={() => setWorkshop('Draft')}><Layers />Draft</button>
        <button disabled={loading} onClick={() => setWorkshop('Sealed')}><PackageOpen />Sealed</button>
        <button disabled={loading} onClick={rooms.open}><Users />{rooms.saved ? (sr ? 'Nastavi online' : 'Resume room') : (sr ? 'Igraj s prijateljem' : 'Play a friend')}</button>
        <button onClick={() => setStatsOpen(true)}><ChartNoAxesColumn />{sr ? 'Statistika' : 'Statistics'}</button>
      </nav>
      <section id="deck-library" className="deck-library" aria-labelledby="library-title">
        <div className="section-heading">
          <h2 id="library-title">{t('Deck archive')}<span>{decks.length + customDecks.length}</span></h2>
          <div className="archive-tools">
            <button type="button" className="secondary-button" onClick={() => setCatalogOpen(true)}><BookOpen size={16}/>{t('Card library')}</button>
            <button type="button" className="secondary-button" onClick={() => setImportOpen(true)}><Upload size={15}/>{t('Import a deck')}</button>
          </div>
        </div>
        {customDecks.length > 0 && <section className="custom-collection" aria-label={t('Your collection')}><div className="custom-collection-heading"><h2>{t('Custom decks')}<span>{customDecks.length}</span></h2><span>{t('Stored in this browser')}</span></div><div className="custom-deck-grid">{customDecks.map(deck => <article className={`custom-deck-row ${deck.id === deckId ? 'custom-player-selected' : ''} ${deck.id === opponentDeckId ? 'custom-bot-selected' : ''}`} data-custom-deck-id={deck.id} key={deck.id}><button {...bindCardHover(deck.leader, { face: 'front' })} type="button" className="custom-deck-identity" data-custom-action="inspect-cover" onClick={() => setInspectDeck(deck)}><span className="custom-deck-art"><CardImage card={deck.leader} decorative leaderArt /></span><span><span className="eyebrow">{t('CUSTOM DECK')}</span><strong>{deck.name}</strong><small>{deck.leader.name} · {t('{count} cards', { count: deck.cards?.reduce((sum, row) => sum + row.count, 0) || 0 })}</small></span><Eye size={15} /></button><div className="custom-deck-seats"><button type="button" data-custom-seat="human" aria-pressed={deck.id === deckId} onClick={() => { setDeckId(deck.id); setSlot('human'); }}>{deck.id === deckId ? <Check size={13} /> : <Shield size={13} />}{t('Use as my deck')}</button><button type="button" data-custom-seat="bot" aria-pressed={deck.id === opponentDeckId} onClick={() => { setOpponentDeckId(deck.id); setSlot('bot'); }}>{deck.id === opponentDeckId ? <Check size={13} /> : <Crosshair size={13} />}{t('Use as AI deck')}</button></div><div className="custom-deck-actions"><button type="button" data-custom-action="inspect" onClick={() => setInspectDeck(deck)}><Eye size={12} />{t('View deck')}</button><button type="button" data-custom-action="export" onClick={() => exportCustomDeck(deck)}><Download size={12} />{t('Export JSON')}</button><button type="button" data-custom-action="remove" onClick={() => setRemoveDeck(deck)} aria-label={t('Remove custom deck')}><Trash2 size={13} /></button></div></article>)}</div></section>}
        <div className="archive-controls">
          <div className={`selection-indicator ${slot === 'bot' ? 'enemy-text' : ''}`} role="group" aria-label={t('Choose a deck for')}>
            <button aria-pressed={slot === 'human'} onClick={() => setSlot('human')}><i className="friendly-dot" />{t('TVOJ ŠPIL')}</button>
            <button aria-pressed={slot === 'bot'} onClick={() => setSlot('bot')}><i className="enemy-dot" />{t('AI PROTIVNIK')}</button>
          </div>
          <ArchiveFilters decks={decks} search={search} setSearch={setSearch} setFilter={setFilter} onFilter={setSetFilter} count={filtered.length} />
        </div>
        {loading ? <div className="loading-state"><LoaderCircle className="spin" size={28} /><p>{t("Pristup galaktičkoj arhivi…")}</p></div> : decks.length === 0 ? <div className="empty-state"><Radio size={32} /><h3>{t("Arhiva trenutačno nije dostupna")}</h3><p>{t("Provjeri vezu s poslužiteljem i pokušaj ponovo.")}</p><button className="secondary-button" onClick={loadDecks}><RotateCcw size={16} /> {t("Pokušaj ponovo")}</button></div> : filtered.length === 0 ? <div className="empty-state"><Layers3 size={28} /><h3>{t(setFilter === 'favorites' && !favorites.length ? 'Star a deck to find it here.' : 'No decks found')}</h3><button className="text-button" onClick={() => { setSearch(''); setSetFilter('all'); }}>{t("Očisti filtere")}</button></div> : <div className="deck-grid">{filtered.map((deck, i) => <DeckTile
          key={deck.id} deck={deck} index={i} favorite={favorites.includes(deck.id)} toggleFavorite={() => toggleFavorite(deck.id)}
          playerSelected={deck.id === deckId} botSelected={deck.id === opponentDeckId} activeSelected={deck.id === (slot === 'human' ? deckId : opponentDeckId)} select={() => slot === 'human' ? setDeckId(deck.id) : setOpponentDeckId(deck.id)} inspect={() => setInspectDeck(deck)} />)}</div>}
      </section>
      {battleHistory.length > 0 && <section className="battle-history" aria-label={t('Battle history')}><div className="battle-history-heading"><div><span className="eyebrow">{t('YOUR PROGRESS')}</span><h2>{t('Battle history')}</h2><div className="history-record">
        {(['win', 'loss', 'draw'] as const).map((outcome, i) => <span key={outcome}><strong>{battleHistory.filter(item => item.review.outcome === outcome).length}</strong>{t(['Wins', 'Losses', 'Draws'][i])}</span>)}
      </div></div>{battleHistory.length > 5 && <button className="secondary-button" onClick={() => setHistoryOpen(true)}>{t('View all reviews')}<ArrowRight size={14} /></button>}</div>{historyRows()}</section>}
      <TrainingSelector lessons={lessons} loading={lessonsLoading} error={lessonsError} onRetry={() => setLessonsRetry(value => value + 1)} completedLessonIds={completedLessons} busy={busy || account.loading || account.authBusy} onStart={requestTraining} />
      <section className="how-it-works"><div><span className="eyebrow">{t("TAKTIČKA PREDNOST")}</span><h2>{t("Jedna akcija. Bezbroj mogućnosti.")}</h2><p>{t("Igrajte naizmjence, razvijajte resurse i napadajte u dvije arene. Uništi protivničku bazu prije nego što padne tvoja.")}</p></div><div className="how-item"><span>01</span><Crosshair /><h3>{t("Preuzmi inicijativu")}</h3><p>{t("Prvi potez sljedeće runde može promijeniti sve.")}</p></div><div className="how-item"><span>02</span><Orbit /><h3>{t("Vladaj objema arenama")}</h3><p>{t("Poveži kopnene snage i svemirsku flotu.")}</p></div><div className="how-item"><span>03</span><Crown /><h3>{t("Rasporedi vođu")}</h3><p>{t("U pravom trenutku pošalji zapovjednika u borbu.")}</p></div></section>
    </main>}
    {!game && missionPassed && !trainingVisible && selected && opponent && <div className="mission-dock" role="region" aria-label={t('Selected matchup')}><div className="mission-dock-matchup">
      <button type="button" aria-pressed={slot === 'human'} title={t('TVOJ ŠPIL')} onClick={() => setSlot('human')}>
        <i className="friendly-dot" /><strong>{selected.leader?.name || selected.name}</strong></button>
      <em>{t('vs')}</em>
      <button type="button" aria-pressed={slot === 'bot'} title={t('AI PROTIVNIK')} onClick={() => setSlot('bot')}>
        <i className="enemy-dot" /><strong>{opponent.leader?.name || opponent.name}</strong></button>
      <small>{t(DIFFICULTIES.find(item => item.id === difficulty)?.label || 'Zapovjednik')}</small></div><button className="primary-button mission-dock-launch" aria-label={t('Start battle with the selected decks')} onClick={requestNewGame} disabled={launchDisabled}>{busy ? <LoaderCircle className="spin" size={18} /> : <Crosshair size={18} />}<span>{t('Započni bitku')}</span><ArrowRight size={17} /></button></div>}
    {!game && <footer className="site-footer"><Brand small /><p>{t("Neslužbeni projekt zajednice. Star Wars i pripadajući sadržaj © Lucasfilm / Fantasy Flight Games.")}</p><button className="text-button" onClick={() => setDrawer('sources')}>{t("Podaci i izvori ")}<ArrowUpRight size={14} /></button></footer>}
    {accountOpen && <Modal title={t(account.user ? 'Account' : 'Sign in')} close={closeAccount}><AccountPanel account={account} busy={busy} onClose={closeAccount}>{cloud && cloudStatus && <CloudSaveStatus status={cloudStatus} decks={allDecks} onRetry={() => cloud.retry()} onResolveConflict={async (key, choice) => { await cloud.resolveConflict(key, choice); if (choice === 'cloud') onCloudRefresh(); }} />}</AccountPanel></Modal>}
    {drawer && <Modal title={drawer === 'rules' ? t('Priručnik zapovjednika') : drawer === 'sources' ? t('Izvori i podaci') : t('Postavke sustava')} close={closeDrawer} wide={drawer !== 'sources'}>{drawer === 'rules' ? <RulesContent openSources={() => setDrawer('sources')} version={rulesVersion} /> : drawer === 'sources' ? <div className="modal-body sources-body"><p className="muted">{t("Službena pravila imaju prednost pred tumačenjima zajednice. Izvori zajednice služe za pojašnjenja specifičnih situacija.")}</p>{sources.map((source, i) => <a key={i} className="source-link" href={source.url} target="_blank" rel="noreferrer"><span><strong>{t(source.title || source.name || new URL(source.url).hostname)}</strong><small>{t(source.description || source.kind || source.url)}</small></span><ExternalLink size={17} /></a>)}<div className="notice"><CircleHelp size={18} /><span>{t("Projekt nije službeno povezan s Lucasfilmom, FFG-om ili Karabastom. Katalog prikazuje dostupnost skripti; posebna ograničenja navedena su uz špil.")}</span></div></div> : <div className="modal-body system-settings"><section><WorldPicker world={world} choose={setWorld} />
    <div className="setting-block"><h3>{t("Razina AI protivnika")}</h3><p className="muted">{t("Promjena vrijedi za sljedeću partiju.")}</p><p className="muted">{t('Every level follows the same rules and sees only public information and its own hand.')}</p><div className="difficulty-options">{DIFFICULTIES.map(item => <button key={item.id} aria-pressed={difficulty === item.id} className={difficulty === item.id ? 'selected' : ''} onClick={() => setDifficulty(item.id)}><span><strong>{t(item.label)}</strong><small>{t(item.detail)}</small></span>{difficulty === item.id && <Check size={18} />}</button>)}</div></div>
    </section><section><div className="settings-tools"><span className="eyebrow">{t('Display and sound')}</span><FullscreenButton /></div>
    <div className="setting-row">
      <span><strong>{t('Battle speed')}</strong><small>{t('Card previews and damage animations')}</small></span>
      <select aria-label={t('Battle speed')} className="speed-select" value={battleSpeed} onChange={e => setBattleSpeed(e.target.value as BattleSpeed)}>
        <option value="normal">{t('Normal')}</option><option value="fast">{t('Fast')}</option><option value="instant">{t('Instant')}</option>
      </select>
    </div>
    <div className="setting-row">
      <span><strong>{t('Sound effects')}</strong><small>{t('Audio cues for plays, hits and round changes')}</small></span>
      <button className={`toggle ${soundEffects ? 'on' : ''}`} role="switch" aria-checked={soundEffects} aria-label={t('Sound effects')} onClick={() => setSoundEffects(!soundEffects)}><i /></button>
    </div>
    <div className="setting-row"><span><strong>{t("Kompaktne karte")}</strong><small>{t("Više prostora za velike arene.")}</small></span><button className={`toggle ${compact ? 'on' : ''}`} role="switch" aria-checked={compact} aria-label={t("Kompaktne karte")} onClick={() => setCompact(!compact)}><i /></button></div><div className="setting-row"><span><strong>{t("Dnevnik partije")}</strong><small>{t("Prikaži poteze uz bojište.")}</small></span><button className={`toggle ${showLog ? 'on' : ''}`} role="switch" aria-checked={showLog} aria-label={t("Dnevnik partije")} onClick={() => setShowLog(!showLog)}><i /></button></div><div className="notice"><Radio size={17} /><span>{t("Partija se šifrirano pamti u ovom pregledniku do šest sati od početka. Možeš je nastaviti nakon osvježavanja stranice. Koristi jednu karticu preglednika po partiji.")}</span></div></section></div>}</Modal>}
    {review && <Modal title={t('Battle review')} close={closeReview} wide><div className="modal-body"><MatchReview review={review} /></div></Modal>}
    {statsOpen && <Modal title={sr ? 'Statistika' : 'Statistics'} close={closeStats} wide><BattleStats history={battleHistory} /></Modal>}
    {historyOpen && <Modal title={t('Battle history')} close={closeHistory} wide><div className="modal-body">{historyRows(true)}</div></Modal>}
    {workshop && <Modal title={workshop === 'Builder' ? (sr ? 'Napravi špil' : 'Deck builder') : workshop} close={closeWorkshop} wide>
      <DeckWorkshop decks={allDecks} initialMode={workshop} initialSeat={slot} onInspect={openInspect} onSave={saveCustomDeck}
        onLimited={(human, bot) => requestLaunch({limited:[human, bot]})} />
    </Modal>}
    {newGameOpen && <Modal title={t('Start a new game?')} close={closeNewGame}><div className="modal-body"><p>{t('Your current saved game will be replaced. Keep playing to return to it.')}</p><div className="claim-actions"><button className="secondary-button" onClick={closeNewGame}>{t('Keep playing')}</button><button className="primary-button" disabled={busy} onClick={() => void (pendingLesson ? startTraining(pendingLesson) : startGame(pendingLaunch))}>{t('Start new game')}</button></div></div></Modal>}
    {catalogOpen && <Modal title={t('Card library')} close={closeCatalog} wide><CardCatalog onInspect={openInspect} /></Modal>}
    {importOpen && <Modal title={t('Import a deck')} close={closeImport} wide><CustomDeckImport initialSeat={slot} onSave={saveCustomDeck} onInspect={openInspect} /></Modal>}
    {removeDeck && <Modal title={t('Remove custom deck?')} close={closeRemoveDeck}><div className="modal-body custom-remove-confirmation"><Trash2 size={29} /><p>{t('This removes {name} from this browser. Any saved game can still be resumed.', { name: removeDeck.name })}</p><div className="claim-actions"><button type="button" className="secondary-button" onClick={closeRemoveDeck}>{t('Keep deck')}</button><button type="button" className="primary-button" onClick={removeCustomDeck}>{t('Remove deck')}</button></div></div></Modal>}
    {inspectDeck && <Modal title={inspectDeck.name} close={closeDeck} wide><DeckInspector deck={inspectDeck} onInspect={openInspect} onSelect={() => { slot === 'human' ? setDeckId(inspectDeck.id) : setOpponentDeckId(inspectDeck.id); setInspectDeck(null); }} selected={(slot === 'human' ? deckId : opponentDeckId) === inspectDeck.id} busy={busy} /></Modal>}
    {inspectedCard && <Modal title={inspectedCard.name || t('Card details')} close={closeInspect} wide><CardInspector card={inspectedCard} onInspect={inspectRelated} onBack={inspectHistory.length ? previousInspect : undefined} action={game ? findCardAction(game, inspectedCard) : undefined} onAction={action => { const legal = game?.legalActions.find(candidate => candidate.type === action.type && candidate.cardId === action.cardId && candidate.promptId === action.promptId && candidate.arg === action.arg); closeInspect(); if (legal) void act(legal); }} busy={busy || rooms.busy} /></Modal>}
    {game && !preview && !damagePreview && game.winnerIds?.length > 0 && !finishedDismissed && <Modal title={game.winnerIds.length > 1 ? t('Neriješen ishod') : game.winnerIds.includes('human') ? t('Misija uspješno završena') : t('Defeat')} close={closeResult}>
      <BattleResult key={game.id} game={game} busy={busy} close={closeResult} restart={requestNewGame} next={nextGame}
        review={() => { closeResult(); setReview(game.review || null); }} />
    </Modal>}
    <RoomDialog rooms={rooms} decks={allDecks} selectedId={deckId} language={language} Modal={Modal} />
  </div>
  {!game && busy && <div className="preparing-match" data-world={world} role="status">
    <div><Orbit size={46} strokeWidth={1.2} /><strong>{t('Preparing battlefield…')}</strong></div>
  </div>}
  {preview && <OpponentPlayPreview key={preview.id} card={preview.card} kind={preview.kind} sequenceKey={preview.id} durationMs={previewMs} onReady={() => onPreviewReady(preview.id)} />}{damagePreview && <DamagePresentation durationMs={damageMs} events={damagePreview} survivorIds={survivorIds} closing={damageClosing} viewerId={game?.viewerId} />}{playback && <PlaybackControls {...playback} />}</DuelContext.Provider></OnlineContext.Provider>;
}

function GameTable({ handView, setHandView, game, feedbackEpoch, presentationRevision, arenaReveal, busy, act, inspect, showLog, setShowLog, restart, continueBot, back, help, settings, nextTraining, openReview, accountControl }: { handView: HandView; setHandView: (mode: HandView) => void; game: GameView; feedbackEpoch: number; presentationRevision: number; arenaReveal: ArenaReveal; busy: boolean; act: (a: GameAction) => Promise<void>; inspect: (card: Card) => void; showLog: boolean; setShowLog: (show: boolean) => void; restart: () => Promise<void>; continueBot: () => Promise<void>; back: () => void; help: () => void; settings: () => void; nextTraining: (id: string) => Promise<void>; openReview: () => void; accountControl: ReactNode }) {
  const { language, setLanguage } = useLanguage();
  const human = game.players.human, bot = game.players.bot;
  const feedback = useBattleFeedback(game, { resetKey: feedbackEpoch, presentationRevision });
  const ghosts = useDefeatGhosts(game, feedbackEpoch);
  const roundCue = useRoundCue(game, feedbackEpoch);
  const roundRise = useRise(game.round || 1);
  const allCards = useMemo(() => { const flatten = (cards: Card[]): Card[] => cards.filter(Boolean).flatMap(card => [card, ...flatten(card.upgrades || []), ...flatten(card.captured || [])]); return Object.values(game.players).flatMap(player => flatten([player.base, ...(player.leaders || [player.leader]), ...player.hand, ...player.ground, ...player.space, ...player.resources, ...player.discard, ...(player.credits || []), ...(player.outsideTheGame || [])])); }, [game]);
  const [activeArena, setActiveArena] = useState<'ground' | 'space'>('ground');
  const [pile, setPile] = useState<{ title: string; cards: Card[] } | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const closeHint = useCallback(() => setHintOpen(false), []);
  const hint = game.hint;
  const suggestion = hint && game.legalActions[hint.actionIndex];
  const suggestFirst = game.prompt.stage === 'initiative' && suggestion?.label === 'Yourself';
  const hintedCard = suggestion?.cardId ? allCards.find(card => !card.hidden && card.uuid === suggestion.cardId) : null;
  const [cardNotice, setCardNotice] = useState('');
  const closePile = useCallback(() => setPile(null), []);
  const closeLog = useCallback(() => setLogOpen(false), []);
  const stage = promptStage(game);
  const cardAction = (card: Card) => findCardAction(game, card);
  useEffect(() => { setCardNotice(''); }, [game.prompt.id]);
  useEffect(() => { if (arenaReveal) setActiveArena(arenaReveal.arena); }, [arenaReveal]);
  useEffect(() => {
    if (game.prompt.ability?.label === 'Ambush' && game.prompt.ability.optional) {
      const zone = game.prompt.ability.sourceCard?.zone;
      if (zone === 'groundArena' || zone === 'spaceArena') setActiveArena(zone === 'groundArena' ? 'ground' : 'space');
    } else if (game.prompt.type === 'triggerWindow') {
      const zones = new Set(game.prompt.buttons.map(button => button.sourceCard?.zone).filter(zone => zone === 'groundArena' || zone === 'spaceArena'));
      if (zones.size === 1) setActiveArena(zones.has('spaceArena') ? 'space' : 'ground');
    }
  }, [game.prompt.id, game.prompt.ability, game.prompt.type, game.prompt.buttons]);
  useEffect(() => {
    if (stage !== 'target') return;
    const groundTargets = [...human.ground, ...bot.ground].some(card => game.prompt.selectableCardIds.includes(card.uuid));
    const spaceTargets = [...human.space, ...bot.space].some(card => game.prompt.selectableCardIds.includes(card.uuid));
    if (groundTargets && !spaceTargets) setActiveArena('ground');
    if (spaceTargets && !groundTargets) setActiveArena('space');
  }, [game.prompt.id, stage, human.ground, human.space, bot.ground, bot.space, game.prompt.selectableCardIds]);
  const handleCard = (card: Card) => {
    const action = cardAction(card);
    if (action) { setCardNotice(''); void act(action); return; }
    if (card.hidden) return;
    if (game.prompt.ability?.label === 'Ambush' && game.prompt.ability.sourceCard?.uuid === card.uuid) {
      setCardNotice('Ambush is active. Choose a highlighted enemy unit to attack.'); return;
    }
    if (card.zone === 'hand' && stage === 'action') {
      setCardNotice(card.playBlockedReason || 'This card has no legal play right now. Open its details to check its requirements.');
      return;
    }
    if (card.exhausted && (card.zone === 'groundArena' || card.zone === 'spaceArena') && card.controllerId === 'human') {
      const hasAmbush = card.keywords?.some(keyword => (typeof keyword === 'string' ? keyword : keyword.name).toLowerCase() === 'ambush');
      setCardNotice(hasAmbush ? 'Ambush is only available when this unit enters play with a legal target. It does not make the unit ready.' : 'This unit is exhausted. It readies during regroup.');
      return;
    }
    inspect(card);
  };
  const currentReason = game.botReason || game.botThinking?.reason || game.ai?.reason || game.ai?.lastDecision?.reason || game.botHistory?.at(-1)?.reason;
  const ended = game.winnerIds?.length > 0;
  const legalInArena = (arena: 'ground' | 'space') => [...human[arena], ...bot[arena]].filter(card => !!cardAction(card)).length;
  const online = useContext(OnlineContext);
  const renderLog = () => online ? <BattleLog key={game.id} log={game.log} /> : <><div className="ai-status"><div className="ai-icon"><Crosshair size={22} /></div><div><span className="eyebrow">{t('AI OPPONENT')}</span><h3>{t(DIFFICULTIES.find(d => d.id === game.difficulty)?.label || 'Commander')}</h3></div><span className="signal-dot enemy-dot" /></div><div className="ai-reason"><span className="eyebrow">{t('LATEST DECISION')}</span><p>{t(currentReason || (busy ? 'Evaluating the battlefield…' : 'The AI weighs base damage, tempo, threats, and favorable trades.'))}</p></div><BattleLog key={game.id} log={game.log} /></>;
  return <BattleFeedbackContext.Provider value={feedback}><main className="game-shell" data-stage={stage} data-hand-view={handView}>
    <div className="game-topbar"><button className="text-button" onClick={back} aria-label={t('Back to command')}><ArrowLeft size={15} /><span>{t('Command')}</span></button><div className="round-label"><span>{t('ROUND')}</span><strong key={roundRise} className={roundRise ? 'is-raised' : undefined}>{String(game.round || 1).padStart(2, '0')}</strong><i /><span>{phaseName(game.phase)}</span>{game.series && <b className="score-chip">BO3 · {game.series.wins}–{game.series.losses}</b>}</div><div className="game-tools">
        {suggestion && <IconButton label={t('Tactical hint')} className="hint-tool" onClick={() => setHintOpen(true)} disabled={busy}><Lightbulb size={17} /></IconButton>}
        {accountControl}<button className="icon-button mobile-log-button" aria-label={t('Battle log')} onClick={() => setLogOpen(true)}><Radio size={16} /></button><IconButton className="desktop-log-button" label={showLog ? t('Hide battle log') : t('Show battle log')} onClick={() => setShowLog(!showLog)}><Radio size={17} /></IconButton><IconButton label={t('How to play')} onClick={help}><CircleHelp size={16} /></IconButton><select className="language-select" aria-label={t('Language')} value={language} onChange={event => setLanguage(event.target.value as 'en' | 'sr')}><option value="en">{t("EN")}</option><option value="sr">{t("SR")}</option></select><IconButton className="battle-settings" label={t('Postavke')} onClick={settings}><Settings2 size={16} /></IconButton><IconButton className="desktop-log-button" label={online ? (language === 'sr' ? 'Soba' : 'Room') : t('Start a new game')} onClick={() => void restart()} disabled={busy}><RotateCcw size={16} /></IconButton></div></div>
    <div className="battlefield">
      <div className="combat-table">
        <div className="table-surface" aria-hidden="true" />
        <div className="commander-row opponent-row">
          <PlayerPanel player={bot} enemy inspect={inspect} cardAction={cardAction} onCard={handleCard} busy={busy} />
          <div className="commander-meta">
            <div className="opponent-hand" aria-label={t('Opponent hand: {count} cards', { count: bot.handCount })}>
              {Array.from({ length: Math.min(bot.handCount, 7) }, (_, i) =>
                <div className="card-back" key={i} aria-hidden="true" />)}
              <span>{bot.handCount} {t('IN HAND')}</span>
            </div>
            <div className="resource-mini"><ResourceCounter player={bot} enemy /></div>
            <PilePanel player={bot} enemy open={setPile} />
          </div>
          <Initiative game={game} player={bot} />
        </div>
        <div className="arena-tabs" role="tablist" aria-label={t('Battle arena')}>
          {(['ground', 'space'] as const).map(arena => {
            const name = t(arena === 'ground' ? 'Ground' : 'Space');
            const selected = activeArena === arena;
            return <button key={arena} id={`tab-${arena}`} role="tab" tabIndex={selected ? 0 : -1}
              onKeyDown={event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === 'Home' ? 'ground' : event.key === 'End' ? 'space' : arena === 'ground' ? 'space' : 'ground';
                setActiveArena(next);
                document.getElementById(`tab-${next}`)?.focus();
              }}
              aria-selected={selected} aria-controls={`arena-${arena}`} aria-label={name}
              aria-describedby={`tab-${arena}-counts`} className={selected ? 'active' : ''}
              onClick={() => setActiveArena(arena)}>
              {arena === 'ground' ? <Target size={15} /> : <Orbit size={15} />}<span>{name}</span>
              <ArenaCounts id={`tab-${arena}-counts`} friendly={human[arena].length} enemy={bot[arena].length}
                count={legalInArena(arena)} stage={stage} />
            </button>;
          })}
        </div>
        <div className="arenas" data-active-arena={activeArena}>
          {(['ground', 'space'] as const).map(kind =>
            <Arena key={kind} name={t(kind === 'ground' ? 'GROUND ARENA' : 'SPACE ARENA')} kind={kind}
              ghosts={ghosts} enemyCards={bot[kind]} friendlyCards={human[kind]} cardAction={cardAction}
              onCard={handleCard} inspect={inspect} busy={busy} attackerId={game.prompt?.attackerId} stage={stage} />)}
          {roundCue && <RoundBanner key={roundCue.id} round={roundCue.round} />}
        </div>
        <div className="commander-row friendly-row">
          <PlayerPanel player={human} inspect={inspect} cardAction={cardAction} onCard={handleCard} busy={busy} />
          <div className="commander-meta">
            <button className="resource-mini friendly-resources" aria-label={t('View your resources')}
              onClick={() => setPile({ title: t('Your resources'), cards: human.resources })}>
              <ResourceCounter player={human} />
            </button>
            <PilePanel player={human} open={setPile} />
          </div>
          <Initiative game={game} player={human} />
        </div>
      </div>
      <HandTray mode={handView} onModeChange={setHandView} gameId={game.id} stage={game.training?.status === 'complete' ? 'finished' : stage}
        required={game.training?.status !== 'complete' && (stage === 'resource' || stage === 'mulligan' || ((stage !== 'action' || !!game.training) && human.hand.some(card => !!cardAction(card))))}
        cards={human.hand} readyResources={human.readyResources} totalResources={human.resourceCount}
        playableCount={human.hand.filter(card => cardAction(card)?.intent === 'play').length}
        resourceSelection={game.prompt.resourceSelection} busy={busy} message={feedback.message} openLog={() => setLogOpen(true)}
        renderCard={(card, i, closeHand) => <GameCard hoverPreview={handView !== 'fan'} key={card.uuid || i} card={card} mode="hand" canAct={!!cardAction(card)} action={cardAction(card)} stage={stage} readyResources={human.readyResources}
          onClick={() => { if (stage === 'action' && cardAction(card)) closeHand(); handleCard(card); }} inspect={() => inspect(card)} busy={busy} />} />
      <div className="command-column">
        <BattleFocus game={game} inspect={inspect} />
        {showLog && <aside className="command-sidebar">
          <BattleLog key={game.id} log={game.log} expand={() => setLogOpen(true)} />
        </aside>}
        <div className="command-dock">
          {game.training?.status === 'complete'
            ? <TrainingGuidance training={game.training} onExit={back} onNext={id => void nextTraining(id)} busy={busy} />
            : <>
              <TokenControls game={game} busy={busy} act={act} inspect={inspect} />
              <PromptPanel game={game} busy={busy} act={act} cards={allCards} inspect={inspect}
                notice={cardNotice} clearNotice={() => setCardNotice('')} />
            </>}
          {game.review && <MatchReviewSummary review={game.review} onOpen={openReview} />}
          {game.series && ended && !game.series.done &&
            <button className="secondary-button" onClick={restart}>
              {language === 'sr' ? 'Nastavi seriju' : 'Continue series'}
            </button>}
          {!online && game.warnings?.length ? <button className="secondary-button bot-recovery"
            disabled={busy} onClick={() => void continueBot()}><RotateCcw size={14} />{t('Continue AI turn')}</button> : null}
        </div>
      </div>
    </div>
    {hintOpen && hint && suggestion && <Modal eyebrow="YOUR TURN" title={t('Tactical hint')} close={closeHint}>
      <div className="modal-body hint-body">
        {hintedCard && <CardArtwork card={hintedCard} className={isLandscapeCard(hintedCard) ? 'hint-wide' : 'hint-portrait'} eager />}
        <h3>{t(suggestFirst ? 'Take the first action' : suggestion.displayLabel || suggestion.label)}</h3>
        <p>{t(suggestFirst ? 'Choose “Yourself” to play a card or use an ability before your opponent can act.' : hint.reason)}</p>
        {hintedCard && <button className="secondary-button" onClick={() => { closeHint(); inspect(hintedCard); }}><Eye size={16} />{t('Inspect {name}', { name: hintedCard.name || t('Card') })}</button>}
        <button className="primary-button" onClick={closeHint}>{t('Back to battlefield')}<ArrowRight size={16} /></button>
      </div>
    </Modal>}
    {logOpen && <Modal eyebrow="TACTICAL CENTER" title={t('Battle log')} close={closeLog}><div className="battle-log-overlay">{renderLog()}</div></Modal>}
    {pile && <Modal title={pile.title} close={closePile} wide><div className="pile-grid">{pile.cards.length ? pile.cards.map((card, i) => card.hidden ? <div className="hidden-pile-card" key={i}><Orbit /><span>{t('Hidden card')}</span></div> : <GameCard key={card.uuid || i} pile card={card} mode="hand" canAct={!!cardAction(card)} action={cardAction(card)} stage={stage} onClick={() => { if (cardAction(card)) { handleCard(card); setPile(null); } else { setPile(null); inspect(card); } }} inspect={() => { setPile(null); inspect(card); }} busy={busy} />) : <div className="empty-state">{t('This pile is empty.')}</div>}</div></Modal>}
  </main></BattleFeedbackContext.Provider>;
}

function promptStage(game: GameView): string {
  if (game.winnerIds?.length) return 'finished';
  if (game.prompt.stage) return game.prompt.stage;
  if (game.prompt.type === 'resource' || /cards? to resource/i.test(game.prompt.title)) return 'resource';
  if (game.prompt.type === 'actionWindow') return 'action';
  if (/mulligan/i.test(game.prompt.title)) return 'mulligan';
  if (game.prompt.type === 'initiative') return 'initiative';
  if (game.prompt.attackerId || /target|attack/i.test(game.prompt.title)) return 'target';
  return game.prompt.active ? 'choice' : 'waiting';
}

/** The native optional trigger is a button action. Offer the same action on
 * its source card, without inventing an ordinary attack or changing readiness. */
function findCardAction(game: GameView, card: Card): GameAction | undefined {
  const direct = game.legalActions.find(action => action.type === 'card' && action.cardId === card.uuid);
  if (direct) return direct;
  const ability = game.prompt.ability;
  if (ability?.label !== 'Ambush' || !ability.optional || ability.sourceCard?.uuid !== card.uuid) return undefined;
  const trigger = game.legalActions.find(action => action.type === 'button' && action.arg === 'trigger');
  return trigger ? { ...trigger, intent: 'ability', abilityLabel: 'Ambush', displayLabel: 'Use Ambush' } : undefined;
}

function PlayerPanel({ player, enemy = false, inspect, cardAction, onCard, busy }: { player: Player; enemy?: boolean; inspect: (card: Card) => void; cardAction: (c: Card) => GameAction | undefined; onCard: (card: Card) => void; busy: boolean }) {
  const feedback = useContext(BattleFeedbackContext);
  const { bindCardHover } = useCardHover();
  const { base } = player;
  const maximum = Number(base?.hp) || 30;
  const remaining = base?.remainingHp ?? maximum - (base?.damage || 0);
  const leader = player.leader || player.leaders?.[0];
  const baseRise = useRise(base?.damage || 0);
  const threshold = leader?.cost;
  const progress = !leader?.deployed && !!threshold && player.resourceCount < threshold && !leader?.exhausted;
  const online = useContext(OnlineContext);
  const leaderAction = leader && cardAction(leader);
  const leaderHint = leaderAction && t(leaderAction.intent === 'attack' ? 'ATTACK'
    : leaderAction.intent === 'deploy' ? 'DEPLOY' : leaderAction.intent === 'select' ? 'SELECT TARGET' : 'ABILITY');
  const state = leader?.deployed ? t('DEPLOYED') : leader?.exhausted ? t('EXHAUSTED') : undefined;
  const targetable = base && cardAction(base);
  return <div className={`player-panel ${enemy ? 'enemy' : 'friendly'} ${player.active ? 'player-active' : ''}`}>
    <div className="player-name">
      <span className={enemy ? 'enemy-dot' : 'friendly-dot'} />
      <span>{t(enemy ? online ? 'Opponent' : 'AI OPPONENT' : 'YOUR COMMAND')}</span>
      {player.active && <small>{t('ACTIVE')}</small>}
    </div>
    <div className="player-cards">
      <div className={`leader-mini ${leader?.exhausted ? 'is-exhausted' : ''} ${leader?.deployed ? 'is-deployed' : ''} ${leaderAction ? 'is-legal' : ''}`}>
        <button {...bindCardHover(leader)} data-card-id={leader?.uuid} onClick={() => leader && onCard(leader)}
          disabled={busy || !leader} aria-label={leader?.name || t('Leader')} aria-description={leaderHint || state}>
          <span className="leader-art"><CardImage card={leader} decorative leaderArt /></span>
          <span className="leader-copy">
            <span className="seat-ribbon">{enemy ? online ? t('Opponent') : 'AI' : t('You')}</span>
            <small>{progress
              ? <span className="deploy-progress" title={t('Deploy threshold')}><Zap size={10} />{player.resourceCount}/{threshold}</span>
              : state || t('LEADER')}</small>
            <strong>{leader?.name || t('Leader')}</strong>
          </span>
          {leaderHint && <em className="leader-action-hint">{leaderHint}</em>}
        </button>
        {leader && <IconButton label={t('Inspect {name}', { name: leader.name || '' })} onClick={() => inspect(leader)}>
          <Maximize2 size={11} />
        </IconButton>}
        {!leader?.deployed && <DuelMark cardId={leader?.uuid} />}
      </div>
      <button {...bindCardHover(base)} data-card-id={base?.uuid}
        className={`base-panel ${remaining <= maximum / 4 ? 'base-critical' : ''} ${targetable ? 'is-legal' : ''} ${feedback.damaged.has(base.uuid) ? 'is-damaged' : ''} ${feedback.healed.has(base.uuid) ? 'is-healed' : ''}`}
        onClick={() => base && onCard(base)} disabled={busy || !base} aria-description={targetable ? t('TARGET BASE') : undefined}
        aria-label={t('{name}, {hp} of {max} health', { name: base?.name || t('Base'), hp: remaining, max: maximum })}>
        <span className="base-art"><CardImage card={base} decorative /></span>
        <span className="base-content">
          <span className="base-name"><Shield size={12} /><span>{base?.name || t('BASE')}</span></span>
          <span key={baseRise} className={`base-health${baseRise ? ' is-lowered' : ''}`}>
            <strong>{remaining}</strong><span>{t('/ ')}{maximum}</span>
          </span>
          <span className="health-track"><i style={{ width: `${Math.max(0, Math.min(100, remaining / maximum * 100))}%` }} /></span>
          {targetable && <span className="base-target-label"><Crosshair size={10} />{t('TARGET BASE')}</span>}
        </span>
        <CardEffects cardId={base.uuid} />
        <DuelMark cardId={base.uuid} />
      </button>
    </div>
  </div>;
}

function ResourceCounter({ player, enemy = false }: { player: Player; enemy?: boolean }) {
  return <>
    <Zap size={enemy ? 14 : 17} />
    <strong>{player.readyResources}<small>/{player.resourceCount}</small></strong>
    <span>{t(enemy ? 'RESOURCES' : 'READY RESOURCES')}</span>
    <div className="resource-pips" aria-hidden="true">
      {Array.from({ length: Math.min(player.resourceCount, 12) }, (_, i) =>
        <i key={i} className={i < player.readyResources ? 'ready' : ''} />)}
    </div>
  </>;
}

function PilePanel({ player, enemy = false, open }: { player: Player; enemy?: boolean; open: (p: { title: string; cards: Card[] }) => void }) {
  const discard = player.discard;
  const top = discard.at(-1);
  const title = t(enemy ? 'Opponent discard pile' : 'Your discard pile');
  return <div className="pile-panel">
    <div className="pile-stat draw-pile" title={t('Cards in deck')}>
      <Layers3 size={16} /><strong>{player.deckCount}</strong><span>{t('DECK')}</span>
    </div>
    <button className="pile-stat discard-pile" title={title} onClick={() => open({ title, cards: discard })}>
      <Layers3 size={16} />
      {top && !top.hidden && <span className="discard-face"><CardImage card={top} decorative /></span>}
      <strong>{discard.length}</strong><span>{t('DISCARD')}</span>
    </button>
  </div>;
}
function Initiative({ game, player }: { game: GameView; player: Player }) { const gained = useRise(player.hasInitiative ? 1 : 0); return <div className={`initiative ${player.hasInitiative ? 'held' : ''}`} title={t(player.hasInitiative ? 'Has initiative' : 'No initiative')}><div key={gained} className={gained && player.hasInitiative ? 'is-gained' : undefined}><Crosshair size={23} /></div><span>{t('INITIATIVE')}</span><small>{player.hasInitiative ? t(game.initiativeClaimed ? 'CLAIMED' : 'READY') : '—'}</small></div>; }
/** A defeated unit keeps the place it held while it is shown leaving. */
function laneItems(cards: Card[], ghosts: DefeatGhostEntry[]): ({ card: Card; ghost?: undefined } | { ghost: DefeatGhostEntry; card?: undefined })[] {
  const items: ({ card: Card; ghost?: undefined } | { ghost: DefeatGhostEntry; card?: undefined })[] = cards.map(card => ({ card }));
  for (const ghost of [...ghosts].sort((left, right) => left.index - right.index)) items.splice(Math.min(ghost.index, items.length), 0, { ghost });
  return items;
}
function ArenaCounts({ id, friendly, enemy, count, stage }: { id?: string; friendly: number; enemy: number; count: number; stage: string }) {
  const online = useContext(OnlineContext);
  const highlight = count > 0 && (stage === 'target' || stage === 'action');
  const actions = t(stage === 'target' ? 'Available targets: {count}' : 'Available actions: {count}', { count });
  const details = [t('Your units: {count}', { count: friendly }), t('Opponent units: {count}', { count: enemy }), highlight && actions].filter(Boolean).join('. ');
  return <span className="arena-counts" role="group" id={id} aria-label={details} title={details}>
    {highlight && <span className="arena-options">{stage === 'target' ? <Crosshair size={12} /> : <Zap size={12} />}{count}</span>}
    <span className="arena-count-friendly">{t('You')} <b>{friendly}</b></span>
    <span className="arena-count-enemy">{online ? 'P2' : 'AI'} <b>{enemy}</b></span>
  </span>;
}

function ArenaLane({ enemy, children }: { enemy: boolean; children: ReactNode }) {
  const { ref, className, overflowing } = useOverflowCues();
  const name = t(enemy ? 'Opponent units' : 'Your units');
  const move = (direction: number) => {
    const lane = ref.current;
    if (!lane) return;
    lane.scrollBy({ left: direction * lane.clientWidth * .75, behavior: smoothScroll() });
  };
  return <div className="arena-lane">
    <div ref={ref} tabIndex={overflowing ? 0 : undefined} role="group" aria-label={name}
      className={`arena-side ${enemy ? 'enemy-arena' : 'friendly-arena'} ${className}`}>{children}</div>
    {overflowing && <>
      <button className="lane-scroll previous" aria-label={`${name}, ${t('Previous cards')}`}
        disabled={!className.includes('can-scroll-left')} onClick={() => move(-1)}><ArrowLeft size={14} /></button>
      <button className="lane-scroll next" aria-label={`${name}, ${t('Next cards')}`}
        disabled={!className.includes('can-scroll-right')} onClick={() => move(1)}><ArrowRight size={14} /></button>
    </>}
  </div>;
}

function Arena({ name, kind, ghosts, enemyCards, friendlyCards, cardAction, onCard, inspect, busy, attackerId, stage }: { name: string; kind: 'ground' | 'space'; ghosts: readonly DefeatGhostEntry[]; enemyCards: Card[]; friendlyCards: Card[]; cardAction: (c: Card) => GameAction | undefined; onCard: (c: Card) => void; inspect: (c: Card) => void; busy: boolean; attackerId?: string; stage: string }) {
  const count = [...friendlyCards, ...enemyCards].filter(card => cardAction(card)).length;
  const lane = (cards: Card[], enemy: boolean) => {
    const items = laneItems(cards, ghosts.filter(ghost => ghost.zone === kind && ghost.playerId === (enemy ? 'bot' : 'human')));
    return <ArenaLane enemy={enemy}>
      {items.map(({ card, ghost }) => ghost
        ? <DefeatGhost key={ghost.id} card={ghost.card} enemy={enemy} />
        : <GameCard key={card.uuid} card={card} canAct={!!cardAction(card)} action={cardAction(card)} stage={stage}
            onClick={() => onCard(card)} inspect={() => inspect(card)} busy={busy} enemy={enemy} attacking={attackerId === card.uuid} />)}
      {!items.length && <div className="arena-empty"><span /><small>{t(enemy ? 'OPPONENT SECTOR' : 'YOUR SECTOR')}</small><span /></div>}
    </ArenaLane>;
  };
  return <section id={`arena-${kind}`} className={`arena arena-${kind}`} aria-label={name}>
    <div className="arena-label">
      {kind === 'ground' ? <Target size={14} /> : <Orbit size={15} />}<span>{name}</span>
      <ArenaCounts friendly={friendlyCards.length} enemy={enemyCards.length} count={count} stage={stage} />
    </div>
    {lane(enemyCards, true)}
    <div className="arena-midline"><i /><span className="zone-name">{t(kind === 'ground' ? 'GROUND' : 'SPACE')}</span><i /><ArenaDefeats kind={kind} /></div>
    {lane(friendlyCards, false)}
  </section>;
}
function GameCard({ hoverPreview = true, card, canAct, action, stage = 'choice', readyResources, onClick, inspect, busy, mode = 'unit', enemy = false, attacking = false, pile = false }: { hoverPreview?: boolean; pile?: boolean; card: Card; canAct: boolean; action?: GameAction; stage?: string; readyResources?: number; onClick: () => void; inspect: () => void; busy: boolean; mode?: 'unit' | 'hand'; enemy?: boolean; attacking?: boolean }) {
  const feedback = useContext(BattleFeedbackContext);
  const { bindCardHover } = useCardHover();
  const events = feedback.byCard[card.uuid] || [];
  const damageRise = useRise(mode === 'unit' ? card.damage || 0 : 0);
  const shields = card.upgrades?.filter(upgrade => upgrade.name === 'Shield').length || 0;
  const extras = (card.upgrades?.length || 0) - shields;
  const ambushAction = canAct && action?.abilityLabel === 'Ambush';
  const intent = action?.intent || (stage === 'resource' ? 'resource' : stage === 'action' ? mode === 'hand' ? 'play' : 'attack' : 'select');
  const cost = card.playCost ?? card.cost;
  const unaffordable = !pile && stage === 'action' && mode === 'hand' && !canAct && readyResources != null && cost != null && cost > readyResources;
  const resourceState = pile && !canAct && card.zone === 'resource' && card.exhausted != null ? card.exhausted ? 'Exhausted' : 'Ready' : '';
  const actionLabel = ambushAction ? t('Use Ambush') : canAct ? t(intent === 'resource' ? card.selected ? 'RESOURCE SELECTED' : 'RESOURCE' : intent === 'play' ? 'PLAY' : intent === 'attack' ? 'ATTACK' : intent === 'deploy' ? 'DEPLOY' : intent === 'ability' ? 'ABILITY' : card.selected ? 'SELECTED' : 'SELECT TARGET') : unaffordable ? t('NEED +{count}', { count: Math.max(0, (cost || 0) - (readyResources || 0)) }) : resourceState ? t(resourceState) : !pile && stage === 'action' && mode === 'hand' ? t('UNAVAILABLE') : '';
  const actionBadge = actionLabel && <span className={`card-action-label card-action-${ambushAction ? 'ambush' : resourceState ? `state-${resourceState.toLowerCase()}` : intent}`}>{canAct && intent === 'attack' ? <Swords size={10} /> : canAct && intent === 'play' ? <Plus size={10} /> : canAct && intent === 'resource' ? <Zap size={10} /> : null}{actionLabel}{canAct && intent === 'play' && cost != null && <b>{cost}</b>}</span>;
  const face = <><CardImage card={card} decorative /><span className="game-card-shade" /><span className="card-cost" title={t('Resource cost')}>{cost ?? '•'}</span>
    {card.selected && <span className="card-selected-badge" data-selection-order={card.selectionOrder || undefined} aria-label={card.selectionOrder ? t('Selection {number}', { number: card.selectionOrder }) : t('SELECTED')}>{card.selectionOrder || <Check size={15} />}</span>}
    <span className="game-card-name">{card.name}</span>
    {mode === 'unit' && <span className="unit-stats"><span className="stat-power"><Swords size={12} />{card.power ?? 0}</span>
      {(card.damage || 0) > 0 && <span key={damageRise} className={`stat-damage damage-counter${damageRise ? ' is-raised' : ''}`} title={t('{count} damage', { count: card.damage || 0 })}>{card.damage}</span>}
      <span key={`health-${damageRise}`} className={`stat-health${damageRise ? ' is-lowered' : ''}`}><Shield size={12} />{card.remainingHp ?? card.hp ?? 0}</span></span>}
  </>;
  return <div {...bindCardHover(card, { disabled: busy || !hoverPreview })} className={`game-card ${card.exhausted && canAct ? 'has-card-action' : ''} ${ambushAction ? 'is-ambush-source' : ''} ${mode === 'hand' ? 'hand-card' : 'unit-card has-status-pocket'} ${canAct ? 'is-legal' : ''} ${canAct && intent === 'play' ? 'is-playable' : ''} ${unaffordable ? 'is-unaffordable' : ''} ${canAct && intent === 'select' ? 'is-target' : ''} ${card.selected ? 'is-selected' : ''} ${card.exhausted ? 'is-exhausted' : ''} ${enemy ? 'enemy-card' : ''} ${mode === 'unit' && cardType(card as Card) === 'leader' ? 'is-leader-unit' : ''} ${attacking ? 'is-attacking' : ''} ${feedback.added.has(card.uuid) ? 'is-new' : ''} ${feedback.damaged.has(card.uuid) ? 'is-damaged' : ''} ${feedback.healed.has(card.uuid) ? 'is-healed' : ''} ${events.some(event => event.kind === 'shieldBreak') ? 'is-shield-hit' : ''}`}>
    <button className="game-card-click" data-card-id={card.uuid} data-card-type={cardType(card)} onClick={onClick} disabled={busy}
      title={t(canAct ? action?.displayLabel || actionLabel : card.playBlockedReason || card.name)}
      aria-label={`${card.name}, ${mode === 'unit' ? `${t('Power')} ${card.power ?? 0}, ${t('Health')} ${card.remainingHp ?? card.hp ?? 0}, ${t('{count} damage', { count: card.damage || 0 })}, ` : ''}${card.exhausted ? `${t('Exhausted')}, ` : ''}${actionLabel || t('inspect card')}`} aria-pressed={card.selected || undefined}>
      {mode === 'unit' ? <><span className="card-face">{face}</span><span className="card-status-pocket">
        {canAct && actionBadge}{card.exhausted ? <span className="card-exhausted-token"><RotateCcw size={9} />{t('Exhausted')}</span> : !canAct && actionBadge}
      </span></> : <>{face}{actionBadge}</>}
    </button>
    <IconButton className="card-inspect" label={t('Inspect {name}', { name: card.name || '' })} onClick={inspect}><Maximize2 size={13} /></IconButton>
    {!!card.upgrades?.length && <span className="upgrade-badge">
      {shields > 0 && <span className="shield-count" aria-label={t('Shields · {count}', { count: shields })}><ShieldCheck size={13} />{shields}</span>}
      {extras > 0 && <span className="upgrade-count" aria-label={t('Other upgrades · {count}', { count: extras })}><ArrowUpRight size={12} />{extras}</span>}
    </span>}
    {!!card.captured?.length && <span className="capture-badge">{card.captured.length} {t('captured')}</span>}
    <CardEffects cardId={card.uuid} />
    {mode === 'unit' && <DuelMark cardId={card.uuid} />}
  </div>;
}

function PromptPanel({ game, busy, act, cards, inspect, notice, clearNotice }: { game: GameView; busy: boolean; act: (action: GameAction) => Promise<void>; cards: Card[]; inspect: (card: Card) => void; notice: string; clearNotice: () => void }) {
  const prompt = game.prompt;
  const { bindCardHover } = useCardHover();
  const ambush = prompt.ability?.label === 'Ambush' ? prompt.ability : null;
  const optionalAbility = prompt.type === 'optionalTrigger' && prompt.ability?.optional ? prompt.ability : null;
  const [number, setNumber] = useState('0'); const [dropdown, setDropdown] = useState(''); const [distribution, setDistribution] = useState<Record<string, number>>({});
  const [choicesOpen, setChoicesOpen] = useState(false); const [claimAction, setClaimAction] = useState<GameAction | null>(null);
  const closeChoices = useCallback(() => setChoicesOpen(false), []); const closeClaim = useCallback(() => setClaimAction(null), []);
  const triggerWindow = prompt.type === 'triggerWindow';
  const manyTriggers = triggerWindow && prompt.buttons.length > 3;
  const complex = !!(prompt.number || prompt.dropdown?.length || prompt.displayCards?.length || prompt.distribution || manyTriggers);
  useEffect(() => { setNumber(String(prompt?.number?.min ?? 0)); setDropdown(prompt?.dropdown?.[0] || ''); setDistribution({}); setChoicesOpen(complex); setClaimAction(null); }, [prompt?.id, prompt?.number?.min, prompt?.dropdown?.join('|'), complex]);
  if (!prompt) return null;
  const stage = promptStage(game);
  const targetCards = cards.filter((card, i, arr) => !card.hidden && prompt.selectableCardIds.includes(card.uuid) && arr.findIndex(c => c.uuid === card.uuid) === i);
  const count = Object.values(distribution).reduce((a, b) => a + b, 0); const d = prompt.distribution;
  const targetCount = Object.values(distribution).filter(value => value > 0).length;
  const validDistribution = !!d && (count === 0 ? !!d.canChooseNoTargets : (d.canDistributeLess ? count <= d.amount : count === d.amount) && (!d.maxTargets || targetCount <= d.maxTargets));
  const buttonAction = (button: PromptButton): GameAction => game.legalActions.find(action => action.type === 'button' && action.arg === button.arg) || { type: 'button', arg: button.arg, method: button.command || 'menuButton', promptId: prompt.id, label: button.text };
  const buttons = (prompt.buttons || []).filter(button => button.command !== 'statefulPromptResults' && !(prompt.number && /^\d+$/.test(button.arg)) && !(prompt.dropdown?.includes(button.arg)));
  const submitDistribution = () => { if (d) void act({ type: 'stateful', promptId: prompt.id, result: { type: d.type, valueDistribution: Object.entries(distribution).filter(([, amount]) => amount > 0).map(([uuid, amount]) => ({ uuid, amount })) } }); };
  const displayCardAction = (card: Card & { cardUuid?: string }): GameAction | undefined => game.legalActions.find(a => a.type === 'card' && a.cardId === (card.uuid || card.cardUuid)) || game.legalActions.find(a => a.type === 'button' && a.arg === (card.uuid || card.cardUuid));
  const finished = game.winnerIds?.length > 0;
  const resourceCount = prompt.resourceSelection?.max || (/Select (\d+) cards? to resource/i.exec(prompt.title)?.[1] ? Number(/Select (\d+)/i.exec(prompt.title)?.[1]) : 2);
  const optionalTitle = optionalAbility?.sourceCard?.name ? t('Ability · {name}', { name: optionalAbility.sourceCard.name }) : t('Optional ability');
  const title = !busy && game.training ? t(game.training.title) : !busy && ambush ? t(ambush.optional ? 'Ambush · {name}' : 'Ambush · Choose a target', { name: ambush.sourceCard?.name || t('Unit') }) : finished ? t('Game complete') : busy ? t('Resolving your action…') : optionalAbility ? optionalTitle : stage === 'resource' ? t(resourceCount === 1 ? 'Resource step · optional' : 'Choose your starting resources') : stage === 'action' ? t('Your action') : stage === 'mulligan' ? t('Keep your hand or redraw?') : stage === 'initiative' ? t('Who takes the initiative?') : triggerWindow ? t('Choose an ability to resolve') : translate(prompt.title) || t('Waiting for the next action…');
  const playableHandCards = game.players.human.hand.filter(card => game.legalActions.some(action => action.type === 'card' && action.cardId === card.uuid)).length;
  const cue = game.training ? t(game.training.instruction) : ambush ? t(ambush.optional ? 'This unit can attack now while exhausted. Use Ambush, then choose a highlighted enemy unit.' : '{name} can attack a highlighted enemy unit now, even while exhausted.', { name: ambush.sourceCard?.name || t('Unit') }) : optionalAbility ? translate(optionalAbility.label) || t('You may use this ability now or skip it.') : triggerWindow ? t('Choose which ability resolves first. Remaining abilities follow.') : stage === 'resource' ? t(resourceCount === 1 ? 'Choose 1 card as a resource, or skip. Then the action phase begins.' : 'Choose 2 cards as resources. Keep low-cost units in hand to play this round.') : stage === 'action' ? t(playableHandCards ? 'Play a card from your hand, attack with a ready unit, or use an ability.' : 'No cards can be played now. Use a ready unit or ability, or pass.') : stage === 'initiative' ? t('The player with initiative takes the first action.') : stage === 'mulligan' ? t('You may replace your entire starting hand once.') : stage === 'target' ? t('Choose a highlighted target. The other arena may also have targets.') : prompt.selectMode === 'multiple' ? t('Select your cards, then confirm the choice.') : '';
  const clickButton = (button: PromptButton) => { const action = buttonAction(button); if (/claim.*initiative/i.test(button.arg + button.text)) setClaimAction(action); else void act(action); };
  // The engine names what is asking (a card, usually) in the prompt's subtitle.
  // Phase-level prompts and the ones that already name their card are left alone.
  const sourceName = !busy && !finished && !game.training && !ambush && !optionalAbility && (stage === 'target' || stage === 'choice')
    && prompt.subtitle && prompt.subtitle !== prompt.title && !/\b(phase|step|round)\b/i.test(prompt.subtitle) ? prompt.subtitle : '';
  const sourceMatches = sourceName ? cards.filter(card => !card.hidden && card.name === sourceName) : [];
  // Only a single printing can be opened without guessing which card was meant.
  const sourceCard = new Set(sourceMatches.map(card => card.id || card.code || card.uuid)).size === 1 ? sourceMatches[0] : undefined;
  const stepNumber = (delta: number) => { const range = prompt.number; if (range) setNumber(old => String(Math.min(range.max, Math.max(range.min, (old !== '' && Number.isFinite(+old) ? Math.trunc(+old) : range.min) + delta)))); };
  const choiceControls = <>
    {sourceName && <div className="prompt-choice-source"><span>{t('Source')}</span>{sourceCard ? <button type="button" className="text-button" {...bindCardHover(sourceCard)} onClick={() => inspect(sourceCard)}>{sourceName}<Eye size={13} /></button> : <strong>{sourceName}</strong>}</div>}
    {!!game.legalActions.filter(action => action.type === 'card').length && !d && <div className="target-action-list expanded-target-list"><div>{game.legalActions.filter(action => action.type === 'card').map((action, i) => <button {...bindCardHover(cards.find(card => card.uuid === action.cardId))} key={`${action.cardId}-${i}`} data-card-id={action.cardId} className="secondary-button small-button" disabled={busy || action.disabled} onClick={() => void act(action)}>{prompt.selectedCardIds.includes(action.cardId || '') && <Check size={13} />}{t(action.displayLabel || action.label || cards.find(card => card.uuid === action.cardId)?.name || 'Hidden card')}</button>)}</div></div>}
    {prompt.number && <div className="number-choice"><label htmlFor="prompt-number">{t('Choose a number')} {t("(")}{prompt.number.min}{t("–")}{prompt.number.max}{t(")")}</label>
      <div className="number-stepper"><IconButton label={t('Decrease')} onClick={() => stepNumber(-1)} disabled={busy || !(+number > prompt.number.min)}><Minus size={17} /></IconButton><input id="prompt-number" type="number" inputMode="numeric" min={prompt.number.min} max={prompt.number.max} value={number} onChange={e => setNumber(e.target.value)} /><IconButton label={t('Increase')} onClick={() => stepNumber(1)} disabled={busy || !(+number < prompt.number.max)}><Plus size={17} /></IconButton></div>
      {prompt.number.max - prompt.number.min <= 20 && <div className="number-chips" role="group" aria-label={t('Choose a number')}>{Array.from({ length: prompt.number.max - prompt.number.min + 1 }, (_, index) => prompt.number!.min + index).map(value => <button type="button" key={value} aria-pressed={number !== '' && +number === value} disabled={busy} onClick={() => setNumber(String(value))}>{value}</button>)}</div>}
      <div className="number-prompt"><button className="primary-button small-button" disabled={busy || !number || +number < prompt.number.min || +number > prompt.number.max || !Number.isInteger(+number)} onClick={() => void act({ type: 'button', arg: number, promptId: prompt.id })}>{t('Confirm')}</button></div></div>}
    {!!prompt.dropdown?.length && <div className="number-prompt"><select aria-label={t('Choose an option')} value={dropdown} onChange={e => setDropdown(e.target.value)}>{prompt.dropdown.map(option => <option key={option}>{option}</option>)}</select><button className="primary-button small-button" disabled={busy} onClick={() => void act({ type: 'button', arg: dropdown, promptId: prompt.id })}>{t('Confirm choice')}</button></div>}
    {!!prompt.displayCards?.length && <div className="display-card-prompt">{prompt.displayCards.map((card, i) => { const action = displayCardAction(card); const perCard = game.legalActions.filter(a => a.type === 'perCard' && a.cardId === (card.uuid || card.cardUuid)); return <div key={card.uuid || card.cardUuid || i}><GameCard card={{ ...card, uuid: card.uuid || card.cardUuid || String(i), selected: card.selected || card.selectionState === 'selected' }} canAct={!!action} action={action} stage={stage} onClick={() => action ? void act(action) : inspect(card)} inspect={() => inspect(card)} busy={busy} mode="hand" />{card.displayText && <small>{t(card.displayText)}</small>}{perCard.map((action, k) => <button key={k} data-action-arg={action.arg} data-card-id={action.cardId} className="secondary-button small-button" disabled={busy} onClick={() => void act(action)}>{translate(action.label)}</button>)}</div>; })}</div>}
    {d && <div className="distribution-prompt"><div className="distribution-heading"><span>{t(d.type.toLowerCase().includes('healing') ? 'Distribute healing' : d.type.toLowerCase().includes('token') ? 'Distribute tokens' : 'Distribute damage')}</span><strong>{count} {t("/ ")}{d.amount}</strong></div>{targetCards.map(card => { const max = d.isIndirectDamage && !card.type?.includes('base') ? Math.min(d.amount, card.remainingHp ?? card.hp ?? d.amount) : d.amount; return <div className="distribution-target" data-target-id={card.uuid} key={card.uuid}><button {...bindCardHover(card)} className="text-button" onClick={() => inspect(card)}>{card.name}<Eye size={13} /></button><div><IconButton label={t('Decrease {name}', { name: card.name || '' })} onClick={() => setDistribution(old => ({ ...old, [card.uuid]: Math.max(0, (old[card.uuid] || 0) - 1) }))} disabled={busy || !distribution[card.uuid]}><Minus size={14} /></IconButton><input type="number" aria-label={t('Amount for {name}', { name: card.name || '' })} min="0" max={max} value={distribution[card.uuid] || 0} onChange={e => setDistribution(old => ({ ...old, [card.uuid]: Math.min(max, Math.max(0, Math.floor(Number(e.target.value) || 0))) }))} /><IconButton label={t('Increase {name}', { name: card.name || '' })} onClick={() => setDistribution(old => ({ ...old, [card.uuid]: Math.min(max, (old[card.uuid] || 0) + 1) }))} disabled={busy || (distribution[card.uuid] || 0) >= max || count >= d.amount}><Plus size={14} /></IconButton></div></div>; })}<div className="distribution-footer"><small>{d.maxTargets ? t('Up to {count} targets. ', { count: d.maxTargets }) : ''}{t(d.canDistributeLess ? 'You may distribute less than the total.' : 'Distribute the full amount.')}</small><button className="primary-button small-button" disabled={busy || !validDistribution} onClick={submitDistribution}>{t('Confirm distribution')}<Check size={15} /></button></div></div>}
    {!!game.warnings?.length && <div className="game-warnings">{game.warnings.map((warning, i) => <p key={i}><CircleHelp size={14} />{t(warning)}</p>)}</div>}
  </>;
  const renderButtons = () => buttons.map((button, i) => {
    const abilityChoice = triggerWindow && !!button.sourceCard;
    const noEffect = abilityChoice && button.hasLegalEffects !== undefined && !button.hasLegalEffects;
    const style = /initiative/i.test(button.text) ? 'initiative-button' : /done|keep|yes|confirm/i.test(button.arg + button.text) || optionalAbility && button.arg === 'trigger' ? 'primary-button small-button' : 'secondary-button small-button';
    return <button {...bindCardHover(button.sourceCard)} key={`${button.arg}-${i}`} data-action-arg={button.arg} className={`${style}${abilityChoice ? ' ability-choice-button' : ''}`} disabled={busy || button.disabled || finished} aria-pressed={button.text === 'Done' ? undefined : button.selected} onClick={() => clickButton(button)}>
      {button.selected && <Check className="prompt-selected-check" size={14} />}{/initiative/i.test(button.text) && <Crosshair size={14} />}
      <span>{abilityChoice ? <><strong>{translate(button.label || button.text)}</strong><small className="ability-source-name">{button.sourceCard?.name}</small>{noEffect && <small className="ability-no-effect">{t('No effect now')}</small>}</> : ambush?.optional && (button.arg === 'trigger' || button.arg === 'pass') ? t(button.arg === 'trigger' ? 'Use Ambush' : 'Skip Ambush') : optionalAbility && (button.arg === 'trigger' || button.arg === 'pass') ? t(button.arg === 'trigger' ? 'Use ability' : 'Skip ability') : translate(button.text)}{/initiative/i.test(button.text) && <small>{t('End your actions this phase')}</small>}</span>
    </button>;
  });
  return <section className={`prompt-panel prompt-stage-${stage} ${prompt.active ? 'prompt-active' : ''} ${busy ? 'prompt-busy' : ''}`} aria-label={t('Commands')} aria-busy={busy} data-ambush-stage={ambush ? ambush.optional ? 'optional' : 'target' : undefined}>
    <div className="prompt-main"><div className="prompt-symbol">{busy ? <LoaderCircle className="spin" size={21} /> : finished ? <Flag size={21} /> : stage === 'resource' ? <Zap size={21} /> : <Crosshair size={21} />}</div><div className={`prompt-copy${game.training ? ' training-active-guidance' : ''}`}><span className={`eyebrow${sourceName ? ' has-source' : ''}`}>{t(finished ? 'MISSION COMPLETE' : stage === 'resource' ? 'RESOURCE SELECTION' : busy ? 'PROCESSING' : prompt.active ? 'YOUR TURN' : 'OPPONENT TURN')}{game.training && <small className="training-inline-step">{t('Step {step} of {total}', { step: game.training.step, total: game.training.totalSteps })}</small>}{stage === 'resource' && <b>{prompt.selectedCardIds.length}{t("/")}{resourceCount}</b>}{sourceName && <em className="prompt-source" title={sourceName}>{sourceName}</em>}</span><h3>{title}</h3>{cue && <p className="context-banner">{cue}</p>}{notice && <p className="card-notice" role="status">{t(notice)}<button onClick={clearNotice} aria-label={t('Dismiss')}><X size={12} /></button></p>}</div><div className="prompt-buttons">{!manyTriggers && renderButtons()}{(complex || game.legalActions.some(action => action.type === 'card')) && <button className="secondary-button small-button prompt-more-button" onClick={() => setChoicesOpen(true)} disabled={busy}><Layers3 size={13} /><span>{t(complex ? 'Choose options' : stage === 'action' ? 'All actions' : 'All targets')}</span></button>}</div></div>
    {choicesOpen && <Modal eyebrow="YOUR TURN" title={triggerWindow ? t('Choose an ability to resolve') : translate(prompt.title) || t('Available choices')} close={closeChoices} wide><div className="prompt-choice-body">{choiceControls}<div className="modal-actions prompt-modal-actions">{renderButtons()}<button className="secondary-button small-button" onClick={closeChoices}>{t('Back to battlefield')}</button></div></div></Modal>}
    {claimAction && <Modal eyebrow="YOUR TURN" title={t('Claim initiative?')} close={closeClaim}><div className="modal-body claim-confirmation"><Crosshair size={32} /><p>{t('You will take no more actions this phase. Your opponent may keep playing. You act first next round.')}</p><div className="claim-actions"><button className="secondary-button" onClick={closeClaim}>{t('Keep playing')}</button><button className="primary-button" disabled={busy} onClick={() => { const action = claimAction; setClaimAction(null); void act(action); }}>{t('Claim initiative')}</button></div></div></Modal>}
  </section>;
}

function TokenControls({ game, busy, act, inspect }: { game: GameView; busy: boolean; act: (action: GameAction) => Promise<void>; inspect: (card: Card) => void }) {
  const { bindCardHover } = useCardHover();
  const players = Object.values(game.players).filter(player => player.forceToken?.active || player.credits?.length);
  if (!players.length) return null;
  return <div className="token-controls">{players.map(player => <div key={player.id}><span className="eyebrow">{t(player.id === 'human' ? 'YOUR TOKENS' : 'ENEMY TOKENS')}</span>{player.forceToken?.active && <button data-card-id={player.forceToken?.uuid} className={`token-button ${game.legalActions.some(action => action.cardId === player.forceToken?.uuid) ? 'is-legal' : ''}`} disabled={busy || !game.legalActions.some(action => action.cardId === player.forceToken?.uuid)} onClick={() => { const action = game.legalActions.find(action => action.cardId === player.forceToken?.uuid); if (action) void act(action); }}><Orbit size={15} />{t('The Force')}</button>}{player.credits?.map(card => <button {...bindCardHover(card)} data-card-id={card.uuid} className={`token-button ${game.legalActions.some(action => action.cardId === card.uuid) ? 'is-legal' : ''}`} disabled={busy} key={card.uuid} onClick={() => { const action = game.legalActions.find(action => action.cardId === card.uuid); if (action) void act(action); else if (!card.hidden) inspect(card); }}><Zap size={14} />{card.name || t('Credit')}</button>)}</div>)}</div>;
}

function RulesContent({ openSources, version }: { openSources: () => void; version: string }) {
  return <div className="modal-body rules-content"><div className="rules-intro"><Crosshair size={32} /><div><h3>{t("Tvoja misija: uništi protivničku bazu.")}</h3><p>{t("Sustav obrađuje troškove, dopuštene ciljeve, okidače i učinke. Ti donosiš odluke.")}</p></div></div><div className="rules-grid"><article><span>{t("01 / PRIPREMA")}</span><h3>{t("Odaberi resurse")}</h3><p>{t("Počinješ sa šest karata. Možeš jednom zamijeniti cijelu početnu ruku. Zatim odaberi dvije karte iz ruke koje postaju resursi.")}</p></article><article><span>{t("02 / AKCIJSKA FAZA")}</span><h3>{t("Jedna akcija naizmjence")}</h3><p>{t("Odigraj kartu, napadni spremnom jedinicom, upotrijebi sposobnost ili preuzmi inicijativu. Označene karte imaju dostupnu akciju ili su dopušteni ciljevi.")}</p></article><article><span>{t("03 / BORBA")}</span><h3>{t("Dvije zasebne arene")}</h3><p>{t("Kopnene jedinice napadaju u kopnenoj areni, svemirske u svemirskoj. Obje mogu napasti bazu. Jedinice istodobno nanose štetu, osim kada učinak karte kaže drukčije.")}</p></article><article><span>{t("04 / NOVA RUNDA")}</span><h3>{t("Regrupiranje")}</h3><p>{t("Izvuci dvije karte, po želji pretvori jednu kartu iz ruke u resurs i pripremi iscrpljene karte. Igrač s inicijativom započinje sljedeću rundu.")}</p></article></div><div className="rules-ambush-note"><h3>{t("Ambush needs an enemy unit")}</h3><p>{t("Ambush can immediately attack an enemy unit in the same arena, even while exhausted. It does not ready the unit. A base is not a legal Ambush target unless a card explicitly allows it.")}</p></div><div className="rules-tips"><h3>{t("Komande na bojištu")}</h3><p><span className="example-outline" /> {t("Označena karta — klikni za akciju ili odabir cilja.")}</p><p><Maximize2 size={15} /> {t("Povećalo — otvori sliku, tekst i stanje karte.")}</p><p><Check size={15} /> {t("Kod višestrukog odabira označi karte, zatim potvrdi.")}</p><p><Crosshair size={15} /> {t("Preuzimanje inicijative završava tvoje akcije za ovu fazu.")}</p></div><div className="notice"><BookOpen size={18} /><span>{t("Tekst na kartama može promijeniti osnovna pravila. Izvorni nazivi i tekst sposobnosti ostaju na engleskom radi preciznosti.")}{version ? t(' Reference: {version}.', { version }) : ''}</span></div><button className="secondary-button" onClick={openSources}>{t("Službena pravila, errata i izvori ")}<ExternalLink size={16} /></button></div>;
}
