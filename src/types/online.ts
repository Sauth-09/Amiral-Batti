import { Timestamp } from 'firebase/firestore';
import { PlayerSeat } from '../engine/battleship';
import { TimeControlOption } from '../types/localGames';

export interface PublicProfile {
  uid: string;
  displayName: string;
  photoUrl: string;
  friendCode: string;
  isOnline: boolean;
  lastSeenAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface FriendEntry {
  friendUid: string;
  displayName: string;
  photoUrl: string;
  friendCode: string;
  requestId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface FriendRequestDoc {
  id: string;
  fromUid: string;
  fromName: string;
  fromPhoto: string;
  fromCode: string;
  toUid: string;
  toName: string;
  toCode: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface GameInviteDoc {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  gameId: string;
  timeControl: TimeControlOption;
  hostColorPreference: PlayerSeat | 'random';
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface OnlineGameDoc {
  id: string;
  hostUid: string;
  p1Uid: string;
  p1Name: string;
  p2Uid: string;
  p2Name: string;
  invitedUid: string;
  status: 'waiting' | 'setup' | 'playing' | 'finished';
  p1Ready: boolean;
  p2Ready: boolean;
  turn: PlayerSeat;
  pendingShot: string;
  shots: string[];
  p1SunkShips: string[];
  p2SunkShips: string[];
  timeControl: TimeControlOption;
  p1TimeMs: number;
  p2TimeMs: number;
  lastMoveAt: Timestamp | null;
  drawOfferBy: '' | PlayerSeat;
  winner: '' | PlayerSeat | 'draw';
  endReason: string;
  rematchRequestedBy: '' | PlayerSeat;
  rematchGameId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ShipBoardDoc {
  uid: string;
  ships: string[];
  createdAt: Timestamp | null;
}

export interface GameMessageDoc {
  id: string;
  senderUid: string;
  senderName: string;
  p1Uid: string;
  p2Uid: string;
  text: string;
  isPreset: boolean;
  createdAt: Timestamp | null;
}

export function isProfileOnline(profile: PublicProfile | null | undefined): boolean {
  if (!profile || !profile.isOnline || !profile.lastSeenAt) return false;
  const ageMs = Date.now() - profile.lastSeenAt.toMillis();
  return ageMs <= 120_000;
}
