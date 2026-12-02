import { PlacedShip, PlayerSeat, ShotRecord } from '../engine/battleship';

export type TimeControlOption = 'untimed' | '180+2' | '300+0' | '600+0';

export interface LocalGameResult {
  winner: PlayerSeat | 'draw';
  title: string;
  reason: string;
}

export type LocalGamePhase = 'SETUP_P1' | 'SETUP_P2' | 'PLAYING' | 'GAME_OVER';

export interface LocalGameSlot {
  id: string;
  mode: 'bot' | 'local';
  humanSeat: PlayerSeat;
  botDifficulty: number;
  timeControl: TimeControlOption;
  phase: LocalGamePhase;
  turn: PlayerSeat;
  p1Fleet: PlacedShip[];
  p2Fleet: PlacedShip[];
  shots: ShotRecord[];
  p1TimeMs: number;
  p2TimeMs: number;
  status: 'PLAYING' | 'GAME_OVER';
  result: LocalGameResult | null;
  countedInStats?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PlayerStatsSummary {
  played: number;
  wins: number;
  draws: number;
  losses: number;
}
