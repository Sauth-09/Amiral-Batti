import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  RotateCcw,
  Lightbulb,
  ArrowUpDown,
  Flag,
  SlidersHorizontal,
  Copy,
  Check,
  Handshake,
  Users,
  MessageCircle,
  Share2,
  Home,
  Gamepad2,
  User as UserIcon,
  ArrowLeft,
  Compass,
  Shuffle,
  Trash2,
  Shield,
  Crosshair,
  Eye,
  Anchor,
} from 'lucide-react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { BattleshipGrid } from './components/BattleshipGrid';
import { ShipGraphic } from './components/ShipGraphic';
import { GameConfig, NewGameModal } from './components/NewGameModal';
import { InfoModal, InfoTopic } from './components/InfoModal';
import { SettingsModal } from './components/SettingsModal';
import { DetailedInfoPanel } from './components/DetailedInfoPanel';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { FullscreenButton } from './components/FullscreenButton';
import { FriendsModal } from './components/FriendsModal';
import { FriendsPanel } from './components/FriendsPanel';
import { AuthModal } from './components/AuthPanel';
import { HomeView } from './components/HomeView';
import { HowToPlayView } from './components/HowToPlayView';
import { MyGamesView } from './components/MyGamesView';
import { ProfileView } from './components/ProfileView';
import { OnlineChatPanel } from './components/OnlineChatPanel';
import { InviteToast } from './components/InviteToast';
import { useAuth } from './contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  cancelWaitingRoom,
  claimTimeoutOnline,
  fetchPlayerShipBoard,
  fireOnlineShot,
  joinOnlineRoom,
  offerDrawOnline,
  requestOrAcceptRematch,
  resignOnline,
  respondDrawOnline,
  submitOnlineFleetSetup,
} from './services/onlineService';
import {
  FriendEntry,
  GameMessageDoc,
  isProfileOnline,
  OnlineGameDoc,
  PublicProfile,
} from './types/online';
import {
  LocalGamePhase,
  LocalGameResult,
  LocalGameSlot,
  PlayerStatsSummary,
  TimeControlOption,
} from './types/localGames';
import {
  canPlaceShip,
  FLEET_SPECS,
  generateRandomFleet,
  getHitCount,
  getSunkShipIds,
  getSunkShips,
  isFleetDestroyed,
  parseShots,
  PlacedShip,
  PlayerSeat,
  resolveShotOnFleet,
  SHIP_SPEC_MAP,
  ShipDirection,
  ShipId,
  ShotRecord,
  TOTAL_SHIP_CELLS,
  validateFleet,
} from './engine/battleship';
import {
  chooseBotShot,
  computeBotWinChance,
  getTacticalHint,
} from './engine/battleshipBot';
import { AppSettings, loadSettings, saveSettings } from './types/settings';
import {
  buildUnifiedActiveGames,
  computeOnlineStats,
  createLocalGameId,
  deleteLocalGame,
  loadGuestDisplayName,
  loadLocalGames,
  loadLocalStats,
  mergeStats,
  recordLocalBotResult,
  saveGuestDisplayName,
  UnifiedGameCardItem,
  upsertLocalGame,
} from './utils/localGamesStorage';
import { formatShortDateTime } from './utils/dateTime';
import { soundEngine } from './utils/sound';

type AppScreen = 'home' | 'games' | 'friends' | 'profile' | 'tutorial' | 'play';
type GameStatus = 'PLAYING' | 'GAME_OVER';
type PanelTab = 'moves' | 'chat' | 'details';
type BoardFocus = 'attack' | 'defense';
type GameResult = LocalGameResult;

function parseTimeControl(tc: TimeControlOption): { initialMs: number; incrementMs: number } | null {
  if (tc === 'untimed') return null;
  const [baseSec, incSec] = tc.split('+').map(Number);
  return { initialMs: baseSec * 1000, incrementMs: incSec * 1000 };
}

function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getRoomCodeFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('oda')?.trim();
    return code && /^[a-zA-Z0-9_-]+$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

function setRoomCodeInUrl(code: string | null) {
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('oda', code);
    } else {
      url.searchParams.delete('oda');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore history errors
  }
}

function hasAutostartInUrl(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  } catch {
    return false;
  }
}

function formatOutcomeLabel(shot: ShotRecord | null): string {
  if (!shot) return 'Henüz atış yok';
  if (shot.result === 'sunk' && shot.sunkShipId) {
    return `${SHIP_SPEC_MAP[shot.sunkShipId].name} Battı!`;
  }
  if (shot.result === 'sunk') return 'Gemi Battı!';
  if (shot.result === 'hit') return 'İsabet!';
  return 'Karavana (Su)';
}

export function App() {
  const {
    user,
    profile,
    authReady,
    friends,
    incomingRequests,
    incomingInvites,
    myOnlineGames,
    isFriendOnline,
  } = useAuth();

  const [screen, setScreen] = useState<AppScreen>(() => (hasAutostartInUrl() ? 'play' : 'home'));
  const [localGames, setLocalGames] = useState<LocalGameSlot[]>(() => loadLocalGames());
  const [localStats, setLocalStats] = useState<PlayerStatsSummary>(() => loadLocalStats());
  const [guestName, setGuestName] = useState<string>(() => loadGuestDisplayName());
  const [activeLocalGameId, setActiveLocalGameId] = useState<string | null>(null);
  const activeLocalCreatedAtRef = useRef<number>(Date.now());
  const [localStartedAtMs, setLocalStartedAtMs] = useState<number>(() => Date.now());
  const [localEndedAtMs, setLocalEndedAtMs] = useState<number | null>(null);
  const p1TimeMsRef = useRef<number>(0);
  const p2TimeMsRef = useRef<number>(0);

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [config, setConfig] = useState<GameConfig>(() => ({
    mode: 'bot',
    botDifficulty: loadSettings().botDifficulty,
    seatPreference: '1',
    timeControl: 'untimed',
    boardTheme: loadSettings().boardTheme,
  }));

  // Battleship local/bot match state
  const [humanSeat, setHumanSeat] = useState<PlayerSeat>('1');
  const [phase, setPhase] = useState<LocalGamePhase>('SETUP_P1');
  const [turn, setTurn] = useState<PlayerSeat>('1');
  const [p1Fleet, setP1Fleet] = useState<PlacedShip[]>([]);
  const [p2Fleet, setP2Fleet] = useState<PlacedShip[]>([]);
  const [shots, setShots] = useState<ShotRecord[]>([]);
  const [status, setStatus] = useState<GameStatus>('PLAYING');
  const [result, setResult] = useState<GameResult | null>(null);

  // Local 2-player privacy curtain state
  const [passCurtainReason, setPassCurtainReason] = useState<'setup_p2' | 'turn' | null>(null);
  const [lastCurtainShot, setLastCurtainShot] = useState<ShotRecord | null>(null);

  // Setup dock state (shared across bot/local/online setup phase)
  const [draftFleet, setDraftFleet] = useState<PlacedShip[]>([]);
  const [selectedShipId, setSelectedShipId] = useState<ShipId | null>(FLEET_SPECS[0].id);
  const [placementDir, setPlacementDir] = useState<ShipDirection>('h');
  const [setupSubmitting, setSetupSubmitting] = useState<boolean>(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  // Active play view state
  const [boardFocus, setBoardFocus] = useState<BoardFocus>('attack');
  const [hintCoord, setHintCoord] = useState<string | null>(null);
  const [botThinking, setBotThinking] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<PanelTab>('moves');
  const [newGameOpen, setNewGameOpen] = useState<boolean>(false);
  const [inviteFriendTarget, setInviteFriendTarget] = useState<FriendEntry | null>(null);
  const [friendsOpen, setFriendsOpen] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [infoTopic, setInfoTopic] = useState<InfoTopic>(null);

  const [p1TimeMs, setP1TimeMs] = useState<number>(0);
  const [p2TimeMs, setP2TimeMs] = useState<number>(0);

  // Online multiplayer state
  const [pendingRoomCode, setPendingRoomCode] = useState<string | null>(() => getRoomCodeFromUrl());
  const [onlineJoinError, setOnlineJoinError] = useState<string | null>(null);
  const [onlineGameId, setOnlineGameId] = useState<string | null>(null);
  const [onlineGame, setOnlineGame] = useState<OnlineGameDoc | null>(null);
  const [onlineMyFleet, setOnlineMyFleet] = useState<PlacedShip[]>([]);
  const [onlineOpponentFleet, setOnlineOpponentFleet] = useState<PlacedShip[]>([]);
  const [opponentProfile, setOpponentProfile] = useState<PublicProfile | null>(null);
  const [chatMessages, setChatMessages] = useState<GameMessageDoc[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [copiedRoomLink, setCopiedRoomLink] = useState<boolean>(false);
  const [copiedAppLink, setCopiedAppLink] = useState<boolean>(false);
  const [shareOpen, setShareOpen] = useState<boolean>(false);
  const [rematchBusy, setRematchBusy] = useState<boolean>(false);

  const prevOnlineShotsLenRef = useRef<number>(0);
  const prevOnlineStatusRef = useRef<string | null>(null);
  const prevChatLenRef = useRef<number>(0);
  const timeoutClaimedForRef = useRef<string | null>(null);
  const activeTabRef = useRef<PanelTab>(activeTab);
  const fetchedBoardsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    soundEngine.enabled = settings.soundMove || settings.soundAlerts;
  }, [settings.soundAlerts, settings.soundMove]);

  const handleSettingsChange = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
    setConfig((prev) => ({
      ...prev,
      botDifficulty: next.botDifficulty,
      boardTheme: next.boardTheme,
    }));
  }, []);

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('_r')) {
        url.searchParams.delete('_r');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // ignore history errors
    }
  }, []);

  const enterOnlineGame = useCallback((gameId: string, tc: TimeControlOption) => {
    setActiveLocalGameId(null);
    setOnlineGameId(gameId);
    setOnlineGame(null);
    setOnlineMyFleet([]);
    setOnlineOpponentFleet([]);
    fetchedBoardsRef.current.clear();
    setDraftFleet([]);
    setSelectedShipId(FLEET_SPECS[0].id);
    setPlacementDir('h');
    setSetupError(null);
    setPassCurtainReason(null);
    setLastCurtainShot(null);
    setOpponentProfile(null);
    setChatMessages([]);
    setUnreadChatCount(0);
    setHintCoord(null);
    setBotThinking(false);
    setBoardFocus('attack');
    setOnlineJoinError(null);
    setPendingRoomCode(null);
    prevOnlineShotsLenRef.current = 0;
    prevOnlineStatusRef.current = null;
    prevChatLenRef.current = 0;
    timeoutClaimedForRef.current = null;
    setRoomCodeInUrl(gameId);
    setConfig((prev) => ({
      ...prev,
      mode: 'online',
      timeControl: tc,
    }));
    setScreen('play');
  }, []);

  // Auto-join room from URL ?oda=... once authenticated
  useEffect(() => {
    if (!authReady || !pendingRoomCode || !user || !profile) return;

    let cancelled = false;
    joinOnlineRoom(pendingRoomCode, profile)
      .then((joined) => {
        if (cancelled) return;
        enterOnlineGame(joined.id, joined.timeControl);
      })
      .catch((err) => {
        if (cancelled) return;
        setOnlineJoinError(err instanceof Error ? err.message : 'Odaya katılınamadı.');
        setPendingRoomCode(null);
        setRoomCodeInUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, enterOnlineGame, pendingRoomCode, profile, user]);

  // Subscribe to active online game document
  useEffect(() => {
    if (config.mode !== 'online' || !onlineGameId || !user || !profile) return;

    const path = `battleshipGames/${onlineGameId}`;
    const unsubscribe = onSnapshot(
      doc(db, 'battleshipGames', onlineGameId),
      (snap) => {
        if (!snap.exists()) {
          setOnlineJoinError('Oyun odası bulunamadı.');
          return;
        }
        const data = { id: snap.id, ...(snap.data() as Omit<OnlineGameDoc, 'id'>) };
        setOnlineGame(data);

        const mySeat: PlayerSeat = data.p1Uid === profile.uid ? '1' : '2';
        setHumanSeat(mySeat);
        setConfig((prev) =>
          prev.timeControl === data.timeControl ? prev : { ...prev, timeControl: data.timeControl },
        );

        const myReady = mySeat === '1' ? data.p1Ready : data.p2Ready;
        const myBoardKey = `${onlineGameId}:${profile.uid}`;
        if ((myReady || data.status === 'playing' || data.status === 'finished') && !fetchedBoardsRef.current.has(myBoardKey)) {
          fetchedBoardsRef.current.add(myBoardKey);
          fetchPlayerShipBoard(onlineGameId, profile.uid)
            .then((fleet) => {
              if (fleet) setOnlineMyFleet(fleet);
            })
            .catch(() => {});
        }

        const oppUid = mySeat === '1' ? data.p2Uid : data.p1Uid;
        const oppBoardKey = oppUid ? `${onlineGameId}:opp:${oppUid}` : '';
        if (data.status === 'finished' && oppUid && !fetchedBoardsRef.current.has(oppBoardKey)) {
          fetchedBoardsRef.current.add(oppBoardKey);
          fetchPlayerShipBoard(onlineGameId, oppUid)
            .then((fleet) => {
              if (fleet) setOnlineOpponentFleet(fleet);
            })
            .catch(() => {});
        }

        // Sound effects on resolved shots or game finish
        const prevLen = prevOnlineShotsLenRef.current;
        if (data.shots.length > prevLen && prevOnlineStatusRef.current !== null) {
          const parsed = parseShots(data.shots);
          const newest = parsed[parsed.length - 1];
          if (data.status === 'finished') {
            if (settings.soundAlerts) soundEngine.play('gameover');
          } else if (newest) {
            if (newest.result === 'sunk') {
              if (settings.soundAlerts) soundEngine.play('sunk');
            } else if (newest.result === 'hit') {
              if (settings.soundMove) soundEngine.play('hit');
            } else if (settings.soundMove) {
              soundEngine.play('miss');
            }
          }
        } else if (
          prevOnlineStatusRef.current === 'playing' &&
          data.status === 'finished' &&
          settings.soundAlerts
        ) {
          soundEngine.play('gameover');
        }

        prevOnlineShotsLenRef.current = data.shots.length;
        prevOnlineStatusRef.current = data.status;

        // Auto-follow rematch room
        if (
          data.status === 'finished' &&
          data.rematchGameId &&
          data.rematchGameId !== onlineGameId
        ) {
          joinOnlineRoom(data.rematchGameId, profile)
            .then((nextGame) => {
              enterOnlineGame(nextGame.id, nextGame.timeControl);
            })
            .catch(() => {});
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, path),
    );

    return unsubscribe;
  }, [
    config.mode,
    enterOnlineGame,
    onlineGameId,
    profile,
    settings.soundAlerts,
    settings.soundMove,
    user,
  ]);

  const opponentUid = useMemo(() => {
    if (!onlineGame || !profile) return null;
    if (onlineGame.p1Uid === profile.uid) return onlineGame.p2Uid || null;
    if (onlineGame.p2Uid === profile.uid) return onlineGame.p1Uid || null;
    return null;
  }, [onlineGame, profile]);

  useEffect(() => {
    if (config.mode !== 'online' || !opponentUid || !user) {
      setOpponentProfile(null);
      return;
    }

    const path = `publicProfiles/${opponentUid}`;
    return onSnapshot(
      doc(db, 'publicProfiles', opponentUid),
      (snap) => {
        if (snap.exists()) {
          setOpponentProfile(snap.data() as PublicProfile);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, path),
    );
  }, [config.mode, opponentUid, user]);

  // Subscribe to in-match quick chat messages
  useEffect(() => {
    if (
      config.mode !== 'online' ||
      !onlineGame ||
      !profile ||
      !onlineGame.p1Uid ||
      !onlineGame.p2Uid
    ) {
      return;
    }

    const seatField = onlineGame.p1Uid === profile.uid ? 'p1Uid' : 'p2Uid';
    const path = `battleshipGames/${onlineGame.id}/messages`;
    const q = query(
      collection(db, 'battleshipGames', onlineGame.id, 'messages'),
      where(seatField, '==', profile.uid),
    );

    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<GameMessageDoc, 'id'>),
        }));
        list.sort(
          (a, b) =>
            (a.createdAt?.toMillis() ?? Number.MAX_SAFE_INTEGER) -
            (b.createdAt?.toMillis() ?? Number.MAX_SAFE_INTEGER),
        );
        setChatMessages(list);

        if (list.length > prevChatLenRef.current) {
          const newCount = list.length - prevChatLenRef.current;
          const newest = list[list.length - 1];
          if (activeTabRef.current !== 'chat' && newest && newest.senderUid !== profile.uid) {
            setUnreadChatCount((prev) => prev + newCount);
          }
        }
        prevChatLenRef.current = list.length;
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path),
    );
  }, [config.mode, onlineGame, profile]);

  useEffect(() => {
    activeTabRef.current = activeTab;
    if (activeTab === 'chat') {
      setUnreadChatCount(0);
    }
  }, [activeTab]);

  const onlineShots = useMemo(
    () => (onlineGame ? parseShots(onlineGame.shots || []) : []),
    [onlineGame],
  );

  const effectiveShots = config.mode === 'online' ? onlineShots : shots;
  const effectiveTurn: PlayerSeat =
    config.mode === 'online' ? (onlineGame?.turn ?? '1') : turn;
  const effectiveStatus: GameStatus =
    config.mode === 'online'
      ? onlineGame?.status === 'finished'
        ? 'GAME_OVER'
        : 'PLAYING'
      : status;

  const effectiveResult: GameResult | null = useMemo(() => {
    if (config.mode !== 'online') return result;
    if (!onlineGame || onlineGame.status !== 'finished') return null;
    if (onlineGame.winner === 'draw') {
      return { winner: 'draw', title: 'Berabere', reason: onlineGame.endReason || 'Beraberlik' };
    }
    if (onlineGame.winner === '1') {
      return {
        winner: '1',
        title: `${onlineGame.p1Name || '1. Kaptan'} Kazandı`,
        reason: onlineGame.endReason || 'Oyun Bitti',
      };
    }
    if (onlineGame.winner === '2') {
      return {
        winner: '2',
        title: `${onlineGame.p2Name || '2. Kaptan'} Kazandı`,
        reason: onlineGame.endReason || 'Oyun Bitti',
      };
    }
    return {
      winner: 'draw',
      title: 'Oda İptal Edildi',
      reason: onlineGame.endReason || 'Oda kapatıldı',
    };
  }, [config.mode, onlineGame, result]);

  // Which seat's perspective are we currently viewing?
  const viewerSeat: PlayerSeat = useMemo(() => {
    if (config.mode === 'local') {
      if (phase === 'SETUP_P1') return '1';
      if (phase === 'SETUP_P2') return '2';
      return turn;
    }
    return humanSeat;
  }, [config.mode, humanSeat, phase, turn]);

  const opponentSeat: PlayerSeat = viewerSeat === '1' ? '2' : '1';

  const myOwnFleet = useMemo(() => {
    if (config.mode === 'online') return onlineMyFleet;
    return viewerSeat === '1' ? p1Fleet : p2Fleet;
  }, [config.mode, onlineMyFleet, p1Fleet, p2Fleet, viewerSeat]);

  const revealedEnemyFleet = useMemo(() => {
    if (effectiveStatus !== 'GAME_OVER') return [];
    if (config.mode === 'online') return onlineOpponentFleet;
    return viewerSeat === '1' ? p2Fleet : p1Fleet;
  }, [config.mode, effectiveStatus, onlineOpponentFleet, p1Fleet, p2Fleet, viewerSeat]);

  const myAttackShots = useMemo(
    () => effectiveShots.filter((s) => s.shooter === viewerSeat),
    [effectiveShots, viewerSeat],
  );

  const enemyIncomingShots = useMemo(
    () => effectiveShots.filter((s) => s.shooter === opponentSeat),
    [effectiveShots, opponentSeat],
  );

  const enemySunkIds = useMemo(
    () => getSunkShipIds(effectiveShots, viewerSeat),
    [effectiveShots, viewerSeat],
  );

  const enemySunkShips = useMemo(
    () => getSunkShips(effectiveShots, viewerSeat),
    [effectiveShots, viewerSeat],
  );

  const mySunkIds = useMemo(
    () => getSunkShipIds(effectiveShots, opponentSeat),
    [effectiveShots, opponentSeat],
  );

  const isInSetupPhase = useMemo(() => {
    if (config.mode === 'online') {
      if (!onlineGame) return false;
      if (onlineGame.status !== 'setup') return false;
      const myReady = humanSeat === '1' ? onlineGame.p1Ready : onlineGame.p2Ready;
      return !myReady;
    }
    return phase === 'SETUP_P1' || phase === 'SETUP_P2';
  }, [config.mode, humanSeat, onlineGame, phase]);

  const isWaitingOpponentSetup = useMemo(() => {
    if (config.mode !== 'online' || !onlineGame || onlineGame.status !== 'setup') return false;
    const myReady = humanSeat === '1' ? onlineGame.p1Ready : onlineGame.p2Ready;
    return myReady;
  }, [config.mode, humanSeat, onlineGame]);

  // Keep clock refs synced
  useEffect(() => {
    p1TimeMsRef.current = p1TimeMs;
    p2TimeMsRef.current = p2TimeMs;
  }, [p1TimeMs, p2TimeMs]);

  // Persist active local/bot slot
  useEffect(() => {
    if (config.mode === 'online' || !activeLocalGameId) return;
    if (phase === 'SETUP_P1' && p1Fleet.length === 0 && shots.length === 0) return;

    const existingSlot = loadLocalGames().find((g) => g.id === activeLocalGameId);
    const slot: LocalGameSlot = {
      id: activeLocalGameId,
      mode: config.mode === 'local' ? 'local' : 'bot',
      humanSeat,
      botDifficulty: config.botDifficulty,
      timeControl: config.timeControl,
      phase,
      turn,
      p1Fleet,
      p2Fleet,
      shots,
      p1TimeMs: p1TimeMsRef.current,
      p2TimeMs: p2TimeMsRef.current,
      status,
      result,
      countedInStats: existingSlot?.countedInStats ?? false,
      createdAt: existingSlot?.createdAt ?? activeLocalCreatedAtRef.current,
      updatedAt: Date.now(),
    };

    const nextList = upsertLocalGame(slot);
    if (status === 'GAME_OVER' && slot.mode === 'bot' && result && !slot.countedInStats) {
      const { stats: nextStats } = recordLocalBotResult(slot);
      setLocalStats(nextStats);
      setLocalGames(loadLocalGames());
    } else {
      setLocalGames(nextList);
    }
  }, [
    activeLocalGameId,
    config.botDifficulty,
    config.mode,
    config.timeControl,
    humanSeat,
    p1Fleet,
    p2Fleet,
    phase,
    result,
    shots,
    status,
    turn,
  ]);

  const flushActiveLocalClocks = useCallback(() => {
    if (config.mode === 'online' || !activeLocalGameId) return;
    const existingSlot = loadLocalGames().find((g) => g.id === activeLocalGameId);
    if (!existingSlot) return;
    const updated = upsertLocalGame({
      ...existingSlot,
      p1TimeMs: p1TimeMsRef.current,
      p2TimeMs: p2TimeMsRef.current,
      updatedAt: Date.now(),
    });
    setLocalGames(updated);
  }, [activeLocalGameId, config.mode]);

  const navigateToScreen = useCallback(
    (nextScreen: AppScreen) => {
      if (screen === 'play' && nextScreen !== 'play') {
        flushActiveLocalClocks();
        setRoomCodeInUrl(null);
      }
      setScreen(nextScreen);
    },
    [flushActiveLocalClocks, screen],
  );

  // Rotate shortcut during setup
  useEffect(() => {
    if (screen !== 'play' || !isInSetupPhase) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'r' || e.key === 'R') {
        if (
          document.activeElement?.tagName === 'INPUT' ||
          document.activeElement?.tagName === 'TEXTAREA'
        ) {
          return;
        }
        setPlacementDir((d) => (d === 'h' ? 'v' : 'h'));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isInSetupPhase, screen]);

  const startNewGame = useCallback(
    (nextConfig: GameConfig) => {
      const resolvedHuman: PlayerSeat =
        nextConfig.mode === 'local'
          ? '1'
          : nextConfig.seatPreference === 'random'
            ? Math.random() < 0.5
              ? '1'
              : '2'
            : nextConfig.seatPreference;

      const tc = parseTimeControl(nextConfig.timeControl);
      const now = Date.now();
      const newLocalId = nextConfig.mode === 'online' ? null : createLocalGameId();

      const updatedSettings: AppSettings = {
        ...settings,
        botDifficulty: nextConfig.botDifficulty,
        boardTheme: nextConfig.boardTheme,
      };
      setSettings(updatedSettings);
      saveSettings(updatedSettings);

      setOnlineGameId(null);
      setOnlineGame(null);
      setOnlineMyFleet([]);
      setOnlineOpponentFleet([]);
      setOpponentProfile(null);
      setChatMessages([]);
      setUnreadChatCount(0);
      setOnlineJoinError(null);
      setRoomCodeInUrl(null);
      if (activeTab === 'chat') setActiveTab('moves');

      setActiveLocalGameId(newLocalId);
      activeLocalCreatedAtRef.current = now;
      setLocalStartedAtMs(now);
      setLocalEndedAtMs(null);
      setConfig(nextConfig);
      setHumanSeat(resolvedHuman);

      if (nextConfig.mode === 'bot') {
        const botFleet = generateRandomFleet();
        setP1Fleet(resolvedHuman === '1' ? [] : botFleet);
        setP2Fleet(resolvedHuman === '2' ? [] : botFleet);
        setPhase(resolvedHuman === '1' ? 'SETUP_P1' : 'SETUP_P2');
      } else {
        setP1Fleet([]);
        setP2Fleet([]);
        setPhase('SETUP_P1');
      }

      setDraftFleet([]);
      setSelectedShipId(FLEET_SPECS[0].id);
      setPlacementDir('h');
      setSetupError(null);
      setPassCurtainReason(null);
      setLastCurtainShot(null);

      setTurn('1');
      setShots([]);
      setBoardFocus('attack');
      setStatus('PLAYING');
      setResult(null);
      setHintCoord(null);
      setBotThinking(false);

      const initClock = tc ? tc.initialMs : 0;
      p1TimeMsRef.current = initClock;
      p2TimeMsRef.current = initClock;
      setP1TimeMs(initClock);
      setP2TimeMs(initClock);
      setNewGameOpen(false);
      setScreen('play');
    },
    [activeTab, settings],
  );

  const resumeLocalGame = useCallback(
    (slot: LocalGameSlot) => {
      setOnlineGameId(null);
      setOnlineGame(null);
      setOnlineMyFleet([]);
      setOnlineOpponentFleet([]);
      setOpponentProfile(null);
      setChatMessages([]);
      setUnreadChatCount(0);
      setOnlineJoinError(null);
      setRoomCodeInUrl(null);
      if (activeTab === 'chat') setActiveTab('moves');

      const resolvedCreatedAt = slot.createdAt || Date.now();
      setActiveLocalGameId(slot.id);
      activeLocalCreatedAtRef.current = resolvedCreatedAt;
      setLocalStartedAtMs(resolvedCreatedAt);
      setLocalEndedAtMs(slot.status === 'GAME_OVER' ? slot.updatedAt || Date.now() : null);
      setConfig({
        mode: slot.mode,
        botDifficulty: slot.botDifficulty,
        seatPreference: slot.humanSeat,
        timeControl: slot.timeControl,
        boardTheme: settings.boardTheme,
      });
      setHumanSeat(slot.humanSeat);
      setPhase(slot.phase);
      setTurn(slot.turn);
      setP1Fleet(slot.p1Fleet);
      setP2Fleet(slot.p2Fleet);
      setShots(slot.shots);
      setDraftFleet(
        slot.phase === 'SETUP_P1'
          ? slot.p1Fleet
          : slot.phase === 'SETUP_P2'
            ? slot.p2Fleet
            : [],
      );
      setSelectedShipId(FLEET_SPECS[0].id);
      setPlacementDir('h');
      setSetupError(null);
      setPassCurtainReason(
        slot.mode === 'local' && slot.phase === 'PLAYING' && settings.autoPassCurtain
          ? 'turn'
          : null,
      );
      setLastCurtainShot(null);
      setBoardFocus('attack');
      setStatus(slot.status);
      setResult(slot.result);
      setHintCoord(null);
      setBotThinking(false);
      p1TimeMsRef.current = slot.p1TimeMs;
      p2TimeMsRef.current = slot.p2TimeMs;
      setP1TimeMs(slot.p1TimeMs);
      setP2TimeMs(slot.p2TimeMs);
      setScreen('play');
    },
    [activeTab, settings.autoPassCurtain, settings.boardTheme],
  );

  const handleResumeUnifiedGame = useCallback(
    (item: UnifiedGameCardItem) => {
      if (item.source === 'local' && item.localSlot) {
        resumeLocalGame(item.localSlot);
      } else if (item.source === 'online' && item.onlineGame) {
        enterOnlineGame(item.onlineGame.id, item.onlineGame.timeControl);
      }
    },
    [enterOnlineGame, resumeLocalGame],
  );

  const handleDeleteLocalGame = useCallback(
    (gameId: string) => {
      const next = deleteLocalGame(gameId);
      setLocalGames(next);
      if (activeLocalGameId === gameId) {
        setActiveLocalGameId(null);
      }
    },
    [activeLocalGameId],
  );

  const handleCancelOnlineRoom = useCallback((gameId: string) => {
    void cancelWaitingRoom(gameId).catch(() => {});
  }, []);

  // Setup Phase Handlers
  const handlePlaceDraftShip = useCallback(
    (row: number, col: number) => {
      if (!selectedShipId) return;
      const candidate: PlacedShip = {
        id: selectedShipId,
        row,
        col,
        dir: placementDir,
      };
      if (!canPlaceShip(draftFleet, candidate, selectedShipId)) {
        if (settings.soundMove) soundEngine.play('illegal');
        return;
      }

      if (settings.soundMove) soundEngine.play('place');
      const nextFleet = [...draftFleet.filter((s) => s.id !== selectedShipId), candidate];
      setDraftFleet(nextFleet);
      setSetupError(null);

      // Auto-select next unplaced ship
      const placedIds = new Set(nextFleet.map((s) => s.id));
      const nextUnplaced = FLEET_SPECS.find((spec) => !placedIds.has(spec.id));
      setSelectedShipId(nextUnplaced ? nextUnplaced.id : null);
    },
    [draftFleet, placementDir, selectedShipId, settings.soundMove],
  );

  const handlePickDraftShip = useCallback((shipId: ShipId) => {
    const existing = draftFleet.find((s) => s.id === shipId);
    if (existing) {
      setPlacementDir(existing.dir);
    }
    setSelectedShipId(shipId);
  }, [draftFleet]);

  const handleRandomizeDraftFleet = () => {
    const generated = generateRandomFleet();
    setDraftFleet(generated);
    setSelectedShipId(null);
    setSetupError(null);
    if (settings.soundMove) soundEngine.play('place');
  };

  const handleClearDraftFleet = () => {
    setDraftFleet([]);
    setSelectedShipId(FLEET_SPECS[0].id);
    setSetupError(null);
  };

  const handleConfirmFleetSetup = async () => {
    if (!validateFleet(draftFleet)) {
      setSetupError('Lütfen 5 geminin tamamını çakışmadan yerleştirin.');
      if (settings.soundMove) soundEngine.play('illegal');
      return;
    }

    setSetupError(null);

    if (config.mode === 'online') {
      if (!onlineGame || !profile || setupSubmitting) return;
      setSetupSubmitting(true);
      try {
        await submitOnlineFleetSetup(onlineGame.id, profile.uid, draftFleet);
        setOnlineMyFleet(draftFleet);
        if (settings.soundMove) soundEngine.play('place');
      } catch (err) {
        setSetupError(err instanceof Error ? err.message : 'Filo kaydedilemedi.');
      } finally {
        setSetupSubmitting(false);
      }
      return;
    }

    if (config.mode === 'bot') {
      if (humanSeat === '1') {
        setP1Fleet(draftFleet);
      } else {
        setP2Fleet(draftFleet);
      }
      setPhase('PLAYING');
      setDraftFleet([]);
      setBoardFocus('attack');
      if (settings.soundMove) soundEngine.play('place');
      return;
    }

    // Local 2-player mode
    if (phase === 'SETUP_P1') {
      setP1Fleet(draftFleet);
      setDraftFleet([]);
      setSelectedShipId(FLEET_SPECS[0].id);
      setPlacementDir('h');
      setPhase('SETUP_P2');
      setPassCurtainReason('setup_p2');
      setLastCurtainShot(null);
    } else if (phase === 'SETUP_P2') {
      setP2Fleet(draftFleet);
      setDraftFleet([]);
      setPhase('PLAYING');
      setTurn('1');
      setBoardFocus('attack');
      setPassCurtainReason(settings.autoPassCurtain ? 'turn' : null);
      setLastCurtainShot(null);
    }
    if (settings.soundMove) soundEngine.play('place');
  };

  // Fire Shot Handler
  const commitShot = useCallback(
    (coord: string): boolean => {
      if (effectiveStatus !== 'PLAYING' || isInSetupPhase || passCurtainReason) return false;

      if (config.mode === 'online') {
        if (!onlineGame || !profile || onlineGame.status !== 'playing') return false;
        if (onlineGame.pendingShot !== '') return false;
        if (onlineGame.turn !== humanSeat) return false;
        const alreadyFired = onlineShots.some(
          (s) => s.shooter === humanSeat && s.coord === coord,
        );
        if (alreadyFired) return false;

        if (settings.soundMove) soundEngine.play('fire');
        setHintCoord(null);
        void fireOnlineShot({
          gameId: onlineGame.id,
          uid: profile.uid,
          coord,
        });
        return true;
      }

      const shooter = turn;
      const targetFleet = shooter === '1' ? p2Fleet : p1Fleet;
      const priorByShooter = shots.filter((s) => s.shooter === shooter);
      const resolved = resolveShotOnFleet(targetFleet, priorByShooter, coord, shooter);
      if (!resolved) {
        if (settings.soundMove) soundEngine.play('illegal');
        return false;
      }

      const nextShots = [...shots, resolved];
      const nextTurn: PlayerSeat = shooter === '1' ? '2' : '1';
      const tc = parseTimeControl(config.timeControl);
      if (tc && shots.length > 0) {
        if (shooter === '1') {
          setP1TimeMs((prev) => prev + tc.incrementMs);
        } else {
          setP2TimeMs((prev) => prev + tc.incrementMs);
        }
      }

      setShots(nextShots);
      setHintCoord(null);

      if (isFleetDestroyed(nextShots, shooter)) {
        setPhase('GAME_OVER');
        setStatus('GAME_OVER');
        setLocalEndedAtMs(Date.now());
        const winnerName =
          config.mode === 'bot'
            ? shooter === humanSeat
              ? 'Sen Kazandın'
              : 'Bilgisayar Kazandı'
            : shooter === '1'
              ? '1. Kaptan Kazandı'
              : '2. Kaptan Kazandı';
        setResult({
          winner: shooter,
          title: winnerName,
          reason: 'Tüm Filo Batırıldı',
        });
        if (settings.soundAlerts) soundEngine.play('gameover');
        return true;
      }

      if (resolved.result === 'sunk') {
        if (settings.soundAlerts) soundEngine.play('sunk');
      } else if (resolved.result === 'hit') {
        if (settings.soundMove) soundEngine.play('hit');
      } else if (settings.soundMove) {
        soundEngine.play('miss');
      }

      setTurn(nextTurn);

      if (config.mode === 'local' && settings.autoPassCurtain) {
        setLastCurtainShot(resolved);
        setPassCurtainReason('turn');
        setBoardFocus('attack');
      }

      return true;
    },
    [
      config.mode,
      config.timeControl,
      effectiveStatus,
      humanSeat,
      isInSetupPhase,
      onlineGame,
      onlineShots,
      p1Fleet,
      p2Fleet,
      passCurtainReason,
      profile,
      settings.autoPassCurtain,
      settings.soundAlerts,
      settings.soundMove,
      shots,
      turn,
    ],
  );

  // Bot turn execution
  useEffect(() => {
    if (screen !== 'play') return;
    if (status !== 'PLAYING' || phase !== 'PLAYING') return;
    if (config.mode !== 'bot') return;
    if (turn === humanSeat) return;

    let cancelled = false;
    setBotThinking(true);

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const botSeat: PlayerSeat = humanSeat === '1' ? '2' : '1';
      const botShots = shots.filter((s) => s.shooter === botSeat);
      const choice = chooseBotShot(botShots, config.botDifficulty, settings.temperature);
      setBotThinking(false);
      if (choice) {
        commitShot(choice.coord);
      }
    }, Math.max(120, settings.botDelayMs));

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      setBotThinking(false);
    };
  }, [
    commitShot,
    config.botDifficulty,
    config.mode,
    humanSeat,
    phase,
    screen,
    settings.botDelayMs,
    settings.temperature,
    shots,
    status,
    turn,
  ]);

  // Local/Bot clock ticking
  useEffect(() => {
    if (screen !== 'play') return;
    if (config.mode === 'online') return;
    if (status !== 'PLAYING' || phase !== 'PLAYING') return;
    if (config.timeControl === 'untimed') return;
    if (passCurtainReason) return;

    const interval = window.setInterval(() => {
      if (turn === '1') {
        setP1TimeMs((prev) => {
          if (prev <= 100) {
            setPhase('GAME_OVER');
            setStatus('GAME_OVER');
            setResult({
              winner: '2',
              title:
                config.mode === 'bot'
                  ? humanSeat === '2'
                    ? 'Sen Kazandın'
                    : 'Bilgisayar Kazandı'
                  : '2. Kaptan Kazandı',
              reason: 'Süre Doldu',
            });
            setLocalEndedAtMs(Date.now());
            if (settings.soundAlerts) soundEngine.play('gameover');
            return 0;
          }
          return prev - 100;
        });
      } else {
        setP2TimeMs((prev) => {
          if (prev <= 100) {
            setPhase('GAME_OVER');
            setStatus('GAME_OVER');
            setResult({
              winner: '1',
              title:
                config.mode === 'bot'
                  ? humanSeat === '1'
                    ? 'Sen Kazandın'
                    : 'Bilgisayar Kazandı'
                  : '1. Kaptan Kazandı',
              reason: 'Süre Doldu',
            });
            setLocalEndedAtMs(Date.now());
            if (settings.soundAlerts) soundEngine.play('gameover');
            return 0;
          }
          return prev - 100;
        });
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [
    config.mode,
    config.timeControl,
    humanSeat,
    passCurtainReason,
    phase,
    screen,
    settings.soundAlerts,
    status,
    turn,
  ]);

  // Online clock ticking derived from server timestamps
  useEffect(() => {
    if (config.mode !== 'online' || !onlineGame) return;

    const updateClocks = () => {
      if (onlineGame.timeControl === 'untimed') {
        setP1TimeMs(0);
        setP2TimeMs(0);
        return;
      }

      if (
        onlineGame.status !== 'playing' ||
        onlineGame.shots.length === 0 ||
        !onlineGame.lastMoveAt
      ) {
        setP1TimeMs(onlineGame.p1TimeMs);
        setP2TimeMs(onlineGame.p2TimeMs);
        return;
      }

      const elapsed = Math.max(0, Date.now() - onlineGame.lastMoveAt.toMillis());
      if (onlineGame.turn === '1') {
        const next1 = Math.max(0, onlineGame.p1TimeMs - elapsed);
        setP1TimeMs(next1);
        setP2TimeMs(onlineGame.p2TimeMs);
        if (next1 === 0 && timeoutClaimedForRef.current !== `${onlineGame.id}:1`) {
          timeoutClaimedForRef.current = `${onlineGame.id}:1`;
          void claimTimeoutOnline(onlineGame.id, '1').catch(() => {});
        }
      } else {
        const next2 = Math.max(0, onlineGame.p2TimeMs - elapsed);
        setP1TimeMs(onlineGame.p1TimeMs);
        setP2TimeMs(next2);
        if (next2 === 0 && timeoutClaimedForRef.current !== `${onlineGame.id}:2`) {
          timeoutClaimedForRef.current = `${onlineGame.id}:2`;
          void claimTimeoutOnline(onlineGame.id, '2').catch(() => {});
        }
      }
    };

    updateClocks();
    if (onlineGame.status !== 'playing' || onlineGame.timeControl === 'untimed') return;
    const interval = window.setInterval(updateClocks, 100);
    return () => window.clearInterval(interval);
  }, [config.mode, onlineGame]);

  const handleUndo = () => {
    if (config.mode === 'online' || phase !== 'PLAYING') return;
    if (shots.length === 0 || botThinking) return;
    const stepsBack = config.mode === 'bot' && turn === humanSeat && shots.length >= 2 ? 2 : 1;
    const targetCount = Math.max(0, shots.length - stepsBack);
    const nextShots = shots.slice(0, targetCount);
    const lastRemaining = nextShots[nextShots.length - 1];
    const nextTurn: PlayerSeat = lastRemaining ? (lastRemaining.shooter === '1' ? '2' : '1') : '1';

    setShots(nextShots);
    setTurn(nextTurn);
    setHintCoord(null);
    setStatus('PLAYING');
    setPhase('PLAYING');
    setResult(null);
    setLocalEndedAtMs(null);
  };

  const handleHint = () => {
    if (config.mode !== 'bot') return;
    if (status !== 'PLAYING' || phase !== 'PLAYING' || botThinking || turn !== humanSeat) return;
    const best = getTacticalHint(myAttackShots);
    if (best) {
      setBoardFocus('attack');
      setHintCoord(best.coord);
    }
  };

  const handleResign = () => {
    if (config.mode === 'online') {
      if (!onlineGame || onlineGame.status !== 'playing') return;
      void resignOnline(onlineGame.id, humanSeat);
      return;
    }
    if (status !== 'PLAYING') return;
    const resigningSeat: PlayerSeat = config.mode === 'bot' ? humanSeat : turn;
    const winner: PlayerSeat = resigningSeat === '1' ? '2' : '1';
    setPhase('GAME_OVER');
    setStatus('GAME_OVER');
    setLocalEndedAtMs(Date.now());
    setPassCurtainReason(null);
    setResult({
      winner,
      title:
        config.mode === 'bot'
          ? winner === humanSeat
            ? 'Sen Kazandın'
            : 'Bilgisayar Kazandı'
          : winner === '1'
            ? '1. Kaptan Kazandı'
            : '2. Kaptan Kazandı',
      reason: 'Çekilme',
    });
    if (settings.soundAlerts) soundEngine.play('gameover');
  };

  const handleOfferDraw = () => {
    if (config.mode !== 'online' || !onlineGame || onlineGame.status !== 'playing') return;
    if (onlineGame.drawOfferBy === humanSeat) return;
    void offerDrawOnline(onlineGame.id, humanSeat);
  };

  const handleRematch = async () => {
    if (!onlineGame || !profile || rematchBusy) return;
    setRematchBusy(true);
    try {
      const nextGameId = await requestOrAcceptRematch(onlineGame, profile);
      if (nextGameId) {
        enterOnlineGame(nextGameId, onlineGame.timeControl);
      }
    } finally {
      setRematchBusy(false);
    }
  };

  const handleCopyRoomLink = () => {
    if (!onlineGameId || !navigator.clipboard) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?oda=${onlineGameId}`;
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopiedRoomLink(true);
      window.setTimeout(() => setCopiedRoomLink(false), 1800);
    });
  };

  const appShareUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://sauth-09.github.io/AmiralBatti/';
    return `${window.location.origin}${window.location.pathname}`;
  }, []);

  const whatsappShareHref = useMemo(() => {
    const text = `Hadi birlikte Amiral Battı oynayalım! Kurulum gerektirmeyen klasik amiral battı oyunu: ${appShareUrl}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [appShareUrl]);

  const handleCopyAppLink = () => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(appShareUrl).then(() => {
      setCopiedAppLink(true);
      window.setTimeout(() => setCopiedAppLink(false), 1800);
    });
  };

  const winChance = useMemo(() => {
    if (config.mode !== 'bot' || phase !== 'PLAYING') return null;
    return computeBotWinChance(myAttackShots, enemyIncomingShots);
  }, [config.mode, enemyIncomingShots, myAttackShots, phase]);

  const latestShots = useMemo(() => {
    let lastMyShot: ShotRecord | null = null;
    let lastEnemyShot: ShotRecord | null = null;
    for (let i = effectiveShots.length - 1; i >= 0; i--) {
      const s = effectiveShots[i];
      if (s.shooter === viewerSeat && !lastMyShot) lastMyShot = s;
      if (s.shooter === opponentSeat && !lastEnemyShot) lastEnemyShot = s;
      if (lastMyShot && lastEnemyShot) break;
    }
    const mostRecentShooter =
      effectiveShots.length > 0 ? effectiveShots[effectiveShots.length - 1].shooter : null;
    return { lastMyShot, lastEnemyShot, mostRecentShooter };
  }, [effectiveShots, opponentSeat, viewerSeat]);

  const getPlayerLabel = (seat: PlayerSeat) => {
    if (config.mode === 'online') {
      if (!onlineGame) return seat === '1' ? '1. Kaptan' : '2. Kaptan';
      if (seat === '1') {
        return onlineGame.p1Name
          ? onlineGame.p1Uid === profile?.uid
            ? `${onlineGame.p1Name} (Sen)`
            : onlineGame.p1Name
          : 'Rakip bekleniyor...';
      }
      return onlineGame.p2Name
        ? onlineGame.p2Uid === profile?.uid
          ? `${onlineGame.p2Name} (Sen)`
          : onlineGame.p2Name
        : 'Rakip bekleniyor...';
    }
    if (config.mode === 'local') return seat === '1' ? '1. Kaptan' : '2. Kaptan';
    if (seat === humanSeat) return 'Sen';
    return 'Bilgisayar';
  };

  const isAttackInteractive =
    effectiveStatus === 'PLAYING' &&
    !isInSetupPhase &&
    !isWaitingOpponentSetup &&
    !passCurtainReason &&
    !botThinking &&
    (config.mode === 'local' ||
      (config.mode === 'bot' && effectiveTurn === humanSeat) ||
      (config.mode === 'online' &&
        onlineGame?.status === 'playing' &&
        onlineGame.pendingShot === '' &&
        effectiveTurn === humanSeat));

  const statusText = useMemo(() => {
    if (effectiveResult) return `${effectiveResult.title} · ${effectiveResult.reason}`;
    if (config.mode === 'online') {
      if (onlineGame?.status === 'waiting') return 'Rakip Bekleniyor';
      if (onlineGame?.status === 'setup') {
        return isWaitingOpponentSetup ? 'Rakip Filosunu Yerleştiriyor' : 'Filonu Yerleştir';
      }
      if (onlineGame?.pendingShot) return `Atış Çözümleniyor (${onlineGame.pendingShot})...`;
    }
    if (phase === 'SETUP_P1' || phase === 'SETUP_P2') {
      return config.mode === 'local'
        ? `${phase === 'SETUP_P1' ? '1. Kaptan' : '2. Kaptan'} · Filo Dizilimi`
        : 'Filonu Yerleştir';
    }
    if (botThinking) return 'Bilgisayar Hedef Seçiyor...';
    if (config.mode === 'local') {
      return effectiveTurn === '1' ? 'Sıra 1. Kaptanda' : 'Sıra 2. Kaptanda';
    }
    return effectiveTurn === humanSeat ? 'Atış Sırası Sende' : 'Rakibin Sırası';
  }, [
    botThinking,
    config.mode,
    effectiveResult,
    effectiveTurn,
    humanSeat,
    isWaitingOpponentSetup,
    onlineGame?.pendingShot,
    onlineGame?.status,
    phase,
  ]);

  const pendingNotificationsCount = incomingRequests.length + incomingInvites.length;
  const opponentOnline = isProfileOnline(opponentProfile);

  const lastMoveTimestampMs =
    config.mode === 'online'
      ? onlineGame && onlineGame.shots.length > 0
        ? (onlineGame.lastMoveAt?.toMillis() ?? onlineGame.updatedAt?.toMillis() ?? null)
        : null
      : shots.length > 0
        ? (shots[shots.length - 1]?.playedAt ?? null)
        : null;
  const lastMoveTimeText = formatShortDateTime(lastMoveTimestampMs);

  const gameStartedAtMs =
    config.mode === 'online' ? (onlineGame?.createdAt?.toMillis() ?? null) : localStartedAtMs;
  const gameEndedAtMs =
    config.mode === 'online'
      ? onlineGame?.status === 'finished'
        ? (onlineGame.updatedAt?.toMillis() ?? onlineGame.lastMoveAt?.toMillis() ?? null)
        : null
      : localEndedAtMs;

  const activeGames = useMemo(
    () => buildUnifiedActiveGames(localGames, myOnlineGames, user?.uid ?? null),
    [localGames, myOnlineGames, user?.uid],
  );
  const finishedLocalGames = useMemo(
    () => localGames.filter((g) => g.status === 'GAME_OVER'),
    [localGames],
  );
  const finishedOnlineGames = useMemo(
    () => myOnlineGames.filter((g) => g.status === 'finished' && Boolean(g.winner)),
    [myOnlineGames],
  );
  const onlineStats = useMemo(
    () => computeOnlineStats(myOnlineGames, user?.uid ?? null),
    [myOnlineGames, user?.uid],
  );
  const totalStats = useMemo(
    () => mergeStats(localStats, onlineStats),
    [localStats, onlineStats],
  );
  const effectiveDisplayName = user && profile ? profile.displayName : guestName;
  const onlineFriendsCount = useMemo(
    () => friends.filter((f) => isFriendOnline(f.friendUid)).length,
    [friends, isFriendOnline],
  );
  const myTurnGamesCount = useMemo(
    () => activeGames.filter((g) => g.isMyTurn).length,
    [activeGames],
  );

  // Fleet status summary bar
  const renderFleetStatusColumn = (
    label: string,
    sunkIds: ShipId[],
    hitsLanded: number,
    tone: 'enemy' | 'mine',
  ) => {
    const sunkSet = new Set(sunkIds);
    const remainingCells = Math.max(0, TOTAL_SHIP_CELLS - hitsLanded);
    return (
      <div className="px-3 py-2 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-[11px] font-semibold tracking-wide truncate ${
              tone === 'enemy' ? 'text-amber-300/90' : 'text-sky-300/90'
            }`}
          >
            {label}
          </span>
          <span className="text-[11px] font-mono-tabular font-semibold text-gray-300 shrink-0">
            {remainingCells}/{TOTAL_SHIP_CELLS}
          </span>
        </div>

        <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
          {FLEET_SPECS.map((spec) => {
            const isSunk = sunkSet.has(spec.id);
            return (
              <div
                key={spec.id}
                title={`${spec.name} (${spec.size} kare)${isSunk ? ' · Battı' : ''}`}
                className={`px-1.5 py-1 rounded-md border flex items-center gap-1 text-[10px] font-mono-tabular font-semibold ${
                  isSunk
                    ? 'bg-red-500/15 border-red-500/35 text-red-300 line-through'
                    : 'bg-[#12151A] border-white/10 text-gray-200'
                }`}
              >
                <span>{spec.shortName}</span>
                <span className="text-gray-400">{spec.size}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderFleetStatusCard = () => {
    const enemyHitsLanded = getHitCount(effectiveShots, viewerSeat);
    const myHitsTaken = getHitCount(effectiveShots, opponentSeat);

    return (
      <div className="rounded-xl bg-[#1C2129] border border-white/8 overflow-hidden">
        <div className="grid grid-cols-2 divide-x divide-white/8">
          {renderFleetStatusColumn('Rakip Filosu', enemySunkIds, enemyHitsLanded, 'enemy')}
          {renderFleetStatusColumn('Senin Filon', mySunkIds, myHitsTaken, 'mine')}
        </div>
      </div>
    );
  };

  const renderPlayerBar = (seat: PlayerSeat) => {
    const isTurn =
      effectiveStatus === 'PLAYING' &&
      !isInSetupPhase &&
      !isWaitingOpponentSetup &&
      (config.mode !== 'online' || onlineGame?.status === 'playing') &&
      effectiveTurn === seat;
    const clockMs = seat === '1' ? p1TimeMs : p2TimeMs;
    const showClock = config.timeControl !== 'untimed';
    const isOnlineOpponent = config.mode === 'online' && seat === opponentSeat && Boolean(opponentUid);

    return (
      <div className="flex items-center justify-between gap-3 px-3 py-2 desktop:py-1.5 rounded-xl bg-[#1C2129] border border-white/8">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#262C36] border border-white/10 flex items-center justify-center shrink-0">
            <Anchor
              className={`w-4 h-4 ${seat === viewerSeat ? 'text-amber-300' : 'text-sky-300'}`}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold text-gray-100 truncate">
                {getPlayerLabel(seat)}
              </span>
              {isOnlineOpponent && (
                <span className="inline-flex items-center gap-1 text-xs whitespace-nowrap">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      opponentOnline ? 'bg-emerald-400' : 'bg-gray-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span className={opponentOnline ? 'text-emerald-400' : 'text-gray-400'}>
                    {opponentOnline ? 'Çevrimiçi' : 'Çevrimdışı'}
                  </span>
                </span>
              )}
              {isTurn && (
                <span className="text-xs font-medium text-amber-400 whitespace-nowrap">
                  Sırada
                </span>
              )}
            </div>
          </div>
        </div>

        {showClock && (
          <div
            className={`px-3 py-1 rounded-lg font-mono-tabular text-base font-semibold shrink-0 border ${
              isTurn
                ? 'bg-amber-400/15 text-amber-300 border-amber-400/30'
                : 'bg-[#12151A] text-gray-300 border-white/8'
            }`}
          >
            {formatClock(clockMs)}
          </div>
        )}
      </div>
    );
  };

  const renderMatchStatusBanners = (spacingClass = 'mt-3') => (
    <>
      {config.mode === 'online' && onlineGame?.status === 'waiting' && (
        <div
          className={`${spacingClass} p-3.5 sm:p-4 rounded-xl bg-[#1C2129] border border-amber-400/35 space-y-3`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-100">
                {onlineGame.invitedUid
                  ? 'Arkadaşınızın katılması bekleniyor...'
                  : 'Rakip katılması bekleniyor...'}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                Oda Kodu:{' '}
                <span className="font-mono-tabular font-semibold text-amber-300">
                  {onlineGame.id}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void cancelWaitingRoom(onlineGame.id)}
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-gray-300 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              İptal Et
            </button>
          </div>
          <button
            type="button"
            onClick={handleCopyRoomLink}
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
          >
            {copiedRoomLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>
              {copiedRoomLink ? 'Oda Bağlantısı Kopyalandı' : 'Oda Bağlantısını Kopyala'}
            </span>
          </button>
        </div>
      )}

      {isWaitingOpponentSetup && onlineGame && (
        <div
          className={`${spacingClass} p-3.5 sm:p-4 rounded-xl bg-[#1C2129] border border-sky-400/35 flex flex-wrap items-center justify-between gap-3`}
        >
          <div>
            <p className="text-sm font-semibold text-gray-100">Filonuz Hazır</p>
            <p className="text-xs text-gray-400 mt-0.5">
              Rakibiniz gemilerini yerleştirdiğinde savaş otomatik başlayacak.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void cancelWaitingRoom(onlineGame.id)}
            className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-gray-300 hover:text-white bg-white/5 rounded-lg cursor-pointer"
          >
            Odayı Kapat
          </button>
        </div>
      )}

      {config.mode === 'online' &&
        onlineGame?.status === 'playing' &&
        onlineGame.drawOfferBy === opponentSeat && (
          <div
            className={`${spacingClass} p-3.5 sm:p-4 rounded-xl bg-[#1C2129] border border-amber-400/35 flex flex-wrap items-center justify-between gap-3`}
          >
            <p className="text-sm font-medium text-gray-100">Rakip beraberlik teklif etti.</p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void respondDrawOnline(onlineGame.id, true)}
                className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
              >
                Kabul Et
              </button>
              <button
                type="button"
                onClick={() => void respondDrawOnline(onlineGame.id, false)}
                className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-gray-300 hover:text-white bg-white/5 rounded-lg cursor-pointer"
              >
                Reddet
              </button>
            </div>
          </div>
        )}

      {config.mode === 'online' &&
        onlineGame?.status === 'playing' &&
        onlineGame.drawOfferBy === humanSeat && (
          <div
            className={`${spacingClass} px-4 py-2.5 rounded-xl bg-[#1C2129] border border-white/10 text-xs text-gray-300`}
          >
            Beraberlik teklifiniz gönderildi; rakibin yanıtı bekleniyor.
          </div>
        )}

      {effectiveStatus === 'GAME_OVER' && effectiveResult && (
        <div
          className={`${spacingClass} flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#1C2129] border border-amber-400/35`}
        >
          <div className="min-w-0">
            <p className="font-display text-lg sm:text-xl font-semibold text-gray-100">
              {effectiveResult.title}
            </p>
            <p className="text-xs text-gray-400">{effectiveResult.reason}</p>
          </div>

          {config.mode === 'online' && onlineGame ? (
            <div className="flex items-center gap-2 flex-wrap">
              {onlineGame.p1Uid && onlineGame.p2Uid && (
                <button
                  type="button"
                  disabled={rematchBusy || onlineGame.rematchRequestedBy === humanSeat}
                  onClick={() => void handleRematch()}
                  className="min-h-[42px] px-4 py-2 text-sm font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {onlineGame.rematchRequestedBy === humanSeat
                    ? 'Rövanş Bekleniyor...'
                    : onlineGame.rematchRequestedBy === opponentSeat
                      ? 'Rövanşı Kabul Et'
                      : 'Rövanş İste'}
                </button>
              )}
              <button
                type="button"
                onClick={() => navigateToScreen('home')}
                className="min-h-[42px] px-3.5 py-2 text-xs font-medium text-gray-200 bg-white/8 hover:bg-white/12 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Ana Sayfa
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => startNewGame(config)}
              className="min-h-[42px] px-4 py-2 text-sm font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Tekrar Oyna
            </button>
          )}
        </div>
      )}
    </>
  );

  const renderQuickActionsGrid = (visibilityClass: string) => (
    <div
      className={`${visibilityClass} grid-cols-5 gap-1 p-1.5 rounded-xl bg-[#1C2129] border border-white/8`}
    >
      {config.mode === 'online' ? (
        <button
          type="button"
          onClick={handleOfferDraw}
          disabled={onlineGame?.status !== 'playing' || onlineGame?.drawOfferBy === humanSeat}
          className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-0.5 rounded-lg text-[10px] min-[375px]:text-[11px] font-medium text-gray-300 active:bg-white/10 disabled:opacity-35 disabled:pointer-events-none"
        >
          <Handshake className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-full">Beraberlik</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleUndo}
          disabled={shots.length === 0 || botThinking || isInSetupPhase}
          className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-0.5 rounded-lg text-[10px] min-[375px]:text-[11px] font-medium text-gray-300 active:bg-white/10 disabled:opacity-35 disabled:pointer-events-none"
        >
          <RotateCcw className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-full">Geri Al</span>
        </button>
      )}

      {config.mode === 'online' ? (
        <button
          type="button"
          onClick={() => setFriendsOpen(true)}
          className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-0.5 rounded-lg text-[10px] min-[375px]:text-[11px] font-medium text-gray-300 active:bg-white/10"
        >
          <Users className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-full">
            {pendingNotificationsCount > 0
              ? `Arkadaş (${pendingNotificationsCount})`
              : 'Arkadaşlar'}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleHint}
          disabled={
            config.mode !== 'bot' ||
            status !== 'PLAYING' ||
            isInSetupPhase ||
            botThinking ||
            turn !== humanSeat
          }
          className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-0.5 rounded-lg text-[10px] min-[375px]:text-[11px] font-medium text-gray-300 active:bg-white/10 disabled:opacity-35 disabled:pointer-events-none"
        >
          <Lightbulb className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-full">İpucu</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => setBoardFocus((f) => (f === 'attack' ? 'defense' : 'attack'))}
        disabled={isInSetupPhase}
        className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-0.5 rounded-lg text-[10px] min-[375px]:text-[11px] font-medium text-gray-300 active:bg-white/10 disabled:opacity-35 disabled:pointer-events-none"
      >
        <ArrowUpDown className="w-4 h-4 shrink-0" />
        <span className="truncate max-w-full">
          {boardFocus === 'attack' ? 'Filom' : 'Rakip'}
        </span>
      </button>

      <button
        type="button"
        onClick={handleResign}
        disabled={
          config.mode === 'online'
            ? onlineGame?.status !== 'playing'
            : status !== 'PLAYING' || isInSetupPhase
        }
        className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-0.5 rounded-lg text-[10px] min-[375px]:text-[11px] font-medium text-gray-300 active:bg-red-500/15 disabled:opacity-35 disabled:pointer-events-none"
      >
        <Flag className="w-4 h-4 shrink-0" />
        <span className="truncate max-w-full">Pes Et</span>
      </button>

      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
        className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-0.5 rounded-lg text-[10px] min-[375px]:text-[11px] font-medium text-gray-300 active:bg-white/10"
      >
        <SlidersHorizontal className="w-4 h-4 shrink-0" />
        <span className="truncate max-w-full">Ayarlar</span>
      </button>
    </div>
  );

  // Setup Phase Ship Dock Panel
  const renderSetupDockPanel = () => {
    const placedMap = new Map(draftFleet.map((s) => [s.id, s]));
    const fleetComplete = validateFleet(draftFleet);

    return (
      <div className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-gray-100">
              {config.mode === 'local'
                ? `${phase === 'SETUP_P1' ? '1. Kaptan' : '2. Kaptan'} · Filo Dizilimi`
                : 'Filonu Yerleştir'}
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Aşağıdan bir gemi seçip haritada bir kareye dokunun.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPlacementDir((d) => (d === 'h' ? 'v' : 'h'))}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-300 bg-[#12151A] hover:bg-[#262C36] border border-amber-400/35 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Compass className="w-4 h-4" />
            <span>{placementDir === 'h' ? 'Yatay (R)' : 'Dikey (R)'}</span>
          </button>
        </div>

        <div className="space-y-1.5">
          {FLEET_SPECS.map((spec) => {
            const placed = placedMap.get(spec.id);
            const selected = selectedShipId === spec.id;
            return (
              <button
                key={spec.id}
                type="button"
                onClick={() => {
                  if (placed) setPlacementDir(placed.dir);
                  setSelectedShipId(spec.id);
                }}
                className={`w-full min-h-[48px] px-3 py-2 rounded-xl border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-amber-400/15 border-amber-400/60 text-white'
                    : placed
                      ? 'bg-[#12151A] border-emerald-400/30 text-gray-200 hover:border-white/25'
                      : 'bg-[#12151A] border-white/10 text-gray-300 hover:border-white/25'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-16 h-5 shrink-0">
                    <ShipGraphic id={spec.id} dir="h" />
                  </div>
                  <div className="text-left min-w-0">
                    <p className="text-xs sm:text-sm font-semibold truncate">{spec.name}</p>
                    <p className="text-[11px] font-mono-tabular text-gray-400">
                      {spec.size} kare {placed ? '· Yerleşti' : '· Bekliyor'}
                    </p>
                  </div>
                </div>
                {placed && (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {setupError && <p className="text-xs text-red-300">{setupError}</p>}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleRandomizeDraftFleet}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-100 bg-[#12151A] hover:bg-[#262C36] border border-white/10 rounded-xl transition-colors cursor-pointer"
          >
            <Shuffle className="w-4 h-4 text-amber-400" />
            <span>Rastgele Diz</span>
          </button>
          <button
            type="button"
            onClick={handleClearDraftFleet}
            disabled={draftFleet.length === 0}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-300 hover:text-white bg-[#12151A] hover:bg-[#262C36] border border-white/10 disabled:opacity-40 rounded-xl transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Temizle</span>
          </button>
        </div>

        <button
          type="button"
          disabled={!fleetComplete || setupSubmitting}
          onClick={() => void handleConfirmFleetSetup()}
          className="min-h-[46px] w-full px-4 py-2.5 text-sm font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 disabled:opacity-40 rounded-xl transition-colors cursor-pointer"
        >
          {setupSubmitting
            ? 'Kaydediliyor...'
            : config.mode === 'local' && phase === 'SETUP_P1'
              ? 'Filoyu Onayla (2. Kaptana Geç)'
              : 'Filoyu Onayla ve Başla'}
        </button>
      </div>
    );
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#12151A] text-gray-100">
      {/* 3-Zone Top Bar */}
      <header className="border-b border-white/8 bg-[#12151A] shrink-0">
        <div className="max-w-[1200px] mx-auto px-3 sm:px-6 h-14 sm:h-16 desktop:h-14 short-landscape:h-11 flex items-center justify-between gap-3 md:gap-4 lg:gap-8">
          <button
            type="button"
            onClick={() => navigateToScreen('home')}
            className="inline-flex items-center gap-1.5 font-display text-2xl sm:text-[28px] short-landscape:text-xl font-bold tracking-tight text-gray-100 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {screen === 'play' && <ArrowLeft className="w-4 h-4 md:hidden text-gray-400" />}
            <span>Amiral Battı</span>
          </button>

          <nav className="hidden md:flex items-center gap-3.5 lg:gap-6 text-sm font-medium text-gray-400">
            <button
              type="button"
              onClick={() => navigateToScreen('home')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                screen === 'home' ? 'text-amber-300 font-semibold' : 'hover:text-gray-100'
              }`}
            >
              Ana Sayfa
            </button>
            <button
              type="button"
              onClick={() => navigateToScreen('games')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                screen === 'games' ? 'text-amber-300 font-semibold' : 'hover:text-gray-100'
              }`}
            >
              {activeGames.length > 0 ? `Oyunlarım (${activeGames.length})` : 'Oyunlarım'}
            </button>
            <button
              type="button"
              onClick={() => navigateToScreen('friends')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                screen === 'friends' ? 'text-amber-300 font-semibold' : 'hover:text-gray-100'
              }`}
            >
              {pendingNotificationsCount > 0
                ? `Arkadaşlar (${pendingNotificationsCount})`
                : 'Arkadaşlar'}
            </button>
            <button
              type="button"
              onClick={() => navigateToScreen('profile')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                screen === 'profile' ? 'text-amber-300 font-semibold' : 'hover:text-gray-100'
              }`}
            >
              Profilim
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="hover:text-gray-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ayarlar
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <FullscreenButton />
          </div>
        </div>
      </header>

      {/* Main Content Shell */}
      <main
        className={`flex-1 max-w-[1200px] w-full mx-auto px-3 sm:px-6 pt-3 sm:pt-5 desktop:pt-3 short-landscape:pt-2 ${
          screen !== 'home'
            ? 'pb-20 short-landscape:pb-16 md:pb-6 desktop:pb-3 md:short-landscape:pb-3'
            : 'pb-4 sm:pb-6 short-landscape:pb-3'
        }`}
      >
        {authReady && pendingRoomCode && (!user || !profile) && (
          <div className="mb-5 p-4 rounded-xl bg-[#1C2129] border border-amber-400/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-gray-100">
                Online Maça Davet Edildiniz (Oda: {pendingRoomCode})
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                Odaya katılıp oynayabilmek için takma adla misafir olarak, e-posta ile veya Google
                ile giriş yapın.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
              >
                Giriş Yap / Katıl
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingRoomCode(null);
                  setRoomCodeInUrl(null);
                }}
                className="min-h-[44px] px-3 py-2 text-xs font-medium text-gray-400 hover:text-white cursor-pointer"
              >
                Vazgeç
              </button>
            </div>
          </div>
        )}

        {onlineJoinError && (
          <div className="mb-5 p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-3">
            <p className="text-sm text-red-200">{onlineJoinError}</p>
            <button
              type="button"
              onClick={() => setOnlineJoinError(null)}
              className="text-xs font-medium text-red-300 hover:text-white cursor-pointer"
            >
              Kapat
            </button>
          </div>
        )}

        {screen === 'home' && (
          <HomeView
            displayName={effectiveDisplayName}
            isSignedIn={Boolean(user && profile)}
            activeGames={activeGames}
            friendsCount={friends.length}
            onlineFriendsCount={onlineFriendsCount}
            pendingNotificationsCount={pendingNotificationsCount}
            totalStats={totalStats}
            onNewGame={() => {
              setInviteFriendTarget(null);
              setNewGameOpen(true);
            }}
            onOpenGames={() => navigateToScreen('games')}
            onOpenFriends={() => navigateToScreen('friends')}
            onOpenProfile={() => navigateToScreen('profile')}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenTutorial={() => navigateToScreen('tutorial')}
            onOpenShare={() => setShareOpen(true)}
          />
        )}

        {screen === 'tutorial' && (
          <HowToPlayView
            boardTheme={settings.boardTheme}
            soundEnabled={settings.soundMove || settings.soundAlerts}
            onBackHome={() => navigateToScreen('home')}
            onNewGame={() => {
              setInviteFriendTarget(null);
              setNewGameOpen(true);
            }}
          />
        )}

        {screen === 'games' && (
          <MyGamesView
            activeGames={activeGames}
            finishedLocalGames={finishedLocalGames}
            finishedOnlineGames={finishedOnlineGames}
            currentUid={user?.uid ?? null}
            isSignedIn={Boolean(user && profile)}
            onGoHome={() => navigateToScreen('home')}
            onResumeGame={handleResumeUnifiedGame}
            onReviewLocalGame={resumeLocalGame}
            onReviewOnlineGame={(game) => enterOnlineGame(game.id, game.timeControl)}
            onDeleteLocalGame={handleDeleteLocalGame}
            onCancelOnlineRoom={handleCancelOnlineRoom}
            onSignIn={() => setAuthModalOpen(true)}
          />
        )}

        {screen === 'friends' && (
          <div className="max-w-4xl mx-auto space-y-5">
            <div>
              <h1 className="font-display text-xl sm:text-2xl short-landscape:text-lg font-bold tracking-tight text-gray-100">
                Arkadaşlar
              </h1>
              <p className="text-xs text-gray-400 mt-0.5">
                6 haneli arkadaş kodunla arkadaş ekle, gelen davetleri kabul et ve tek dokunuşla
                maça davet gönder.
              </p>
            </div>
            <div className="p-4 sm:p-5 rounded-2xl bg-[#1C2129] border border-white/10">
              <FriendsPanel
                guestName={guestName}
                onInviteFriend={(friend) => {
                  setInviteFriendTarget(friend);
                  setNewGameOpen(true);
                }}
                onJoinedGame={(gameId) => {
                  if (profile) {
                    void joinOnlineRoom(gameId, profile)
                      .then((g) => enterOnlineGame(g.id, g.timeControl))
                      .catch(() => {});
                  }
                }}
              />
            </div>
          </div>
        )}

        {screen === 'profile' && (
          <ProfileView
            guestName={guestName}
            onSaveGuestName={(nextName) => {
              const saved = saveGuestDisplayName(nextName);
              setGuestName(saved);
              return saved;
            }}
            localBotStats={localStats}
            onlineStats={onlineStats}
            totalStats={totalStats}
          />
        )}

        {screen === 'play' && (
          <>
            {/* Local 2-Player Privacy Curtain */}
            {config.mode === 'local' && passCurtainReason ? (
              <div className="max-w-lg mx-auto my-6 p-6 sm:p-8 rounded-2xl bg-[#1C2129] border border-amber-400/35 text-center space-y-5">
                <div className="w-14 h-14 rounded-2xl bg-[#12151A] border border-white/10 flex items-center justify-center mx-auto">
                  <Shield className="w-7 h-7 text-amber-400" />
                </div>

                {lastCurtainShot && (
                  <div className="p-3.5 rounded-xl bg-[#12151A] border border-white/8 space-y-1">
                    <p className="text-xs text-gray-400">Az Önceki Atış</p>
                    <p className="text-base font-mono-tabular font-semibold text-amber-300">
                      {lastCurtainShot.coord} · {formatOutcomeLabel(lastCurtainShot)}
                    </p>
                  </div>
                )}

                <div className="space-y-1.5">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-gray-100">
                    {passCurtainReason === 'setup_p2'
                      ? 'Cihazı 2. Kaptana Verin'
                      : `Cihazı ${turn === '1' ? '1. Kaptana' : '2. Kaptana'} Verin`}
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-400 leading-relaxed">
                    {passCurtainReason === 'setup_p2'
                      ? '1. Kaptanın filosu gizlendi. 2. Kaptan hazır olduğunda gemilerini yerleştirebilir.'
                      : 'Haritalar gizlendi. Sıradaki kaptan cihazı aldıktan sonra devam edebilir.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPassCurtainReason(null);
                    setLastCurtainShot(null);
                  }}
                  className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 rounded-xl transition-colors cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>
                    {passCurtainReason === 'setup_p2'
                      ? '2. Kaptan Hazır · Filoyu Diz'
                      : `${turn === '1' ? '1. Kaptan' : '2. Kaptan'} Hazır · Devam Et`}
                  </span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 min-[560px]:short-landscape:grid-cols-[auto_minmax(250px,1fr)] desktop:grid-cols-[auto_minmax(340px,1fr)] gap-3 sm:gap-5 desktop:gap-6 items-start">
                {/* Main Board Column */}
                <div className="flex flex-col gap-2 sm:gap-2.5 w-full max-w-[min(100%,600px,calc(100dvh-235px))] md:max-w-[min(100%,600px,calc(100dvh-250px))] desktop:w-[min(58vw,660px,calc(100dvh-190px))] desktop:max-w-none min-[560px]:short-landscape:w-[min(45vw,calc(100dvh-116px))] min-[560px]:short-landscape:max-w-none md:short-landscape:w-[min(47vw,calc(100dvh-68px))] mx-auto min-[560px]:short-landscape:mx-0 desktop:mx-0">
                  <div className="desktop:hidden short-landscape:hidden">{renderFleetStatusCard()}</div>
                  <div className="hidden desktop:block">{renderPlayerBar(opponentSeat)}</div>

                  {/* Mobile / Compact View Switcher during active play */}
                  {!isInSetupPhase && (
                    <div className="desktop:hidden grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#1C2129] border border-white/8">
                      <button
                        type="button"
                        onClick={() => setBoardFocus('attack')}
                        className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                          boardFocus === 'attack'
                            ? 'bg-amber-400 text-[#12151A]'
                            : 'text-gray-400 hover:text-gray-200'
                        }`}
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>Rakip Suları</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBoardFocus('defense')}
                        className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                          boardFocus === 'defense'
                            ? 'bg-[#262C36] text-white'
                            : 'text-gray-400 hover:text-gray-200'
                        }`}
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>Benim Filom</span>
                      </button>
                    </div>
                  )}

                  <div className="relative">
                    {isInSetupPhase ? (
                      <BattleshipGrid
                        mode="setup"
                        ships={draftFleet}
                        shots={[]}
                        boardTheme={settings.boardTheme}
                        showCoordinates={settings.showCoordinates}
                        selectedShipId={selectedShipId}
                        placementDir={placementDir}
                        onPlaceShip={handlePlaceDraftShip}
                        onPickShip={handlePickDraftShip}
                      />
                    ) : boardFocus === 'attack' ? (
                      <BattleshipGrid
                        mode="attack"
                        ships={revealedEnemyFleet}
                        sunkShips={enemySunkShips}
                        shots={myAttackShots}
                        boardTheme={settings.boardTheme}
                        showCoordinates={settings.showCoordinates}
                        showLastShot={settings.showLastShot}
                        disabled={!isAttackInteractive}
                        pendingCoord={
                          config.mode === 'online' && onlineGame?.turn === humanSeat
                            ? onlineGame?.pendingShot || null
                            : null
                        }
                        hintCoord={hintCoord}
                        lastShotCoord={latestShots.lastMyShot?.coord ?? null}
                        onFireShot={commitShot}
                      />
                    ) : (
                      <BattleshipGrid
                        mode="defense"
                        ships={myOwnFleet}
                        shots={enemyIncomingShots}
                        boardTheme={settings.boardTheme}
                        showCoordinates={settings.showCoordinates}
                        showLastShot={settings.showLastShot}
                        disabled
                        lastShotCoord={latestShots.lastEnemyShot?.coord ?? null}
                      />
                    )}

                    <div className="short-landscape:hidden">{renderMatchStatusBanners('mt-3')}</div>
                  </div>

                  <div className="short-landscape:hidden">{renderPlayerBar(viewerSeat)}</div>

                  {renderQuickActionsGrid('grid lg:hidden short-landscape:hidden')}
                </div>

                {/* Side / Bottom Column */}
                <div className="flex flex-col gap-2.5 min-w-0 min-[560px]:short-landscape:max-h-[calc(100dvh-116px)] md:short-landscape:max-h-[calc(100dvh-68px)] min-[560px]:short-landscape:overflow-y-auto min-[560px]:short-landscape:pr-0.5">
                  <div className="hidden desktop:block">{renderFleetStatusCard()}</div>

                  {/* Desktop secondary mini-board (Defense Fleet when attacking, Attack Radar when inspecting defense) */}
                  {!isInSetupPhase && (
                    <div className="hidden desktop:block p-3 rounded-xl bg-[#1C2129] border border-white/8 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-gray-200 flex items-center gap-1.5">
                          {boardFocus === 'attack' ? (
                            <>
                              <Shield className="w-3.5 h-3.5 text-sky-400" />
                              <span>Benim Filom</span>
                            </>
                          ) : (
                            <>
                              <Crosshair className="w-3.5 h-3.5 text-amber-400" />
                              <span>Rakip Suları</span>
                            </>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setBoardFocus((f) => (f === 'attack' ? 'defense' : 'attack'))
                          }
                          className="text-xs font-medium text-amber-300 hover:text-amber-200 cursor-pointer"
                        >
                          Büyüt
                        </button>
                      </div>
                      <div className="max-w-[230px] mx-auto">
                        {boardFocus === 'attack' ? (
                          <BattleshipGrid
                            mode="defense"
                            ships={myOwnFleet}
                            shots={enemyIncomingShots}
                            boardTheme={settings.boardTheme}
                            showCoordinates={false}
                            showLastShot={settings.showLastShot}
                            disabled
                            lastShotCoord={latestShots.lastEnemyShot?.coord ?? null}
                          />
                        ) : (
                          <BattleshipGrid
                            mode="attack"
                            ships={revealedEnemyFleet}
                            sunkShips={enemySunkShips}
                            shots={myAttackShots}
                            boardTheme={settings.boardTheme}
                            showCoordinates={false}
                            showLastShot={settings.showLastShot}
                            disabled
                            lastShotCoord={latestShots.lastMyShot?.coord ?? null}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  <div className="hidden short-landscape:flex flex-col gap-2">
                    {renderFleetStatusCard()}
                    {renderPlayerBar(viewerSeat)}
                    {renderMatchStatusBanners('mt-0')}
                  </div>

                  {renderQuickActionsGrid('hidden short-landscape:grid lg:hidden')}

                  <aside className="flex flex-col bg-[#1C2129] border border-white/8 rounded-xl overflow-hidden desktop:min-h-[min(360px,calc(100dvh-340px))] short-landscape:min-h-0">
                    <div className="px-3.5 sm:px-5 py-3 border-b border-white/8 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h1 className="text-sm sm:text-base font-semibold text-gray-100 truncate">
                          {statusText}
                        </h1>
                        {settings.showWinChanceInHeader &&
                          winChance !== null &&
                          config.mode === 'bot' && (
                            <p className="text-xs font-mono-tabular text-gray-400 mt-0.5">
                              Tahmini şans: %{winChance}
                            </p>
                          )}
                      </div>

                      {!isInSetupPhase && (
                        <div className="flex items-center gap-1 p-1 bg-[#12151A] rounded-lg border border-white/6 shrink-0">
                          <button
                            type="button"
                            onClick={() => setActiveTab('moves')}
                            className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              activeTab === 'moves'
                                ? 'bg-[#262C36] text-white shadow-sm'
                                : 'text-gray-400 hover:text-gray-200'
                            }`}
                          >
                            Atışlar
                          </button>
                          {config.mode === 'online' && (
                            <button
                              type="button"
                              onClick={() => setActiveTab('chat')}
                              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                activeTab === 'chat'
                                  ? 'bg-[#262C36] text-white shadow-sm'
                                  : unreadChatCount > 0
                                    ? 'text-amber-300 hover:text-amber-200'
                                    : 'text-gray-400 hover:text-gray-200'
                              }`}
                            >
                              <span>
                                {unreadChatCount > 0 ? `Sohbet (${unreadChatCount})` : 'Sohbet'}
                              </span>
                              {unreadChatCount > 0 && (
                                <span
                                  aria-hidden="true"
                                  className="w-2 h-2 rounded-full bg-amber-400 shrink-0"
                                />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setActiveTab('details')}
                            className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              activeTab === 'details'
                                ? 'bg-[#262C36] text-white shadow-sm'
                                : 'text-gray-400 hover:text-gray-200'
                            }`}
                          >
                            Ayrıntılı Bilgi
                          </button>
                        </div>
                      )}
                    </div>

                    {isInSetupPhase ? (
                      renderSetupDockPanel()
                    ) : (
                      <>
                        {/* Desktop Action Toolbar */}
                        <div className="hidden lg:grid px-4 py-2.5 border-b border-white/8 grid-cols-5 gap-1.5">
                          {config.mode === 'online' ? (
                            <button
                              type="button"
                              onClick={handleOfferDraw}
                              disabled={
                                onlineGame?.status !== 'playing' ||
                                onlineGame?.drawOfferBy === humanSeat
                              }
                              className="min-h-[42px] flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-medium text-gray-300 hover:text-white hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                              title="Beraberlik teklif et"
                            >
                              <Handshake className="w-4 h-4" />
                              <span>Beraberlik</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleUndo}
                              disabled={shots.length === 0 || botThinking}
                              className="min-h-[42px] flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-medium text-gray-300 hover:text-white hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                              title="Son atışı geri al"
                            >
                              <RotateCcw className="w-4 h-4" />
                              <span>Geri Al</span>
                            </button>
                          )}

                          {config.mode === 'online' ? (
                            <button
                              type="button"
                              onClick={() => setFriendsOpen(true)}
                              className="min-h-[42px] flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-medium text-gray-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                              title="Arkadaşlar"
                            >
                              <Users className="w-4 h-4" />
                              <span>Arkadaşlar</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleHint}
                              disabled={
                                config.mode !== 'bot' ||
                                status !== 'PLAYING' ||
                                botThinking ||
                                turn !== humanSeat
                              }
                              className="min-h-[42px] flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-medium text-gray-300 hover:text-white hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                              title="Taktik hedef öner"
                            >
                              <Lightbulb className="w-4 h-4" />
                              <span>İpucu</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setBoardFocus((f) => (f === 'attack' ? 'defense' : 'attack'))
                            }
                            className="min-h-[42px] flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-medium text-gray-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                            title="Harita görünümünü değiştir"
                          >
                            <ArrowUpDown className="w-4 h-4" />
                            <span>{boardFocus === 'attack' ? 'Filom' : 'Rakip'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleResign}
                            disabled={
                              config.mode === 'online'
                                ? onlineGame?.status !== 'playing'
                                : status !== 'PLAYING'
                            }
                            className="min-h-[42px] flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-medium text-gray-300 hover:text-red-300 hover:bg-red-500/10 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                            title="Pes et"
                          >
                            <Flag className="w-4 h-4" />
                            <span>Pes Et</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setSettingsOpen(true)}
                            className="min-h-[42px] flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-xs font-medium text-gray-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                            title="Ayarlar"
                          >
                            <SlidersHorizontal className="w-4 h-4" />
                            <span>Ayarlar</span>
                          </button>
                        </div>

                        {activeTab === 'chat' && config.mode === 'online' && onlineGame && profile ? (
                          <OnlineChatPanel
                            game={onlineGame}
                            profile={profile}
                            messages={chatMessages}
                          />
                        ) : activeTab === 'moves' ? (
                          <>
                            <div className="px-5 py-2.5 border-b border-white/8 flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-semibold text-gray-400">
                                  Son Atışlar
                                </span>
                                {lastMoveTimeText && (
                                  <span className="text-[11px] font-mono-tabular text-gray-500 whitespace-nowrap">
                                    · {lastMoveTimeText}
                                  </span>
                                )}
                              </div>
                              {effectiveShots.length > 0 && (
                                <span className="text-xs font-mono-tabular text-gray-500 shrink-0">
                                  {effectiveShots.length}. atış
                                </span>
                              )}
                            </div>

                            <div className="flex-1 px-4 py-4 space-y-2.5">
                              {[
                                {
                                  seat: viewerSeat,
                                  label:
                                    config.mode === 'local'
                                      ? viewerSeat === '1'
                                        ? '1. Kaptan'
                                        : '2. Kaptan'
                                      : 'Sen',
                                  shot: latestShots.lastMyShot,
                                },
                                {
                                  seat: opponentSeat,
                                  label:
                                    config.mode === 'bot'
                                      ? 'Bilgisayar'
                                      : config.mode === 'local'
                                        ? opponentSeat === '1'
                                          ? '1. Kaptan'
                                          : '2. Kaptan'
                                        : getPlayerLabel(opponentSeat),
                                  shot: latestShots.lastEnemyShot,
                                },
                              ].map((row) => {
                                const isLatest = latestShots.mostRecentShooter === row.seat;
                                return (
                                  <div
                                    key={row.label}
                                    onClick={() => {
                                      if (row.shot) {
                                        setBoardFocus(
                                          row.seat === viewerSeat ? 'attack' : 'defense',
                                        );
                                        setHintCoord(row.shot.coord);
                                      }
                                    }}
                                    className={`min-h-[58px] px-4 py-3 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                                      row.shot ? 'cursor-pointer hover:border-white/20' : ''
                                    } ${
                                      isLatest && row.shot
                                        ? 'bg-amber-400/10 border-amber-400/35'
                                        : 'bg-[#12151A] border-white/8'
                                    }`}
                                  >
                                    <div className="flex items-center gap-3 min-w-0">
                                      <div className="w-8 h-8 rounded-lg bg-[#262C36] border border-white/10 flex items-center justify-center shrink-0">
                                        {row.seat === viewerSeat ? (
                                          <Crosshair className="w-4 h-4 text-amber-300" />
                                        ) : (
                                          <Shield className="w-4 h-4 text-sky-300" />
                                        )}
                                      </div>
                                      <div className="min-w-0">
                                        <p className="text-sm font-semibold text-gray-100 truncate">
                                          {row.label}
                                        </p>
                                        <p className="text-xs text-gray-400">
                                          {formatOutcomeLabel(row.shot)}
                                        </p>
                                      </div>
                                    </div>

                                    {row.shot ? (
                                      <span
                                        className={`font-mono-tabular text-base font-semibold shrink-0 ${
                                          row.shot.result === 'sunk'
                                            ? 'text-red-400'
                                            : row.shot.result === 'hit'
                                              ? 'text-amber-300'
                                              : 'text-slate-300'
                                        }`}
                                      >
                                        {row.shot.coord}
                                      </span>
                                    ) : (
                                      <span className="text-xs text-gray-500 shrink-0">—</span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            <div className="px-4 py-2.5 border-t border-white/8 bg-[#171B22] flex items-center justify-between gap-2">
                              <span className="text-xs font-mono-tabular text-gray-400">
                                İsabet: {getHitCount(effectiveShots, viewerSeat)} / {TOTAL_SHIP_CELLS}
                              </span>
                              <button
                                type="button"
                                onClick={() => setSettingsOpen(true)}
                                className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-gray-300 hover:text-white bg-white/5 hover:bg-white/10 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Ayarlar
                              </button>
                            </div>
                          </>
                        ) : (
                          <DetailedInfoPanel
                            myShots={myAttackShots}
                            enemyShots={enemyIncomingShots}
                            enemySunkIds={enemySunkIds}
                            mySunkIds={mySunkIds}
                            botDifficulty={config.botDifficulty}
                            allowTacticalHint={config.mode === 'bot'}
                            startedAtMs={gameStartedAtMs}
                            endedAtMs={gameEndedAtMs}
                            isGameOver={effectiveStatus === 'GAME_OVER'}
                            onHighlightCoord={(coord) => {
                              setBoardFocus('attack');
                              setHintCoord(coord);
                            }}
                          />
                        )}
                      </>
                    )}
                  </aside>

                  <div className="hidden short-landscape:flex desktop:flex items-center justify-center text-xs pt-0.5 pb-1 desktop:pb-0">
                    <button
                      type="button"
                      onClick={() => setShareOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C2129] hover:bg-[#262C36] border border-white/10 text-xs font-medium text-gray-100 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>Paylaş</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-3 desktop:hidden short-landscape:hidden flex items-center justify-center text-xs pb-1">
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C2129] hover:bg-[#262C36] border border-white/10 text-xs font-medium text-gray-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Paylaş</span>
              </button>
            </div>
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      {screen !== 'home' && (
        <nav
          aria-label="Ana gezinme"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 short-landscape:h-12 pb-[env(safe-area-inset-bottom)] bg-[#171B22]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-4"
        >
          <button
            type="button"
            onClick={() => navigateToScreen('home')}
            className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-gray-400 active:text-gray-200 transition-colors"
          >
            <Home className="w-5 h-5" />
            <span>Ana Sayfa</span>
          </button>

          <button
            type="button"
            onClick={() => navigateToScreen('games')}
            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
              screen === 'games' ? 'text-amber-300' : 'text-gray-400 active:text-gray-200'
            }`}
          >
            <div className="relative">
              <Gamepad2 className="w-5 h-5" />
              {myTurnGamesCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber-400"
                />
              )}
            </div>
            <span>Oyunlarım</span>
          </button>

          <button
            type="button"
            onClick={() => navigateToScreen('friends')}
            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
              screen === 'friends' ? 'text-amber-300' : 'text-gray-400 active:text-gray-200'
            }`}
          >
            <div className="relative">
              <Users className="w-5 h-5" />
              {pendingNotificationsCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber-400"
                />
              )}
            </div>
            <span>Arkadaşlar</span>
          </button>

          <button
            type="button"
            onClick={() => navigateToScreen('profile')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
              screen === 'profile' ? 'text-amber-300' : 'text-gray-400 active:text-gray-200'
            }`}
          >
            <UserIcon className="w-5 h-5" />
            <span>Profilim</span>
          </button>
        </nav>
      )}

      {shareOpen && (
        <div
          onClick={() => setShareOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-[#1C2129] border border-white/10 rounded-t-2xl sm:rounded-xl shadow-2xl p-5 space-y-3 max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2
                id="share-modal-title"
                className="font-display text-lg sm:text-xl font-semibold text-gray-100"
              >
                Uygulamayı Paylaş
              </h2>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                className="text-xs text-gray-400 hover:text-white px-2 py-1 rounded-md cursor-pointer"
              >
                Kapat
              </button>
            </div>

            <div className="space-y-2">
              <a
                href={whatsappShareHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShareOpen(false)}
                className="min-h-[46px] w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-sm font-medium text-emerald-300 transition-colors"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>WhatsApp&apos;ta Paylaş</span>
              </a>

              <button
                type="button"
                onClick={handleCopyAppLink}
                className="min-h-[46px] w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#12151A] hover:bg-[#262C36] border border-white/10 text-sm font-medium text-gray-200 transition-colors cursor-pointer"
              >
                {copiedAppLink ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Copy className="w-4 h-4 shrink-0" />
                )}
                <span>{copiedAppLink ? 'Bağlantı Kopyalandı' : 'Bağlantıyı Kopyala'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <NewGameModal
        open={newGameOpen}
        guestName={guestName}
        currentConfig={config}
        initialFriend={inviteFriendTarget}
        onClose={() => {
          setNewGameOpen(false);
          setInviteFriendTarget(null);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenFriends={() => setFriendsOpen(true)}
        onStartLocalOrBot={startNewGame}
        onEnterOnlineGame={enterOnlineGame}
      />

      <FriendsModal
        open={friendsOpen}
        guestName={guestName}
        onClose={() => setFriendsOpen(false)}
        onInviteFriend={(friend) => {
          setInviteFriendTarget(friend);
          setNewGameOpen(true);
        }}
        onJoinedGame={(gameId) => {
          if (profile) {
            void joinOnlineRoom(gameId, profile)
              .then((g) => enterOnlineGame(g.id, g.timeControl))
              .catch(() => {});
          }
        }}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        defaultGuestName={guestName}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onChange={handleSettingsChange}
        onOpenInfo={(topic) => setInfoTopic(topic)}
        onClose={() => setSettingsOpen(false)}
      />

      <InfoModal topic={infoTopic} onClose={() => setInfoTopic(null)} />
      <InviteToast
        currentOnlineGameId={onlineGameId}
        hasBottomNav={screen !== 'home'}
        onJoinedGame={(gameId) => {
          if (profile) {
            void joinOnlineRoom(gameId, profile)
              .then((g) => enterOnlineGame(g.id, g.timeControl))
              .catch(() => {});
          }
        }}
        onOpenFriends={() => setFriendsOpen(true)}
      />
      <OfflineIndicator />
    </div>
  );
}

export default App;
