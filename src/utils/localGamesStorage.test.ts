import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUnifiedActiveGames,
  computeOnlineStats,
  mergeStats,
} from './localGamesStorage';
import { LocalGameSlot } from '../types/localGames';
import { OnlineGameDoc } from '../types/online';

test('computeOnlineStats counts wins, draws, losses and ignores cancelled waiting rooms', () => {
  const games: OnlineGameDoc[] = [
    {
      id: 'g1',
      hostUid: 'u1',
      p1Uid: 'u1',
      p1Name: 'Ali',
      p2Uid: 'u2',
      p2Name: 'Veli',
      invitedUid: '',
      status: 'finished',
      p1Ready: true,
      p2Ready: true,
      turn: '1',
      pendingShot: '',
      shots: [],
      p1SunkShips: ['carrier', 'battleship', 'cruiser', 'submarine', 'destroyer'],
      p2SunkShips: [],
      timeControl: 'untimed',
      p1TimeMs: 0,
      p2TimeMs: 0,
      lastMoveAt: null,
      drawOfferBy: '',
      winner: '1',
      endReason: 'Tüm Filo Batırıldı',
      rematchRequestedBy: '',
      rematchGameId: '',
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 'g2',
      hostUid: 'u2',
      p1Uid: 'u2',
      p1Name: 'Veli',
      p2Uid: 'u1',
      p2Name: 'Ali',
      invitedUid: '',
      status: 'finished',
      p1Ready: true,
      p2Ready: true,
      turn: '1',
      pendingShot: '',
      shots: [],
      p1SunkShips: [],
      p2SunkShips: [],
      timeControl: 'untimed',
      p1TimeMs: 0,
      p2TimeMs: 0,
      lastMoveAt: null,
      drawOfferBy: '',
      winner: 'draw',
      endReason: 'Anlaşmalı Beraberlik',
      rematchRequestedBy: '',
      rematchGameId: '',
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 'g3',
      hostUid: 'u1',
      p1Uid: 'u1',
      p1Name: 'Ali',
      p2Uid: '',
      p2Name: '',
      invitedUid: '',
      status: 'finished',
      p1Ready: false,
      p2Ready: false,
      turn: '1',
      pendingShot: '',
      shots: [],
      p1SunkShips: [],
      p2SunkShips: [],
      timeControl: 'untimed',
      p1TimeMs: 0,
      p2TimeMs: 0,
      lastMoveAt: null,
      drawOfferBy: '',
      winner: '',
      endReason: 'Oda İptal Edildi',
      rematchRequestedBy: '',
      rematchGameId: '',
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 'g4',
      hostUid: 'u2',
      p1Uid: 'u2',
      p1Name: 'Veli',
      p2Uid: 'u1',
      p2Name: 'Ali',
      invitedUid: '',
      status: 'finished',
      p1Ready: true,
      p2Ready: true,
      turn: '1',
      pendingShot: '',
      shots: [],
      p1SunkShips: [],
      p2SunkShips: [],
      timeControl: 'untimed',
      p1TimeMs: 0,
      p2TimeMs: 0,
      lastMoveAt: null,
      drawOfferBy: '',
      winner: '1',
      endReason: 'Çekilme',
      rematchRequestedBy: '',
      rematchGameId: '',
      createdAt: null,
      updatedAt: null,
    },
  ];

  const online = computeOnlineStats(games, 'u1');
  assert.deepEqual(online, { played: 3, wins: 1, draws: 1, losses: 1 });

  const combined = mergeStats({ played: 2, wins: 2, draws: 0, losses: 0 }, online);
  assert.deepEqual(combined, { played: 5, wins: 3, draws: 1, losses: 1 });
});

test('buildUnifiedActiveGames prioritizes games where it is the user turn across local and online', () => {
  const localSlots: LocalGameSlot[] = [
    {
      id: 'loc1',
      mode: 'bot',
      humanSeat: '1',
      botDifficulty: 1500,
      timeControl: 'untimed',
      phase: 'PLAYING',
      turn: '2', // bot turn, not human turn
      p1Fleet: [],
      p2Fleet: [],
      shots: [],
      p1TimeMs: 0,
      p2TimeMs: 0,
      status: 'PLAYING',
      result: null,
      createdAt: 100,
      updatedAt: 500,
    },
    {
      id: 'loc2',
      mode: 'bot',
      humanSeat: '1',
      botDifficulty: 1100,
      timeControl: 'untimed',
      phase: 'PLAYING',
      turn: '1', // human turn!
      p1Fleet: [],
      p2Fleet: [],
      shots: [],
      p1TimeMs: 0,
      p2TimeMs: 0,
      status: 'PLAYING',
      result: null,
      createdAt: 100,
      updatedAt: 200,
    },
  ];

  const onlineGames: OnlineGameDoc[] = [
    {
      id: 'room1',
      hostUid: 'u2',
      p1Uid: 'u2',
      p1Name: 'Zeynep',
      p2Uid: 'u1',
      p2Name: 'Ali',
      invitedUid: '',
      status: 'playing',
      p1Ready: true,
      p2Ready: true,
      turn: '2', // u1 is p2 -> u1's turn!
      pendingShot: '',
      shots: ['1:A1:miss'],
      p1SunkShips: [],
      p2SunkShips: [],
      timeControl: 'untimed',
      p1TimeMs: 0,
      p2TimeMs: 0,
      lastMoveAt: null,
      drawOfferBy: '',
      winner: '',
      endReason: '',
      rematchRequestedBy: '',
      rematchGameId: '',
      createdAt: null,
      updatedAt: null,
    },
  ];

  const list = buildUnifiedActiveGames(localSlots, onlineGames, 'u1');
  assert.equal(list.length, 3);
  assert.equal(list[0].isMyTurn, true);
  assert.equal(list[1].isMyTurn, true);
  assert.equal(list[2].isMyTurn, false);
  assert.equal(list[2].key, 'local:loc1');
});
