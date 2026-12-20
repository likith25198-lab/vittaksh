import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  FileAudio,
  History,
  Maximize2,
  Minimize2,
  Minus,
  Newspaper,
  Pause,
  Play,
  Radio,
  Shield,
  Snowflake,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../lib/api';
import { createMarketSocket } from '../lib/socket';
import {
  formatClockTime,
  formatElapsed,
  formatINR,
  formatSignedINR,
  formatSignedPct,
  formatTimer,
} from '../lib/format';
import { STOCK_COLORS, type PricePoint, type PublicMarketState, type PublicNewsItem, type PublicStockState, type StockSymbol } from '../types';
import { StockLogo } from '../components/StockLogo';
import { CombinedPriceChart } from '../components/CombinedPriceChart';
import { InfinityStandbyIntro } from '../components/infinity/InfinityStandbyIntro';
import { StoneRevealOverlay } from '../components/infinity/StoneRevealOverlay';
import {
  FinalEventResultsScreen,
  IntermissionScreen,
  PostRound6HoldScreen,
  SixStoneProgressStrip,
  SnapFinaleSequence,
} from '../components/infinity/IntermissionAndFinale';
import { ProjectorAudioDrawer } from '../components/infinity/ProjectorAudioDrawer';
import {
  EMBEDDED_TRACK_NAME,
  EMBEDDED_TRACK_URL,
  projectorAudio,
  restoreLocalTrack,
} from '../lib/audioManager';
import {
  INFINITY_BACKGROUNDS,
  STONE_BY_ID,
  type InfinityShowState,
  type RehearsalState,
  type ShowCue,
} from '../lib/infinityTypes';

type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'disconnected';

export const MarketDashboardPage: React.FC = () => {
  const [state, setState] = useState<PublicMarketState | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showNewsDrawer, setShowNewsDrawer] = useState(false);
  const [flashes, setFlashes] = useState<Partial<Record<StockSymbol, 'up' | 'down'>>>({});
  const [breakingToast, setBreakingToast] = useState<PublicNewsItem | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeNewsIndex, setActiveNewsIndex] = useState(0);
  const [newsLoopPaused, setNewsLoopPaused] = useState(false);
  const [newsCycleKey, setNewsCycleKey] = useState(0);
  const [audioDrawerOpen, setAudioDrawerOpen] = useState(false);
  const [infinityShow, setInfinityShow] = useState<InfinityShowState | null>(null);
  const [rehearsal, setRehearsal] = useState<RehearsalState | null>(null);
  const [phaseRemainingSec, setPhaseRemainingSec] = useState(180);
  const [audioUi, setAudioUi] = useState({
    enabled: false,
    muted: false,
    musicVolume: 0.78,
    sfxVolume: 0.85,
    uploadedOnly: true,
    trackName: null as string | null,
    trackSource: null as 'embedded' | 'custom' | null,
    trackDurationSec: null as number | null,
    shortTrackWarning: false,
    needsReselect: false,
    enableLast10Ticks: true,
  });

  const projectorIdRef = useRef<string>(
    (() => {
      try {
        const existing = sessionStorage.getItem('vittaksh_projector_id');
        if (existing) return existing;
        const id = `proj-${Math.random().toString(36).slice(2, 9)}`;
        sessionStorage.setItem('vittaksh_projector_id', id);
        return id;
      } catch {
        return `proj-${Math.random().toString(36).slice(2, 9)}`;
      }
    })()
  );
  const socketRef = useRef<ReturnType<typeof createMarketSocket> | null>(null);
  const playedCueIdsRef = useRef<Set<string>>(new Set());
  const cuesSeededRef = useRef(false);
  const audioUiRef = useRef(audioUi);
  const lastPhaseCueRef = useRef<string | null>(null);
  const lastSnapKeyRef = useRef<string | null>(null);
  const lastTickSecRef = useRef<number | null>(null);
  const lastPricesRef = useRef<Partial<Record<StockSymbol, number>>>({});
  const flashTimersRef = useRef<Partial<Record<StockSymbol, number>>>({});
  const toastTimerRef = useRef<number | null>(null);
  const prevNewsTopIdRef = useRef<string | null>(null);
  const NEWS_ROTATE_MS = 7000;

  useEffect(() => {
    audioUiRef.current = audioUi;
  }, [audioUi]);

  const sendAudioReport = useCallback((override?: Partial<typeof audioUi>) => {
    const cur = { ...audioUiRef.current, ...(override || {}) };
    socketRef.current?.emit('projector:audio', {
      clientId: projectorIdRef.current,
      label: 'Venue Projector',
      enabled: cur.enabled,
      trackLoaded: Boolean(cur.trackName),
      trackName: cur.trackName,
      trackDurationSec: cur.trackDurationSec,
      shortTrackWarning: cur.shortTrackWarning,
      muted: cur.muted,
      uploadedOnly: cur.uploadedOnly,
      musicVolume: cur.musicVolume,
      sfxVolume: cur.sfxVolume,
      needsReselect: cur.needsReselect,
      playbackBlocked: projectorAudio.playbackBlocked,
    });
  }, []);

  const updateAudioState = useCallback(
    (patch: Partial<typeof audioUi>) => {
      setAudioUi((prev) => {
        const next = { ...prev, ...patch };
        sendAudioReport(next);
        return next;
      });
    },
    [sendAudioReport]
  );

  const handleEnableSound = useCallback(async () => {
    const ok = await projectorAudio.enableSound();
    updateAudioState({ enabled: ok });
    // If sound is enabled while already inside active rounds, start the looping track right away!
    const curPhase = infinityShow?.phase;
    if (
      ok &&
      infinityShow?.enabled &&
      !infinityShow.mutedByHost &&
      !infinityShow.roundMusicMutedByHost &&
      (curPhase === 'trading' ||
        curPhase === 'intermission' ||
        curPhase === 'post_round_6' ||
        (curPhase === 'reveal' && infinityShow.currentRound >= 1))
    ) {
      void projectorAudio.startRoundLoop();
    }
  }, [updateAudioState, infinityShow]);

  const handleTrackSelected = useCallback(
    async (file: File) => {
      const dur = await projectorAudio.loadTrackFile(file, file.name, true);
      updateAudioState({
        trackName: file.name,
        trackSource: 'custom',
        trackDurationSec: dur > 0 ? Math.round(dur * 10) / 10 : null,
        shortTrackWarning: dur > 0 && dur < 89,
        needsReselect: false,
      });
    },
    [updateAudioState]
  );

  const handleRestoreEmbeddedTrack = useCallback(async () => {
    await projectorAudio.clearTrack();
    const dur = await projectorAudio.loadTrackUrl(
      EMBEDDED_TRACK_URL,
      EMBEDDED_TRACK_NAME,
      'embedded'
    );
    if (projectorAudio.trackName) {
      updateAudioState({
        trackName: EMBEDDED_TRACK_NAME,
        trackSource: 'embedded',
        trackDurationSec: dur > 0 ? Math.round(dur * 10) / 10 : null,
        shortTrackWarning: dur > 0 && dur < 89,
        needsReselect: false,
      });
    } else {
      updateAudioState({
        trackName: null,
        trackSource: null,
        trackDurationSec: null,
        shortTrackWarning: false,
        needsReselect: true,
      });
    }
  }, [updateAudioState]);

  const handleClearTrack = useCallback(async () => {
    await projectorAudio.clearTrack();
    updateAudioState({
      trackName: null,
      trackSource: null,
      trackDurationSec: null,
      shortTrackWarning: false,
      needsReselect: false,
    });
  }, [updateAudioState]);

  // Preload all 8 Infinity background images so round transitions & reveals are instant
  useEffect(() => {
    for (const url of Object.values(INFINITY_BACKGROUNDS)) {
      const img = new Image();
      img.src = url;
    }
  }, []);

  // Auto-load the embedded event MP3 on startup (or restore a manual custom override from IndexedDB)
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const saved = await restoreLocalTrack();
      if (cancelled) return;
      if (saved?.blob) {
        const dur = await projectorAudio.loadTrackFile(saved.blob, saved.name, false);
        if (cancelled) return;
        updateAudioState({
          trackName: saved.name,
          trackSource: 'custom',
          trackDurationSec: dur > 0 ? Math.round(dur * 10) / 10 : null,
          shortTrackWarning: dur > 0 && dur < 89,
          needsReselect: false,
        });
        return;
      }

      const dur = await projectorAudio.loadTrackUrl(
        EMBEDDED_TRACK_URL,
        EMBEDDED_TRACK_NAME,
        'embedded'
      );
      if (cancelled) return;
      if (projectorAudio.trackName) {
        updateAudioState({
          trackName: EMBEDDED_TRACK_NAME,
          trackSource: 'embedded',
          trackDurationSec: dur > 0 ? Math.round(dur * 10) / 10 : null,
          shortTrackWarning: dur > 0 && dur < 89,
          needsReselect: false,
        });
      } else {
        updateAudioState({
          trackName: null,
          trackSource: null,
          trackDurationSec: null,
          shortTrackWarning: false,
          needsReselect: true,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [updateAudioState]);

  // Play one-shot server cue strictly ONCE per unique cue ID (never replays on refresh/reconnect!)
  const handleCue = useCallback((cue: ShowCue) => {
    if (!cue?.id || playedCueIdsRef.current.has(cue.id)) return;
    playedCueIdsRef.current.add(cue.id);
    if (audioUiRef.current.muted) return;

    if (cue.type === 'opening_bell') {
      projectorAudio.stopMusic(true);
      projectorAudio.playOpeningBell();
    } else if (cue.type === 'closing_bell') {
      projectorAudio.playClosingBell();
    } else if (cue.type === 'stone_reveal' && cue.stoneId) {
      projectorAudio.playStoneRevealSfx(cue.stoneId);
    } else if (cue.type === 'news_alert') {
      projectorAudio.playNewsAlert(Boolean(cue.major));
    } else if (cue.type === 'stop_all') {
      projectorAudio.stopAll();
    } else if (cue.type === 'sound_test') {
      projectorAudio.playSoundTest();
    } else if (cue.type === 'results_fade') {
      // Final results cue plays AFTER the 2-second black silence!
      if (audioUiRef.current.trackName) {
        void projectorAudio.playCueSegment('results', { fadeInSec: 0.9, fadeOutSec: 1.5 });
      }
    }
  }, []);

  const triggerFlashes = useCallback((stocks: PublicStockState[]) => {
    const updates: Partial<Record<StockSymbol, 'up' | 'down'>> = {};
    for (const s of stocks) {
      const prev = lastPricesRef.current[s.symbol];
      if (prev !== undefined && s.currentPrice !== prev) {
        updates[s.symbol] = s.currentPrice > prev ? 'up' : 'down';
      }
      lastPricesRef.current[s.symbol] = s.currentPrice;
    }
    if (Object.keys(updates).length > 0) {
      setFlashes((prev) => ({ ...prev, ...updates }));
      for (const sym of Object.keys(updates) as StockSymbol[]) {
        if (flashTimersRef.current[sym]) window.clearTimeout(flashTimersRef.current[sym]);
        flashTimersRef.current[sym] = window.setTimeout(() => {
          setFlashes((prev) => {
            const copy = { ...prev };
            delete copy[sym];
            return copy;
          });
        }, 900);
      }
    }
  }, []);

  const fetchSnapshot = useCallback(async () => {
    try {
      const data = await apiRequest<PublicMarketState>('/api/public/state');
      setState(data);
      setLoadError(null);
      if (data.infinityShow) {
        if (!cuesSeededRef.current) {
          cuesSeededRef.current = true;
          for (const cid of data.infinityShow.cueHistory ?? []) {
            playedCueIdsRef.current.add(cid);
          }
        }
        setInfinityShow(data.infinityShow);
        setPhaseRemainingSec(data.infinityShow.phaseRemainingSec);
      }
      if (data.rehearsal !== undefined) {
        setRehearsal(data.rehearsal ?? null);
      }
      for (const s of data.stocks) {
        lastPricesRef.current[s.symbol] = s.currentPrice;
      }
    } catch (err) {
      setLoadError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void fetchSnapshot();
    const socket = createMarketSocket();
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnection('live');
      socket.emit('request:sync');
      socket.emit('projector:register', {
        clientId: projectorIdRef.current,
        label: 'Venue Projector',
        ...audioUiRef.current,
        trackLoaded: Boolean(audioUiRef.current.trackName),
      });
    });

    socket.on('disconnect', () => {
      setConnection('reconnecting');
    });

    socket.io.on('reconnect_attempt', () => {
      setConnection('reconnecting');
    });

    socket.io.on('reconnect_failed', () => {
      setConnection('disconnected');
    });

    socket.on('connect_error', () => {
      setConnection((prev) => (prev === 'connecting' ? 'disconnected' : 'reconnecting'));
    });

    socket.on('market:state', (full: PublicMarketState) => {
      setState(full);
      setLoadError(null);
      for (const s of full.stocks) lastPricesRef.current[s.symbol] = s.currentPrice;
    });

    socket.on(
      'market:timer',
      (t: {
        remainingSec: number;
        elapsedSec: number;
        status: PublicMarketState['session']['status'];
        pricesFrozen: boolean;
      }) => {
        setState((prev) =>
          prev
            ? {
              ...prev,
              session: {
                ...prev.session,
                remainingSec: t.remainingSec,
                elapsedSec: t.elapsedSec,
                status: t.status,
                pricesFrozen: t.pricesFrozen,
              },
            }
            : prev
        );
      }
    );

    socket.on(
      'market:tick',
      (payload: {
        session: {
          id: string;
          status: PublicMarketState['session']['status'];
          remainingSec: number;
          elapsedSec: number;
          pricesFrozen: boolean;
        };
        stocks: PublicStockState[];
        point: PricePoint;
      }) => {
        triggerFlashes(payload.stocks);
        setState((prev) => {
          if (!prev) return prev;
          const exists = prev.history.some((p) => p.id === payload.point.id);
          const nextHistory = exists ? prev.history : [...prev.history, payload.point];
          return {
            ...prev,
            session: {
              ...prev.session,
              remainingSec: payload.session.remainingSec,
              elapsedSec: payload.session.elapsedSec,
              status: payload.session.status,
              pricesFrozen: payload.session.pricesFrozen,
            },
            stocks: payload.stocks,
            history: nextHistory,
          };
        });
      }
    );

    socket.on('market:news', (newsItem: PublicNewsItem) => {
      // Immediately prepend into live news state & restart loop at newest item
      setState((prev) => {
        if (!prev) return prev;
        const filtered = prev.news.filter((n) => n.id !== newsItem.id);
        return {
          ...prev,
          news: [newsItem, ...filtered],
        };
      });
      if (!newsItem.hiddenFromDisplay) {
        setActiveNewsIndex(0);
        setNewsCycleKey((k) => k + 1);
      }
      if (newsItem.isBreaking && !newsItem.hiddenFromDisplay) {
        setBreakingToast(newsItem);
        if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => setBreakingToast(null), 16000);
      }
    });

    socket.on('infinity:state', (show: InfinityShowState) => {
      if (!cuesSeededRef.current) {
        cuesSeededRef.current = true;
        for (const cid of show.cueHistory ?? []) playedCueIdsRef.current.add(cid);
      }
      setInfinityShow(show);
      setPhaseRemainingSec(show.phaseRemainingSec);
      // Two-way sync: host mute AND unmute both control projector cleanly!
      projectorAudio.setMuted(Boolean(show.mutedByHost));
      projectorAudio.setRoundMusicMuted(Boolean(show.roundMusicMutedByHost));
      setAudioUi((prev) =>
        prev.muted === Boolean(show.mutedByHost)
          ? prev
          : { ...prev, muted: Boolean(show.mutedByHost) }
      );
    });

    socket.on('infinity:rehearsal', (reh: RehearsalState | null) => {
      setRehearsal(reh);
    });

    socket.on('infinity:cue', (cue: ShowCue) => {
      handleCue(cue);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [fetchSnapshot, triggerFlashes, handleCue]);

  // Smoothly derive active phase countdown ONLY during timed overlay phases (cuts unnecessary re-renders!)
  const activeShow = rehearsal?.active ? rehearsal : infinityShow;
  useEffect(() => {
    if (!activeShow) return;
    const isTimedPhase =
      activeShow.phase === 'intro' ||
      activeShow.phase === 'reveal' ||
      activeShow.phase === 'intermission' ||
      activeShow.phase === 'snap';
    if (!isTimedPhase || activeShow.paused || !activeShow.phaseEndsAt) {
      setPhaseRemainingSec(activeShow.phaseRemainingSec);
      return;
    }
    const update = () => {
      const rem = Math.max(0, (Date.parse(activeShow.phaseEndsAt!) - Date.now()) / 1000);
      setPhaseRemainingSec(rem);
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [activeShow?.phase, activeShow?.phaseEndsAt, activeShow?.paused, activeShow?.phaseRemainingSec]);

  // Synchronize TWO embedded audio tracks to server-authoritative phases:
  //   1) Intro track (infinity-theme.mp3) during 01:30 -> 00:00 intro (fades out over final 2s)
  //   2) Looping Market Rounds track (market-loop.mp3) continuously from Round 1 open through ALL rounds
  //      (trading, intermissions, reveals 2-6, post-Round-6 hold) until Snap / Final Results!
  useEffect(() => {
    if (!infinityShow?.enabled || rehearsal?.active) return;
    const roundMuted = Boolean(infinityShow.roundMusicMutedByHost);
    projectorAudio.setRoundMusicMuted(roundMuted);

    const key = `${infinityShow.phase}-${infinityShow.currentRound}-${infinityShow.paused}-${infinityShow.phaseStartedAt}-${audioUi.trackName ? 'T' : 'N'}-${audioUi.enabled ? 'E' : 'D'}-${audioUi.muted ? 'M' : 'U'}-${roundMuted ? 'RM' : 'RU'}`;
    if (key === lastPhaseCueRef.current) return;
    lastPhaseCueRef.current = key;

    const liveRem = infinityShow.phaseEndsAt
      ? Math.max(0, (Date.parse(infinityShow.phaseEndsAt) - Date.now()) / 1000)
      : infinityShow.phaseRemainingSec;
    const elapsed = Math.max(0, infinityShow.phaseDurationSec - liveRem);

    if (infinityShow.phase === 'standby') {
      projectorAudio.stopMusic(true);
      projectorAudio.stopRoundLoop(true);
      return;
    }

    if (infinityShow.phase === 'intro') {
      projectorAudio.stopRoundLoop(true);
      if (infinityShow.paused) {
        projectorAudio.pauseMusic();
        return;
      }
      if (audioUiRef.current.trackName) {
        void projectorAudio.playCueSegment('intro', {
          offsetSec: elapsed,
          fadeInSec: 0.4,
          fadeOutSec: 2.0,
        });
      }
      return;
    }

    // Active market era: Rounds 1..6 (trading, intermission, reveals 2-6, post_round_6)
    // Keep market-loop.mp3 looping seamlessly until Snap or Results!
    if (
      infinityShow.phase === 'trading' ||
      infinityShow.phase === 'intermission' ||
      infinityShow.phase === 'post_round_6' ||
      (infinityShow.phase === 'reveal' && infinityShow.currentRound >= 1)
    ) {
      projectorAudio.stopMusic(true);
      if (!audioUiRef.current.muted && !roundMuted) {
        void projectorAudio.startRoundLoop();
      }
      return;
    }

    if (infinityShow.phase === 'snap') {
      projectorAudio.stopMusic(true);
      projectorAudio.stopRoundLoop(true);
      const snapKey = `${infinityShow.phaseStartedAt ?? infinityShow.currentRound}`;
      if (snapKey !== lastSnapKeyRef.current) {
        lastSnapKeyRef.current = snapKey;
        const snapDelayMs = Math.max(0, (5.2 - elapsed) * 1000);
        if (elapsed < 5.5) {
          window.setTimeout(() => {
            projectorAudio.playFingerSnap();
          }, snapDelayMs);
        }
      }
      return;
    }

    if (infinityShow.phase === 'results') {
      projectorAudio.stopRoundLoop(false);
    }
  }, [infinityShow, rehearsal?.active, audioUi.trackName, audioUi.enabled, audioUi.muted]);

  // Optional soft countdown tick during final 10 trading seconds
  useEffect(() => {
    const rem = state?.session.remainingSec;
    if (
      state?.session.status === 'open' &&
      audioUi.enableLast10Ticks &&
      !audioUi.muted &&
      rem !== undefined &&
      rem <= 10 &&
      rem > 0 &&
      rem !== lastTickSecRef.current
    ) {
      lastTickSecRef.current = rem;
      projectorAudio.playSoftTick();
    }
  }, [state?.session.remainingSec, state?.session.status, audioUi.enableLast10Ticks, audioUi.muted]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback visual presentation mode
      setIsFullscreen((v) => !v);
    }
  };

  const visibleNews = useMemo(
    () => (state?.news ?? []).filter((n) => !n.hiddenFromDisplay),
    [state?.news]
  );

  // When news list updates (new item published, restored, or hidden), reset loop to newest item
  const newsSignature = useMemo(
    () => visibleNews.map((n) => `${n.id}:${n.headline}`).join('|'),
    [visibleNews]
  );

  useEffect(() => {
    const topId = visibleNews[0]?.id ?? null;
    if (topId !== prevNewsTopIdRef.current) {
      prevNewsTopIdRef.current = topId;
      setActiveNewsIndex(0);
      setNewsCycleKey((k) => k + 1);
    } else if (activeNewsIndex >= visibleNews.length) {
      setActiveNewsIndex(0);
      setNewsCycleKey((k) => k + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newsSignature]);

  // Automatic rotation loop through all published news (no manual scrolling needed)
  useEffect(() => {
    if (newsLoopPaused || visibleNews.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveNewsIndex((prev) => (prev + 1) % visibleNews.length);
      setNewsCycleKey((k) => k + 1);
    }, NEWS_ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [newsLoopPaused, visibleNews.length, newsCycleKey, NEWS_ROTATE_MS]);

  const safeActiveIndex = visibleNews.length > 0 ? activeNewsIndex % visibleNews.length : 0;
  const activeNews = visibleNews[safeActiveIndex] ?? null;

  // Ordered preview cards for "Up Next in Loop" (never requires scrolling)
  const upNextNews = useMemo(() => {
    if (visibleNews.length <= 1) return [];
    const rotated: Array<{ item: PublicNewsItem; idx: number }> = [];
    for (let offset = 1; offset < visibleNews.length && rotated.length < 4; offset += 1) {
      const idx = (safeActiveIndex + offset) % visibleNews.length;
      rotated.push({ item: visibleNews[idx], idx });
    }
    return rotated;
  }, [visibleNews, safeActiveIndex]);

  const statusMeta = useMemo(() => {
    const s = state?.session.status ?? 'ready';
    const frozen = state?.session.pricesFrozen;
    if (s === 'open' && frozen) {
      return { label: 'PRICES FROZEN', cls: 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300', dot: 'bg-cyan-400' };
    }
    if (s === 'open') {
      return { label: 'MARKET OPEN', cls: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300', dot: 'bg-emerald-400 animate-pulse' };
    }
    if (s === 'paused') {
      return { label: 'PAUSED', cls: 'border-amber-500/50 bg-amber-500/15 text-amber-300', dot: 'bg-amber-400' };
    }
    if (s === 'closed') {
      return { label: 'CLOSED', cls: 'border-red-500/50 bg-red-500/15 text-red-300', dot: 'bg-red-400' };
    }
    return { label: 'PRE-MARKET', cls: 'border-slate-600/70 bg-slate-800/80 text-slate-300', dot: 'bg-slate-400' };
  }, [state?.session.status, state?.session.pricesFrozen]);

  const tickerText = useMemo(() => {
    if (!state) return [];
    const items: Array<{ key: string; label: string; color?: string }> = [];
    for (const s of state.stocks) {
      items.push({
        key: `stk-${s.symbol}`,
        label: `${s.symbol}  ${formatINR(s.currentPrice)}  (${formatSignedPct(s.percentChange)})`,
        color: s.change > 0 ? 'text-emerald-400' : s.change < 0 ? 'text-red-400' : 'text-slate-300',
      });
    }
    for (const n of visibleNews.slice(0, 20)) {
      items.push({
        key: `n-${n.id}`,
        label: `${n.isBreaking ? 'BREAKING: ' : ''}${n.headline}`,
        color: n.isBreaking ? 'text-amber-300' : 'text-slate-200',
      });
    }
    return items;
  }, [state, visibleNews]);

  if (!state) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-navy-950 p-6 text-center">
        <Activity className="h-9 w-9 text-amber-400 animate-pulse mb-3" />
        <h1 className="text-lg font-semibold text-white">Connecting to Vittaksh Virtual Stock Exchange...</h1>
        {loadError && <p className="mt-2 text-sm text-red-400">{loadError}</p>}
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-navy-950 text-slate-50">
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-800/90 bg-navy-900 px-4 py-2.5 lg:px-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-500/45 bg-amber-500/10 text-amber-400 font-extrabold text-lg tracking-tight">
            V
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-base font-extrabold tracking-tight text-white">
                {state.settings.brandTitle}
              </span>
              <span className="hidden sm:inline-block h-3.5 w-px bg-slate-700" />
              <span className="hidden sm:inline-block text-xs font-semibold uppercase tracking-widest text-amber-400/90">
                {state.settings.eventSubtitle}
              </span>
              <span className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Simulation
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400 truncate">
              <span className="font-medium text-slate-300">{state.settings.exchangeTitle}</span>
              <span>•</span>
              <span className="truncate">{state.session.name}</span>
            </div>
          </div>
        </div>

        {/* Center Status & Countdown */}
        <div className="flex items-center gap-3 lg:gap-5 shrink-0">
          <div className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold tracking-wider ${statusMeta.cls}`}>
            <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} />
            {statusMeta.label}
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-navy-950 px-3.5 py-1">
            <Clock className={`h-4 w-4 ${state.session.remainingSec <= 60 && state.session.status === 'open' ? 'text-red-400 animate-pulse' : 'text-amber-400'}`} />
            <span
              className={`font-mono text-2xl font-bold tracking-wider tabular-nums leading-none ${state.session.remainingSec <= 60 && state.session.status === 'open'
                  ? 'text-red-400'
                  : 'text-white'
                }`}
            >
              {formatTimer(state.session.remainingSec)}
            </span>
          </div>
        </div>

        {/* Right utility controls */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            className={`hidden md:flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${connection === 'live'
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                : connection === 'reconnecting'
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                  : 'border-red-500/35 bg-red-500/10 text-red-300'
              }`}
          >
            {connection === 'live' ? (
              <>
                <Wifi className="h-3.5 w-3.5" />
                LIVE
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5 animate-pulse" />
                {connection === 'reconnecting' ? 'RECONNECTING' : 'OFFLINE'}
              </>
            )}
          </div>

          <button
            type="button"
            onClick={async () => {
              await handleEnableSound();
              const next = !audioUi.muted;
              projectorAudio.setMuted(next);
              updateAudioState({ muted: next });
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-navy-850 text-slate-200 hover:border-amber-500/50 hover:text-amber-300 transition-colors"
            title={audioUi.muted ? 'Unmute venue sound' : 'Mute venue sound'}
          >
            {audioUi.muted ? (
              <VolumeX className="h-3.5 w-3.5 text-red-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-amber-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setAudioDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition-colors"
            title="Venue Sound & Audio Controls"
          >
            <FileAudio className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">
              {audioUi.trackName ? 'Audio' : 'Audio Setup'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowNewsDrawer(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-850 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white transition-colors"
            title="News history"
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">News Log</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-850 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/50 hover:text-amber-300 transition-colors"
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen presentation mode'}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden xl:inline">{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
          </button>

          {!isFullscreen && (
            <Link
              to="/host"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-navy-950/70 px-2.5 py-1.5 text-[11px] font-medium text-slate-400 hover:border-slate-600 hover:text-slate-200 transition-colors"
              title="Organizer login"
            >
              <Shield className="h-3 w-3" />
              <span className="hidden lg:inline">Host</span>
            </Link>
          )}
        </div>
      </header>

      {/* Network Lost Banner */}
      {connection !== 'live' && (
        <div className="flex shrink-0 items-center justify-center gap-2 border-b border-red-500/40 bg-red-950/80 px-4 py-1.5 text-xs font-semibold text-red-200">
          <WifiOff className="h-3.5 w-3.5 animate-pulse" />
          Connection interrupted — showing last known prices. Attempting automatic reconnection...
        </div>
      )}

      {/* Breaking news popup banner */}
      {breakingToast && (
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-amber-500/60 bg-amber-500/15 px-5 py-2">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-navy-950 shrink-0">
              <Radio className="h-3 w-3" />
              Breaking News
            </span>
            <p className="truncate text-sm font-semibold text-amber-100">
              {breakingToast.headline}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBreakingToast(null)}
            className="text-amber-200/80 hover:text-white shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Rehearsal Mode Banner */}
      {rehearsal?.active && (
        <div className="flex shrink-0 items-center justify-center gap-2 border-b border-purple-500/50 bg-purple-950/90 px-4 py-1 text-[11px] font-bold uppercase tracking-[0.22em] text-purple-200">
          Rehearsal Sandbox Active — Live Competition Data Untouched
        </div>
      )}

      {/* Main content area */}
      <main
        className={`flex flex-1 flex-col gap-2.5 overflow-y-auto p-3 lg:overflow-hidden lg:p-3.5 transition-all ${state.session.status === 'open' && state.session.remainingSec <= 30 && !infinityShow?.lowMotion
            ? 'ring-2 ring-inset ring-amber-500/35'
            : ''
          }`}
      >
        {/* Six-Stone Progress Strip during Infinity Trading */}
        {(rehearsal?.active || (infinityShow?.enabled && infinityShow.phase === 'trading')) && (
          <SixStoneProgressStrip
            acquiredStones={(rehearsal?.active ? rehearsal.acquiredStones : infinityShow?.acquiredStones) ?? []}
            currentRound={(rehearsal?.active ? rehearsal.currentRound : infinityShow?.currentRound) ?? 1}
            lowMotion={infinityShow?.lowMotion}
          />
        )}

        {/* Five Horizontal Stock Cards */}
        <section className="grid shrink-0 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5 lg:gap-3">
          {state.stocks.map((stock) => {
            const isUp = stock.change > 0;
            const isDown = stock.change < 0;
            const flash = flashes[stock.symbol];
            return (
              <div
                key={stock.symbol}
                className={`relative overflow-hidden rounded-xl border border-slate-800/90 bg-navy-900 p-3 transition-colors ${flash === 'up' ? 'animate-flash-up' : flash === 'down' ? 'animate-flash-down' : ''
                  }`}
              >
                {/* Top stock-color hairline */}
                <div
                  className="absolute inset-x-0 top-0 h-[2.5px]"
                  style={{ backgroundColor: stock.color }}
                />

                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StockLogo symbol={stock.symbol} size={34} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold tracking-wide text-white">
                          {stock.symbol}
                        </span>
                        {stock.frozen && (
                          <span title="Frozen">
                            <Snowflake className="h-3 w-3 text-cyan-400 shrink-0" />
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-slate-400">{stock.name}</p>
                    </div>
                  </div>

                  <div
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${isUp
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : isDown
                          ? 'bg-red-500/15 text-red-400'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                  >
                    {isUp ? (
                      <ArrowUpRight className="h-4 w-4" />
                    ) : isDown ? (
                      <ArrowDownRight className="h-4 w-4" />
                    ) : (
                      <Minus className="h-3.5 w-3.5" />
                    )}
                  </div>
                </div>

                {/* Current Price */}
                <div className="mt-2.5 flex items-baseline justify-between gap-2">
                  <span className="font-mono text-2xl xl:text-[26px] font-bold tracking-tight text-white tabular-nums leading-none">
                    {formatINR(stock.currentPrice)}
                  </span>
                </div>

                {/* Delta vs Opening */}
                <div className="mt-1.5 flex items-center gap-2 text-xs font-mono font-semibold tabular-nums">
                  <span className={isUp ? 'text-emerald-400' : isDown ? 'text-red-400' : 'text-slate-400'}>
                    {formatSignedINR(stock.change)}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] ${isUp
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : isDown
                          ? 'bg-red-500/15 text-red-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                  >
                    {formatSignedPct(stock.percentChange)}
                  </span>
                </div>

                {/* Open / High / Low */}
                <div className="mt-2.5 grid grid-cols-3 gap-1 border-t border-slate-800/80 pt-2 text-[10px] tabular-nums">
                  <div>
                    <span className="block text-slate-500 uppercase">Open</span>
                    <span className="font-mono text-slate-300">{formatINR(stock.openingPrice, false)}</span>
                  </div>
                  <div>
                    <span className="block text-slate-500 uppercase">High</span>
                    <span className="font-mono text-emerald-400/90">{formatINR(stock.sessionHigh, false)}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-slate-500 uppercase">Low</span>
                    <span className="font-mono text-red-400/90">{formatINR(stock.sessionLow, false)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {/* Main Workspace: Balanced Combined Line Graph + Expanded Prominent News Panel */}
        <section className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="min-h-[280px] lg:col-span-6 lg:min-h-0">
            <CombinedPriceChart stocks={state.stocks} history={state.history} compact />
          </div>

          {/* Right Market News Panel (Auto-Rotating Live Loop — Zero Manual Scrolling) */}
          <aside className="flex min-h-[300px] flex-col overflow-hidden rounded-xl border border-slate-800/90 bg-navy-900/95 p-4 lg:col-span-6 lg:min-h-0">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Newspaper className="h-5 w-5 text-amber-400 shrink-0" />
                <h2 className="truncate text-base xl:text-lg font-bold tracking-tight text-white">
                  Market News & Announcements
                </h2>
                {visibleNews.length > 1 && (
                  <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300 shrink-0">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${newsLoopPaused ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse'
                        }`}
                    />
                    {newsLoopPaused ? 'Paused' : 'Auto Loop'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {visibleNews.length > 1 && (
                  <>
                    <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums">
                      {safeActiveIndex + 1} / {visibleNews.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewsLoopPaused((p) => !p)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-navy-950 text-slate-300 hover:border-amber-500/50 hover:text-amber-300 transition-colors"
                      title={newsLoopPaused ? 'Resume auto-loop' : 'Pause auto-loop'}
                    >
                      {newsLoopPaused ? (
                        <Play className="h-3.5 w-3.5" />
                      ) : (
                        <Pause className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </>
                )}
                <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-200">
                  {visibleNews.length} Live
                </span>
              </div>
            </div>

            {activeNews ? (
              <div className="mt-3.5 flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
                {/* Active Auto-Rotating Spotlight Card */}
                <div
                  key={`${activeNews.id}-${newsCycleKey}`}
                  className={`news-slide-in relative flex shrink-0 flex-col overflow-hidden rounded-xl border p-4 xl:p-5 ${activeNews.isBreaking
                      ? 'border-amber-500/60 bg-amber-500/10'
                      : 'border-slate-700/80 bg-navy-850'
                    }`}
                >
                  {/* Animated progress bar showing when loop advances */}
                  {visibleNews.length > 1 && (
                    <div className="absolute inset-x-0 top-0 h-[3px] bg-slate-800/80 overflow-hidden">
                      <div
                        key={`bar-${newsCycleKey}-${newsLoopPaused}`}
                        className={`h-full w-full news-progress-bar ${activeNews.isBreaking ? 'bg-amber-400' : 'bg-cyan-400'
                          }`}
                        style={{
                          animationDuration: `${NEWS_ROTATE_MS}ms`,
                          animationPlayState: newsLoopPaused ? 'paused' : 'running',
                        }}
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${activeNews.isBreaking
                            ? 'bg-amber-500 text-navy-950'
                            : 'bg-slate-700 text-slate-100'
                          }`}
                      >
                        {activeNews.isBreaking ? 'Breaking News' : activeNews.category}
                      </span>
                      {safeActiveIndex === 0 && (
                        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                          Latest
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-xs text-slate-300 tabular-nums">
                      {formatClockTime(activeNews.publishedAt)}
                    </span>
                  </div>

                  <h3 className="text-lg xl:text-2xl font-bold leading-snug text-white">
                    {activeNews.headline}
                  </h3>
                  <p className="mt-2.5 text-sm xl:text-base leading-relaxed text-slate-200 line-clamp-5">
                    {activeNews.description}
                  </p>

                  {activeNews.stockSymbols.length > 0 && (
                    <div className="mt-3.5 flex flex-wrap gap-1.5">
                      {activeNews.stockSymbols.map((sym) => (
                        <span
                          key={sym}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-navy-950/90 px-2.5 py-1 text-xs font-semibold text-slate-100"
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: STOCK_COLORS[sym] }}
                          />
                          {sym}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Loop Progress Dots */}
                {visibleNews.length > 1 && (
                  <div className="flex shrink-0 items-center justify-center gap-1.5">
                    {visibleNews.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveNewsIndex(idx);
                          setNewsCycleKey((k) => k + 1);
                        }}
                        className={`h-1.5 rounded-full transition-all ${idx === safeActiveIndex
                            ? 'w-7 bg-amber-400'
                            : 'w-2 bg-slate-700 hover:bg-slate-500'
                          }`}
                        title={`Show announcement ${idx + 1}`}
                        aria-label={`Show announcement ${idx + 1}`}
                      />
                    ))}
                  </div>
                )}

                {/* Up Next in Loop (Fixed non-scrolling preview grid) */}
                {upNextNews.length > 0 && (
                  <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
                    <p className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Up Next in Loop
                    </p>
                    <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-hidden sm:grid-cols-2">
                      {upNextNews.map(({ item, idx }) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setActiveNewsIndex(idx);
                            setNewsCycleKey((k) => k + 1);
                          }}
                          className="flex flex-col justify-between overflow-hidden rounded-lg border border-slate-800 bg-navy-950/80 p-2.5 text-left hover:border-slate-600 transition-colors"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                              <span
                                className={`font-bold uppercase tracking-wide ${item.isBreaking ? 'text-amber-300' : 'text-slate-300'
                                  }`}
                              >
                                {item.isBreaking ? 'Breaking' : item.category}
                              </span>
                              <span className="font-mono tabular-nums">
                                #{idx + 1} • {formatClockTime(item.publishedAt)}
                              </span>
                            </div>
                            <p className="mt-1 text-xs xl:text-sm font-semibold leading-snug text-slate-100 line-clamp-2">
                              {item.headline}
                            </p>
                          </div>
                          {item.stockSymbols.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {item.stockSymbols.map((sym) => (
                                <span
                                  key={sym}
                                  className="inline-flex items-center gap-1 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300"
                                >
                                  <span
                                    className="h-1.5 w-1.5 rounded-full"
                                    style={{ backgroundColor: STOCK_COLORS[sym] }}
                                  />
                                  {sym}
                                </span>
                              ))}
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center text-center p-6">
                <Newspaper className="h-10 w-10 text-slate-700 mb-3" />
                <p className="text-base font-semibold text-slate-300">No news published yet</p>
                <p className="mt-1.5 text-sm text-slate-500 max-w-sm">
                  Live announcements and market updates from the organizers will appear and rotate automatically here.
                </p>
              </div>
            )}

            {/* Clear Simulation Disclaimer */}
            <div className="mt-3 shrink-0 border-t border-slate-800 pt-2 text-[11px] leading-snug text-slate-500">
              {state.settings.simulationNotice}
            </div>
          </aside>
        </section>
      </main>

      {/* Scrolling Market News Ticker */}
      <footer className="flex h-9 shrink-0 items-center border-t border-slate-800 bg-navy-900 ticker-wrap overflow-hidden">
        <div className="flex h-full shrink-0 items-center gap-2 border-r border-slate-800 bg-amber-500/15 px-3 text-[11px] font-bold uppercase tracking-wider text-amber-300">
          <Radio className="h-3.5 w-3.5" />
          Live Wire
        </div>
        <div className="relative flex-1 overflow-hidden">
          <div className="ticker-track flex w-max animate-ticker items-center gap-8 whitespace-nowrap px-4">
            {[...tickerText, ...tickerText].map((item, idx) => (
              <span key={`${item.key}-${idx}`} className={`text-xs font-medium font-mono tabular-nums ${item.color ?? 'text-slate-200'}`}>
                {item.label}
                <span className="ml-8 text-slate-700">•</span>
              </span>
            ))}
          </div>
        </div>
      </footer>

      {/* Closed Session Final Summary Overlay */}
      {state.session.status === 'closed' && state.session.finalSummary && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl rounded-2xl border border-amber-500/40 bg-navy-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400">
                  <Trophy className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
                    Session Closed — Final Summary
                  </p>
                  <h2 className="text-xl font-bold text-white">{state.session.name}</h2>
                </div>
              </div>
              <span className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-1 font-mono text-xs text-slate-300">
                {formatElapsed(state.session.elapsedSec)} elapsed
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {state.session.finalSummary.topGainer && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Highest Performing Stock
                  </span>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="text-lg font-bold text-white">
                      {state.session.finalSummary.topGainer.symbol}
                    </span>
                    <span className="font-mono text-lg font-bold text-emerald-400">
                      {formatSignedPct(state.session.finalSummary.topGainer.percentChange)}
                    </span>
                  </div>
                </div>
              )}
              {state.session.finalSummary.topLoser && (
                <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-red-300">
                    Lowest Performing Stock
                  </span>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="text-lg font-bold text-white">
                      {state.session.finalSummary.topLoser.symbol}
                    </span>
                    <span className="font-mono text-lg font-bold text-red-400">
                      {formatSignedPct(state.session.finalSummary.topLoser.percentChange)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-sm">
                <thead className="bg-navy-950 text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2.5 text-left">Stock</th>
                    <th className="px-3.5 py-2.5 text-right">Opening</th>
                    <th className="px-3.5 py-2.5 text-right">Closing</th>
                    <th className="px-3.5 py-2.5 text-right">High</th>
                    <th className="px-3.5 py-2.5 text-right">Low</th>
                    <th className="px-3.5 py-2.5 text-right">Return</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                  {state.session.finalSummary.stocks.map((row) => (
                    <tr key={row.symbol} className="hover:bg-slate-800/40">
                      <td className="px-3.5 py-2.5 font-sans font-semibold text-white">
                        {row.symbol}{' '}
                        <span className="text-xs font-normal text-slate-400">{row.name}</span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-slate-300">
                        {formatINR(row.openingPrice)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-white">
                        {formatINR(row.closingPrice)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-emerald-400">
                        {formatINR(row.sessionHigh)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-red-400">
                        {formatINR(row.sessionLow)}
                      </td>
                      <td
                        className={`px-3.5 py-2.5 text-right font-bold ${row.percentChange >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                      >
                        {formatSignedPct(row.percentChange)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="mt-4 text-center text-[11px] text-slate-500">
              {state.settings.simulationNotice} — Participants calculate trades offline.
            </p>
          </div>
        </div>
      )}

      {/* News History Drawer */}
      {showNewsDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
          <div className="flex h-full w-full max-w-md flex-col border-l border-slate-800 bg-navy-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 p-4">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-amber-400" />
                <h2 className="text-base font-semibold text-white">Published News History</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowNewsDrawer(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {visibleNews.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">
                  No announcements have been published yet.
                </p>
              ) : (
                visibleNews.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-800 bg-navy-950/80 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`rounded px-1.5 py-0.5 font-bold uppercase ${item.isBreaking
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-slate-800 text-slate-300'
                          }`}
                      >
                        {item.isBreaking ? 'Breaking' : item.category}
                      </span>
                      <span className="font-mono text-slate-400">
                        {formatClockTime(item.publishedAt)}
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-white">{item.headline}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      {item.description}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Infinity Exchange Full-Screen Phase Overlays */}
      {activeShow && (rehearsal?.active || infinityShow?.enabled) && (
        <>
          {(activeShow.phase === 'standby' || activeShow.phase === 'intro') && (
            <InfinityStandbyIntro
              phase={activeShow.phase}
              remainingSec={phaseRemainingSec}
              totalDurationSec={activeShow.phaseDurationSec}
              paused={activeShow.paused}
              lowMotion={infinityShow?.lowMotion}
              trackReady={Boolean(audioUi.trackName)}
              trackName={audioUi.trackName}
              shortTrackWarning={audioUi.shortTrackWarning}
              audioEnabled={audioUi.enabled}
              onEnableAudio={() => void handleEnableSound()}
              onOpenAudioSetup={() => setAudioDrawerOpen(true)}
            />
          )}

          {activeShow.phase === 'reveal' && activeShow.activeStoneId && (
            <StoneRevealOverlay
              stoneId={activeShow.activeStoneId}
              round={activeShow.currentRound === 0 ? 1 : Math.min(6, activeShow.currentRound + 1)}
              remainingSec={phaseRemainingSec}
              durationSec={activeShow.phaseDurationSec}
              lowMotion={infinityShow?.lowMotion}
            />
          )}

          {activeShow.phase === 'intermission' &&
            activeShow.roundSnapshots.length > 0 && (
              <IntermissionScreen
                snapshot={activeShow.roundSnapshots[activeShow.roundSnapshots.length - 1]}
                acquiredStones={activeShow.acquiredStones}
                nextStoneId={activeShow.nextStoneId}
                remainingSec={phaseRemainingSec}
                isCountdownActive={Boolean(activeShow.phaseEndsAt)}
                paused={activeShow.paused}
              />
            )}

          {activeShow.phase === 'post_round_6' && <PostRound6HoldScreen />}

          {activeShow.phase === 'snap' && (
            <SnapFinaleSequence
              remainingSec={phaseRemainingSec}
              durationSec={activeShow.phaseDurationSec}
              lowMotion={infinityShow?.lowMotion}
              onSkip={() => {
                setPhaseRemainingSec(0);
              }}
            />
          )}

          {activeShow.phase === 'results' && activeShow.finalEventResults && (
            <FinalEventResultsScreen
              results={activeShow.finalEventResults}
              brandTitle={state.settings.brandTitle}
            />
          )}
        </>
      )}

      {/* Subtle Stone Color Edge Accent on Active Trading */}
      {infinityShow?.enabled && infinityShow.phase === 'trading' && infinityShow.activeStoneId && (
        <div
          className="pointer-events-none fixed inset-x-0 top-0 z-30 h-[2px]"
          style={{
            backgroundColor: STONE_BY_ID[infinityShow.activeStoneId]?.accentHex,
          }}
        />
      )}

      {/* Venue Audio Setup Drawer (Embedded MP3 + Optional Override) */}
      <ProjectorAudioDrawer
        open={audioDrawerOpen}
        onClose={() => setAudioDrawerOpen(false)}
        audioState={audioUi}
        onUpdateAudioState={updateAudioState}
        onEnableSound={handleEnableSound}
        onTrackSelected={handleTrackSelected}
        onRestoreEmbedded={handleRestoreEmbeddedTrack}
        onClearTrack={handleClearTrack}
      />
    </div>
  );
};
