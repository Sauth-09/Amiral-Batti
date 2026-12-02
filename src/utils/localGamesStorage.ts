import { parseShots, PlacedShip, PlayerSeat, ShotRecord } from '../engine/battleship';
import { LocalGameSlot, PlayerStatsSummary } from '../types/localGames';
import { OnlineGameDoc } from '../types/online';
import { getDifficultyLabel } from './difficulty';

const GAMES_STORAGE_KEY = 'amiralbatti_local_games_v1';
const STATS_STORAGE_KEY = 'amiralbatti_local_stats_v1';
const GUEST_NAME_KEY = 'amiralbatti_guest_display_name_v1';
const MAX_LOCAL_SLOTS = 20;

export const EMPTY_STATS: PlayerStatsSummary = {
  played: 0,
  wins: 0,
  draws: 0,
  losses: 0,
};

function hasStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function createLocalGameId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `loc_${Date.now().toString(36)}_${rand}`;
}

export function loadLocalGames(): LocalGameSlot[] {
  if (!hasStorage()) return [];
  try {
    const raw = window.localStorage.getItem(GAMES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as LocalGameSlot[])
      .filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          Array.isArray(item.shots) &&
          Array.isArray(item.p1Fleet) &&
          Array.isArray(item.p2Fleet),
      )
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
}

function persistLocalGames(slots: LocalGameSlot[]): LocalGameSlot[] {
  const sorted = [...slots].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'PLAYING' ? -1 : 1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
  const trimmed = sorted.slice(0, MAX_LOCAL_SLOTS);
  if (hasStorage()) {
    try {
      window.localStorage.setItem(GAMES_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore storage quota errors
    }
  }
  return trimmed;
}

export function upsertLocalGame(slot: LocalGameSlot): LocalGameSlot[] {
  const existing = loadLocalGames();
  const idx = existing.findIndex((g) => g.id === slot.id);
  const next =
    idx >= 0
      ? existing.map((g, i) => (i === idx ? slot : g))
      : [slot, ...existing];
  return persistLocalGames(next);
}

export function deleteLocalGame(gameId: string): LocalGameSlot[] {
  const existing = loadLocalGames();
  return persistLocalGames(existing.filter((g) => g.id !== gameId));
}

export function loadLocalStats(): PlayerStatsSummary {
  if (!hasStorage()) return { ...EMPTY_STATS };
  try {
    const raw = window.localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return { ...EMPTY_STATS };
    const parsed = JSON.parse(raw) as Partial<PlayerStatsSummary>;
    return {
      played: Number.isFinite(parsed.played) ? Math.max(0, Number(parsed.played)) : 0,
      wins: Number.isFinite(parsed.wins) ? Math.max(0, Number(parsed.wins)) : 0,
      draws: Number.isFinite(parsed.draws) ? Math.max(0, Number(parsed.draws)) : 0,
      losses: Number.isFinite(parsed.losses) ? Math.max(0, Number(parsed.losses)) : 0,
    };
  } catch {
    return { ...EMPTY_STATS };
  }
}

export function recordLocalBotResult(slot: LocalGameSlot): {
  stats: PlayerStatsSummary;
  updatedSlot: LocalGameSlot;
} {
  const current = loadLocalStats();
  if (slot.mode !== 'bot' || slot.status !== 'GAME_OVER' || !slot.result || slot.countedInStats) {
    return { stats: current, updatedSlot: slot };
  }

  const next: PlayerStatsSummary = {
    played: current.played + 1,
    wins: current.wins + (slot.result.winner === slot.humanSeat ? 1 : 0),
    draws: current.draws + (slot.result.winner === 'draw' ? 1 : 0),
    losses:
      current.losses +
      (slot.result.winner !== 'draw' && slot.result.winner !== slot.humanSeat ? 1 : 0),
  };

  if (hasStorage()) {
    try {
      window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  const updatedSlot: LocalGameSlot = { ...slot, countedInStats: true };
  upsertLocalGame(updatedSlot);
  return { stats: next, updatedSlot };
}

export function loadGuestDisplayName(): string {
  if (!hasStorage()) return 'Misafir Kaptan';
  try {
    const raw = window.localStorage.getItem(GUEST_NAME_KEY);
    const trimmed = raw?.trim() || '';
    return trimmed.length >= 1 ? trimmed.slice(0, 60) : 'Misafir Kaptan';
  } catch {
    return 'Misafir Kaptan';
  }
}

export function saveGuestDisplayName(name: string): string {
  const clean = name.trim().slice(0, 60) || 'Misafir Kaptan';
  if (hasStorage()) {
    try {
      window.localStorage.setItem(GUEST_NAME_KEY, clean);
    } catch {
      // ignore
    }
  }
  return clean;
}

export function computeOnlineStats(games: OnlineGameDoc[], uid: string | null): PlayerStatsSummary {
  if (!uid) return { ...EMPTY_STATS };
  const stats: PlayerStatsSummary = { ...EMPTY_STATS };
  for (const g of games) {
    if (g.status !== 'finished' || !g.winner) continue;
    const isP1 = g.p1Uid === uid;
    const isP2 = g.p2Uid === uid;
    if (!isP1 && !isP2) continue;
    stats.played += 1;
    if (g.winner === 'draw') {
      stats.draws += 1;
    } else if ((isP1 && g.winner === '1') || (isP2 && g.winner === '2')) {
      stats.wins += 1;
    } else {
      stats.losses += 1;
    }
  }
  return stats;
}

export function mergeStats(a: PlayerStatsSummary, b: PlayerStatsSummary): PlayerStatsSummary {
  return {
    played: a.played + b.played,
    wins: a.wins + b.wins,
    draws: a.draws + b.draws,
    losses: a.losses + b.losses,
  };
}

export function isMyTurnInLocalSlot(slot: LocalGameSlot): boolean {
  if (slot.status !== 'PLAYING') return false;
  if (slot.mode === 'local') return true;
  if (slot.phase === 'SETUP_P1' || slot.phase === 'SETUP_P2') return true;
  return slot.turn === slot.humanSeat;
}

export function isMyTurnInOnlineGame(game: OnlineGameDoc, uid: string | null): boolean {
  if (!uid || game.status === 'finished' || game.status === 'waiting') return false;
  if (game.status === 'setup') {
    if (game.p1Uid === uid && !game.p1Ready) return true;
    if (game.p2Uid === uid && !game.p2Ready) return true;
    return false;
  }
  if (game.turn === '1') return game.p1Uid === uid;
  return game.p2Uid === uid;
}

export interface UnifiedGameCardItem {
  key: string;
  source: 'local' | 'online';
  mode: 'bot' | 'local' | 'online';
  title: string;
  subtitle: string;
  statusLabel: string;
  isMyTurn: boolean;
  isWaitingOpponent: boolean;
  shots: ShotRecord[];
  fleet: PlacedShip[];
  shotCount: number;
  updatedAtMs: number;
  localSlot?: LocalGameSlot;
  onlineGame?: OnlineGameDoc;
}

export function buildUnifiedActiveGames(
  localSlots: LocalGameSlot[],
  onlineGames: OnlineGameDoc[],
  uid: string | null,
): UnifiedGameCardItem[] {
  const items: UnifiedGameCardItem[] = [];

  for (const slot of localSlots) {
    if (slot.status !== 'PLAYING') continue;
    const myTurn = isMyTurnInLocalSlot(slot);
    const diffLabel = getDifficultyLabel(slot.botDifficulty);
    const title = slot.mode === 'bot' ? `Bilgisayar · ${diffLabel}` : 'Aynı Ekran (2 Kişilik)';
    const phaseLabel =
      slot.phase === 'SETUP_P1' || slot.phase === 'SETUP_P2'
        ? 'Filo Yerleşimi'
        : slot.mode === 'bot'
          ? slot.humanSeat === '1'
            ? '1. Kaptan sensin'
            : '2. Kaptan sensin'
          : slot.turn === '1'
            ? 'Sıra 1. Kaptanda'
            : 'Sıra 2. Kaptanda';

    const myShots =
      slot.mode === 'bot'
        ? slot.shots.filter((s) => s.shooter === slot.humanSeat)
        : slot.shots.filter((s) => s.shooter === slot.turn);

    items.push({
      key: `local:${slot.id}`,
      source: 'local',
      mode: slot.mode,
      title,
      subtitle: `${phaseLabel} · ${slot.shots.length} atış`,
      statusLabel:
        slot.phase === 'SETUP_P1' || slot.phase === 'SETUP_P2'
          ? 'Filo Diziliyor'
          : slot.mode === 'local'
            ? slot.turn === '1'
              ? '1. Kaptan Sırada'
              : '2. Kaptan Sırada'
            : myTurn
              ? 'Sıra Sende'
              : 'Bilgisayar Bekleniyor',
      isMyTurn: myTurn,
      isWaitingOpponent: false,
      shots: myShots,
      fleet: slot.mode === 'bot' ? (slot.humanSeat === '1' ? slot.p1Fleet : slot.p2Fleet) : [],
      shotCount: slot.shots.length,
      updatedAtMs: slot.updatedAt || slot.createdAt || 0,
      localSlot: slot,
    });
  }

  for (const game of onlineGames) {
    if (game.status === 'finished') continue;
    const amP1 = Boolean(uid && game.p1Uid === uid);
    const mySeat: PlayerSeat = amP1 ? '1' : '2';
    const opponentName = amP1
      ? game.p2Name || 'Rakip bekleniyor...'
      : game.p1Name || 'Rakip bekleniyor...';
    const isWaiting = game.status === 'waiting';
    const isSetup = game.status === 'setup';
    const myTurn = isMyTurnInOnlineGame(game, uid);
    const parsedShots = parseShots(game.shots || []);
    const myShots = parsedShots.filter((s) => s.shooter === mySeat);

    const statusLabel = isWaiting
      ? 'Rakip Katılımı Bekleniyor'
      : isSetup
        ? myTurn
          ? 'Filonu Yerleştir'
          : 'Rakip Filosunu Diziyor'
        : myTurn
          ? 'Sıra Sende'
          : 'Rakip Bekleniyor';

    items.push({
      key: `online:${game.id}`,
      source: 'online',
      mode: 'online',
      title: isWaiting ? `Online Oda (${game.id})` : opponentName,
      subtitle: `${amP1 ? '1. Kaptan sensin' : '2. Kaptan sensin'} · ${game.shots.length} atış`,
      statusLabel,
      isMyTurn: myTurn,
      isWaitingOpponent: isWaiting,
      shots: myShots,
      fleet: [],
      shotCount: game.shots.length,
      updatedAtMs: game.updatedAt?.toMillis() ?? game.createdAt?.toMillis() ?? 0,
      onlineGame: game,
    });
  }

  items.sort((a, b) => {
    if (a.isMyTurn !== b.isMyTurn) return a.isMyTurn ? -1 : 1;
    if (a.isWaitingOpponent !== b.isWaitingOpponent) return a.isWaitingOpponent ? 1 : -1;
    return b.updatedAtMs - a.updatedAtMs;
  });

  return items;
}
