import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  getSunkShipIds,
  isFleetDestroyed,
  isValidCoord,
  parseFleet,
  parseShots,
  PlacedShip,
  PlayerSeat,
  resolveShotOnFleet,
  serializeFleet,
  serializeShot,
  validateFleet,
} from '../engine/battleship';
import { TimeControlOption } from '../types/localGames';
import {
  FriendEntry,
  FriendRequestDoc,
  GameInviteDoc,
  OnlineGameDoc,
  PublicProfile,
  ShipBoardDoc,
} from '../types/online';

export type SeatPreference = PlayerSeat | 'random';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COLLECTION_GAMES = 'battleshipGames';

function generateRandomCode(length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
  }
  return out;
}

export function sanitizeDisplayName(name: string | null | undefined, email?: string | null): string {
  const raw = (name || email?.split('@')[0] || 'Oyuncu').trim();
  const sliced = raw.slice(0, 60);
  return sliced.length >= 1 ? sliced : 'Oyuncu';
}

export function sanitizePhotoUrl(url: string | null | undefined): string {
  const raw = (url || '').trim();
  return raw.slice(0, 500);
}

export function parseTimeControlMs(tc: TimeControlOption): { initialMs: number; incrementMs: number } {
  if (tc === 'untimed') return { initialMs: 0, incrementMs: 0 };
  const [baseSec, incSec] = tc.split('+').map(Number);
  return { initialMs: baseSec * 1000, incrementMs: incSec * 1000 };
}

export async function ensureUserProfile(user: User, preferredName?: string): Promise<PublicProfile> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const publicPath = `publicProfiles/${uid}`;
  const displayName = sanitizeDisplayName(preferredName || user.displayName, user.email);
  const photoUrl = sanitizePhotoUrl(user.photoURL);
  const email = (user.email || '').trim().slice(0, 200);

  let existingPrivate: Record<string, unknown> | null = null;
  let existingPublic: PublicProfile | null = null;

  try {
    const [privSnap, pubSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDoc(doc(db, 'publicProfiles', uid)),
    ]);
    if (privSnap.exists()) existingPrivate = privSnap.data();
    if (pubSnap.exists()) existingPublic = pubSnap.data() as PublicProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, publicPath);
  }

  if (existingPrivate && existingPublic) {
    const resolvedDisplayName = existingPublic.displayName?.trim()
      ? existingPublic.displayName.trim().slice(0, 60)
      : displayName;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'publicProfiles', uid), {
        displayName: resolvedDisplayName,
        photoUrl,
        isOnline: true,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (existingPrivate.email !== email) {
        batch.update(doc(db, 'users', uid), {
          email,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, publicPath);
    }

    return {
      ...existingPublic,
      displayName: resolvedDisplayName,
      photoUrl,
      isOnline: true,
    };
  }

  let assignedCode = (existingPrivate?.friendCode as string | undefined) || '';
  if (!assignedCode) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = generateRandomCode(6);
      try {
        const snap = await getDoc(doc(db, 'friendCodes', candidate));
        if (!snap.exists()) {
          assignedCode = candidate;
          break;
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `friendCodes/${candidate}`);
      }
    }
    if (!assignedCode) {
      assignedCode = generateRandomCode(6);
    }
  }

  try {
    const batch = writeBatch(db);
    if (!existingPrivate) {
      batch.set(doc(db, 'users', uid), {
        uid,
        email,
        friendCode: assignedCode,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (!existingPublic) {
      batch.set(doc(db, 'publicProfiles', uid), {
        uid,
        displayName,
        photoUrl,
        friendCode: assignedCode,
        isOnline: true,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'friendCodes', assignedCode), {
      code: assignedCode,
      uid,
      displayName,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  return {
    uid,
    displayName,
    photoUrl,
    friendCode: assignedCode,
    isOnline: true,
    lastSeenAt: null,
    updatedAt: null,
  };
}

export async function updatePresence(profile: PublicProfile, isOnline: boolean): Promise<void> {
  const path = `publicProfiles/${profile.uid}`;
  try {
    await updateDoc(doc(db, 'publicProfiles', profile.uid), {
      displayName: profile.displayName.slice(0, 60),
      photoUrl: profile.photoUrl.slice(0, 500),
      isOnline,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProfileDisplayName(
  profile: PublicProfile,
  rawName: string,
): Promise<string> {
  const clean = rawName.trim();
  if (clean.length < 1) {
    throw new Error('Lütfen en az 1 karakterlik bir görünen ad girin.');
  }
  if (clean.length > 60) {
    throw new Error('Görünen ad en fazla 60 karakter olabilir.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'publicProfiles', profile.uid), {
    displayName: clean,
    isOnline: true,
    lastSeenAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  if (/^[A-Z2-9]{6}$/.test(profile.friendCode)) {
    batch.update(doc(db, 'friendCodes', profile.friendCode), {
      displayName: clean,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${profile.uid}`);
  }

  return clean;
}

export async function sendFriendRequestByCode(
  myProfile: PublicProfile,
  rawCode: string,
): Promise<string> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) {
    throw new Error('Lütfen 6 haneli geçerli bir arkadaş kodu girin.');
  }

  if (code === myProfile.friendCode) {
    throw new Error('Kendi arkadaş kodunuzu ekleyemezsiniz.');
  }

  let lookupSnap;
  try {
    lookupSnap = await getDoc(doc(db, 'friendCodes', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `friendCodes/${code}`);
  }

  if (!lookupSnap.exists()) {
    throw new Error('Bu arkadaş koduna sahip bir oyuncu bulunamadı.');
  }

  const targetUid = lookupSnap.data().uid as string;
  if (targetUid === myProfile.uid) {
    throw new Error('Kendi arkadaş kodunuzu ekleyemezsiniz.');
  }

  let alreadyFriendSnap;
  try {
    alreadyFriendSnap = await getDoc(doc(db, 'users', myProfile.uid, 'friends', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${myProfile.uid}/friends/${targetUid}`);
  }
  if (alreadyFriendSnap.exists()) {
    throw new Error('Bu oyuncu zaten arkadaş listenizde.');
  }

  try {
    const qOut = query(collection(db, 'friendRequests'), where('fromUid', '==', myProfile.uid));
    const qIn = query(collection(db, 'friendRequests'), where('toUid', '==', myProfile.uid));
    const [outSnap, inSnap] = await Promise.all([getDocs(qOut), getDocs(qIn)]);
    const hasOutPending = outSnap.docs.some((d) => {
      const data = d.data();
      return data.toUid === targetUid && data.status === 'pending';
    });
    const hasInPending = inSnap.docs.some((d) => {
      const data = d.data();
      return data.fromUid === targetUid && data.status === 'pending';
    });
    if (hasOutPending) {
      throw new Error('Bu oyuncuya zaten arkadaşlık isteği gönderdiniz.');
    }
    if (hasInPending) {
      throw new Error('Bu oyuncudan zaten bekleyen bir arkadaşlık isteğiniz var.');
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('zaten')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.LIST, 'friendRequests');
  }

  let targetProfileSnap;
  try {
    targetProfileSnap = await getDoc(doc(db, 'publicProfiles', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `publicProfiles/${targetUid}`);
  }
  if (!targetProfileSnap.exists()) {
    throw new Error('Oyuncu profili bulunamadı.');
  }
  const targetProfile = targetProfileSnap.data() as PublicProfile;

  const reqRef = doc(collection(db, 'friendRequests'));
  try {
    await writeBatch(db)
      .set(reqRef, {
        fromUid: myProfile.uid,
        fromName: myProfile.displayName.slice(0, 60),
        fromPhoto: myProfile.photoUrl.slice(0, 500),
        fromCode: myProfile.friendCode,
        toUid: targetUid,
        toName: sanitizeDisplayName(targetProfile.displayName),
        toCode: targetProfile.friendCode,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      .commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `friendRequests/${reqRef.id}`);
  }

  return sanitizeDisplayName(targetProfile.displayName);
}

export async function acceptFriendRequest(
  myProfile: PublicProfile,
  req: FriendRequestDoc,
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'friendRequests', req.id), {
    status: 'accepted',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', myProfile.uid, 'friends', req.fromUid), {
    friendUid: req.fromUid,
    displayName: req.fromName.slice(0, 60),
    photoUrl: req.fromPhoto.slice(0, 500),
    friendCode: req.fromCode,
    requestId: req.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', req.fromUid, 'friends', myProfile.uid), {
    friendUid: myProfile.uid,
    displayName: myProfile.displayName.slice(0, 60),
    photoUrl: myProfile.photoUrl.slice(0, 500),
    friendCode: myProfile.friendCode,
    requestId: req.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `friendRequests/${req.id}`);
  }
}

export async function declineFriendRequest(requestId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'friendRequests', requestId), {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `friendRequests/${requestId}`);
  }
}

export async function removeFriend(myUid: string, friendUid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', myUid, 'friends', friendUid));
  batch.delete(doc(db, 'users', friendUid, 'friends', myUid));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${myUid}/friends/${friendUid}`);
  }
}

export async function createOnlineRoom(params: {
  hostProfile: PublicProfile;
  seatPref: SeatPreference;
  timeControl: TimeControlOption;
  invitedFriend?: FriendEntry | null;
}): Promise<string> {
  const { hostProfile, seatPref, timeControl, invitedFriend } = params;
  const gameId = generateRandomCode(8);
  const resolvedSeat: PlayerSeat =
    seatPref === 'random' ? (Math.random() < 0.5 ? '1' : '2') : seatPref;
  const { initialMs } = parseTimeControlMs(timeControl);

  const batch = writeBatch(db);
  batch.set(doc(db, COLLECTION_GAMES, gameId), {
    hostUid: hostProfile.uid,
    p1Uid: resolvedSeat === '1' ? hostProfile.uid : '',
    p1Name: resolvedSeat === '1' ? hostProfile.displayName.slice(0, 60) : '',
    p2Uid: resolvedSeat === '2' ? hostProfile.uid : '',
    p2Name: resolvedSeat === '2' ? hostProfile.displayName.slice(0, 60) : '',
    invitedUid: invitedFriend ? invitedFriend.friendUid : '',
    status: 'waiting',
    p1Ready: false,
    p2Ready: false,
    turn: '1',
    pendingShot: '',
    shots: [],
    p1SunkShips: [],
    p2SunkShips: [],
    timeControl,
    p1TimeMs: initialMs,
    p2TimeMs: initialMs,
    lastMoveAt: serverTimestamp(),
    drawOfferBy: '',
    winner: '',
    endReason: '',
    rematchRequestedBy: '',
    rematchGameId: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (invitedFriend) {
    const inviteRef = doc(collection(db, 'gameInvites'));
    batch.set(inviteRef, {
      fromUid: hostProfile.uid,
      fromName: hostProfile.displayName.slice(0, 60),
      toUid: invitedFriend.friendUid,
      toName: invitedFriend.displayName.slice(0, 60),
      gameId,
      timeControl,
      hostColorPreference: seatPref,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COLLECTION_GAMES}/${gameId}`);
  }

  return gameId;
}

export async function joinOnlineRoom(gameId: string, myProfile: PublicProfile): Promise<OnlineGameDoc> {
  const cleanId = gameId.trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(cleanId)) {
    throw new Error('Geçersiz oda kodu.');
  }

  const gameRef = doc(db, COLLECTION_GAMES, cleanId);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) {
        throw new Error('Oyun odası bulunamadı.');
      }
      const data = snap.data() as Omit<OnlineGameDoc, 'id'>;

      if (data.p1Uid === myProfile.uid || data.p2Uid === myProfile.uid) {
        return { id: snap.id, ...data };
      }

      if (data.status !== 'waiting') {
        throw new Error('Bu maç odası dolmuş veya sona ermiş.');
      }

      if (data.invitedUid && data.invitedUid !== myProfile.uid) {
        throw new Error('Bu oda yalnızca davet edilen oyuncuya özel.');
      }

      if (data.p1Uid === '') {
        tx.update(gameRef, {
          p1Uid: myProfile.uid,
          p1Name: myProfile.displayName.slice(0, 60),
          status: 'setup',
          lastMoveAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return {
          id: snap.id,
          ...data,
          p1Uid: myProfile.uid,
          p1Name: myProfile.displayName.slice(0, 60),
          status: 'setup',
        };
      }

      if (data.p2Uid === '') {
        tx.update(gameRef, {
          p2Uid: myProfile.uid,
          p2Name: myProfile.displayName.slice(0, 60),
          status: 'setup',
          lastMoveAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return {
          id: snap.id,
          ...data,
          p2Uid: myProfile.uid,
          p2Name: myProfile.displayName.slice(0, 60),
          status: 'setup',
        };
      }

      throw new Error('Bu oyun odasında boş koltuk yok.');
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('oda') ||
        error.message.includes('koltuk') ||
        error.message.includes('özel'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_GAMES}/${cleanId}`);
  }
}

export async function acceptGameInvite(
  invite: GameInviteDoc,
  myProfile: PublicProfile,
): Promise<string> {
  await joinOnlineRoom(invite.gameId, myProfile);
  try {
    await updateDoc(doc(db, 'gameInvites', invite.id), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `gameInvites/${invite.id}`);
  }
  return invite.gameId;
}

export async function declineGameInvite(inviteId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'gameInvites', inviteId), {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `gameInvites/${inviteId}`);
  }
}

export async function cancelWaitingRoom(gameId: string): Promise<void> {
  const gameRef = doc(db, COLLECTION_GAMES, gameId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return;
      const data = snap.data() as Omit<OnlineGameDoc, 'id'>;
      if (data.status !== 'waiting' && data.status !== 'setup') return;
      tx.update(gameRef, {
        status: 'finished',
        winner: '',
        endReason: 'Oda İptal Edildi',
        drawOfferBy: '',
        pendingShot: '',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_GAMES}/${gameId}`);
  }
}

export async function submitOnlineFleetSetup(
  gameId: string,
  uid: string,
  fleet: PlacedShip[],
): Promise<boolean> {
  if (!validateFleet(fleet)) {
    throw new Error('Lütfen 5 geminin tamamını geçerli karelere yerleştirin.');
  }

  const gameRef = doc(db, COLLECTION_GAMES, gameId);
  const boardRef = doc(db, COLLECTION_GAMES, gameId, 'boards', uid);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return false;
      const data = snap.data() as Omit<OnlineGameDoc, 'id'>;
      if (data.status !== 'setup') return false;

      const isP1 = data.p1Uid === uid;
      const isP2 = data.p2Uid === uid;
      if (!isP1 && !isP2) return false;
      if ((isP1 && data.p1Ready) || (isP2 && data.p2Ready)) return true;

      const boardSnap = await tx.get(boardRef);
      if (!boardSnap.exists()) {
        tx.set(boardRef, {
          uid,
          ships: serializeFleet(fleet),
          createdAt: serverTimestamp(),
        });
      }

      const bothReady = (isP1 && data.p2Ready) || (isP2 && data.p1Ready);

      if (isP1) {
        tx.update(gameRef, {
          p1Ready: true,
          p2Ready: data.p2Ready,
          status: bothReady ? 'playing' : 'setup',
          lastMoveAt: bothReady ? serverTimestamp() : data.lastMoveAt,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(gameRef, {
          p1Ready: data.p1Ready,
          p2Ready: true,
          status: bothReady ? 'playing' : 'setup',
          lastMoveAt: bothReady ? serverTimestamp() : data.lastMoveAt,
          updatedAt: serverTimestamp(),
        });
      }

      return true;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTION_GAMES}/${gameId}`);
  }
}

export async function fetchPlayerShipBoard(
  gameId: string,
  boardUid: string,
): Promise<PlacedShip[] | null> {
  if (!boardUid) return null;
  const path = `${COLLECTION_GAMES}/${gameId}/boards/${boardUid}`;
  try {
    const snap = await getDoc(doc(db, COLLECTION_GAMES, gameId, 'boards', boardUid));
    if (!snap.exists()) return null;
    const data = snap.data() as ShipBoardDoc;
    const parsed = parseFleet(Array.isArray(data.ships) ? data.ships : []);
    return parsed.length > 0 ? parsed : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fireOnlineShot(params: {
  gameId: string;
  uid: string;
  coord: string;
}): Promise<boolean> {
  const { gameId, uid, coord } = params;
  if (!isValidCoord(coord)) return false;
  const gameRef = doc(db, COLLECTION_GAMES, gameId);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return false;
      const data = snap.data() as Omit<OnlineGameDoc, 'id'>;
      if (data.status !== 'playing' || data.pendingShot !== '') return false;

      const isMyTurn =
        (data.turn === '1' && data.p1Uid === uid) ||
        (data.turn === '2' && data.p2Uid === uid);
      if (!isMyTurn) return false;

      const shooterSeat: PlayerSeat = data.p1Uid === uid ? '1' : '2';
      const existingShots = parseShots(data.shots || []);
      if (existingShots.some((s) => s.shooter === shooterSeat && s.coord === coord)) {
        return false;
      }

      tx.update(gameRef, {
        pendingShot: coord,
        updatedAt: serverTimestamp(),
      });
      return true;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_GAMES}/${gameId}`);
  }
}

export async function resolvePendingOnlineShot(
  gameId: string,
  targetUid: string,
): Promise<boolean> {
  const gameRef = doc(db, COLLECTION_GAMES, gameId);
  const boardRef = doc(db, COLLECTION_GAMES, gameId, 'boards', targetUid);

  try {
    return await runTransaction(db, async (tx) => {
      const [gameSnap, boardSnap] = await Promise.all([tx.get(gameRef), tx.get(boardRef)]);
      if (!gameSnap.exists() || !boardSnap.exists()) return false;
      const data = gameSnap.data() as Omit<OnlineGameDoc, 'id'>;
      if (data.status !== 'playing' || !data.pendingShot) return false;

      const expectedTargetUid = data.turn === '1' ? data.p2Uid : data.p1Uid;
      if (expectedTargetUid !== targetUid) return false;

      const boardData = boardSnap.data() as ShipBoardDoc;
      const targetFleet = parseFleet(boardData.ships || []);
      if (targetFleet.length === 0) return false;

      const shooterSeat: PlayerSeat = data.turn;
      const nextTurn: PlayerSeat = shooterSeat === '1' ? '2' : '1';
      const parsedShots = parseShots(data.shots || []);
      const priorByShooter = parsedShots.filter((s) => s.shooter === shooterSeat);

      const resolved = resolveShotOnFleet(
        targetFleet,
        priorByShooter,
        data.pendingShot,
        shooterSeat,
      );
      if (!resolved) return false;

      const nextShotsList = [...(data.shots || []), serializeShot(resolved)].slice(0, 200);
      const nextParsed = [...parsedShots, resolved];

      const p1Sunk = getSunkShipIds(nextParsed, '1');
      const p2Sunk = getSunkShipIds(nextParsed, '2');

      const { incrementMs } = parseTimeControlMs(data.timeControl);
      let nextP1Ms = data.p1TimeMs;
      let nextP2Ms = data.p2TimeMs;
      let timedOutWinner: '' | PlayerSeat = '';

      if (data.timeControl !== 'untimed' && data.shots.length >= 1 && data.lastMoveAt) {
        const elapsedMs = Math.max(0, Date.now() - data.lastMoveAt.toMillis());
        if (shooterSeat === '1') {
          nextP1Ms = Math.max(0, data.p1TimeMs - elapsedMs);
          if (nextP1Ms === 0) {
            timedOutWinner = '2';
          } else {
            nextP1Ms = Math.min(3_600_000, nextP1Ms + incrementMs);
          }
        } else {
          nextP2Ms = Math.max(0, data.p2TimeMs - elapsedMs);
          if (nextP2Ms === 0) {
            timedOutWinner = '1';
          } else {
            nextP2Ms = Math.min(3_600_000, nextP2Ms + incrementMs);
          }
        }
      }

      let nextStatus: 'playing' | 'finished' = 'playing';
      let nextWinner: '' | PlayerSeat | 'draw' = '';
      let nextEndReason = '';

      if (timedOutWinner) {
        nextStatus = 'finished';
        nextWinner = timedOutWinner;
        nextEndReason = 'Süre Doldu';
      } else if (isFleetDestroyed(nextParsed, shooterSeat)) {
        nextStatus = 'finished';
        nextWinner = shooterSeat;
        nextEndReason = 'Tüm Filo Batırıldı';
      }

      tx.update(gameRef, {
        pendingShot: '',
        shots: nextShotsList,
        p1SunkShips: p1Sunk,
        p2SunkShips: p2Sunk,
        turn: nextTurn,
        p1TimeMs: nextP1Ms,
        p2TimeMs: nextP2Ms,
        lastMoveAt: serverTimestamp(),
        drawOfferBy: '',
        status: nextStatus,
        winner: nextWinner,
        endReason: nextEndReason,
        updatedAt: serverTimestamp(),
      });

      return true;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_GAMES}/${gameId}`);
  }
}

export async function offerDrawOnline(gameId: string, mySeat: PlayerSeat): Promise<void> {
  const gameRef = doc(db, COLLECTION_GAMES, gameId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return;
      const data = snap.data() as Omit<OnlineGameDoc, 'id'>;
      if (data.status !== 'playing') return;
      tx.update(gameRef, {
        drawOfferBy: mySeat,
        status: 'playing',
        winner: '',
        endReason: '',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_GAMES}/${gameId}`);
  }
}

export async function respondDrawOnline(gameId: string, accept: boolean): Promise<void> {
  const gameRef = doc(db, COLLECTION_GAMES, gameId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return;
      const data = snap.data() as Omit<OnlineGameDoc, 'id'>;
      if (data.status !== 'playing' || !data.drawOfferBy) return;
      if (accept) {
        tx.update(gameRef, {
          drawOfferBy: '',
          status: 'finished',
          winner: 'draw',
          endReason: 'Anlaşmalı Beraberlik',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(gameRef, {
          drawOfferBy: '',
          status: 'playing',
          winner: '',
          endReason: '',
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_GAMES}/${gameId}`);
  }
}

export async function resignOnline(gameId: string, mySeat: PlayerSeat): Promise<void> {
  const gameRef = doc(db, COLLECTION_GAMES, gameId);
  const winner: PlayerSeat = mySeat === '1' ? '2' : '1';
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return;
      const data = snap.data() as Omit<OnlineGameDoc, 'id'>;
      if (data.status !== 'playing') return;
      tx.update(gameRef, {
        status: 'finished',
        winner,
        endReason: 'Çekilme',
        drawOfferBy: '',
        pendingShot: '',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_GAMES}/${gameId}`);
  }
}

export async function claimTimeoutOnline(gameId: string, loserSeat: PlayerSeat): Promise<void> {
  const gameRef = doc(db, COLLECTION_GAMES, gameId);
  const winner: PlayerSeat = loserSeat === '1' ? '2' : '1';
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(gameRef);
      if (!snap.exists()) return;
      const data = snap.data() as Omit<OnlineGameDoc, 'id'>;
      if (data.status !== 'playing' || data.timeControl === 'untimed' || data.shots.length === 0) {
        return;
      }
      if (!data.lastMoveAt) return;
      const elapsed = Date.now() - data.lastMoveAt.toMillis();
      const remaining = loserSeat === '1' ? data.p1TimeMs - elapsed : data.p2TimeMs - elapsed;
      if (remaining > 500) return;

      tx.update(gameRef, {
        status: 'finished',
        winner,
        endReason: 'Süre Doldu',
        p1TimeMs: loserSeat === '1' ? 0 : data.p1TimeMs,
        p2TimeMs: loserSeat === '2' ? 0 : data.p2TimeMs,
        drawOfferBy: '',
        pendingShot: '',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_GAMES}/${gameId}`);
  }
}

export async function requestOrAcceptRematch(
  game: OnlineGameDoc,
  myProfile: PublicProfile,
): Promise<string | null> {
  const mySeat: PlayerSeat = game.p1Uid === myProfile.uid ? '1' : '2';
  const opponentSeat: PlayerSeat = mySeat === '1' ? '2' : '1';

  if (game.rematchGameId) {
    return game.rematchGameId;
  }

  if (game.rematchRequestedBy === opponentSeat) {
    const newGameId = generateRandomCode(8);
    const { initialMs } = parseTimeControlMs(game.timeControl);
    const myNextSeat: PlayerSeat = mySeat === '1' ? '2' : '1';
    const opponentUid = mySeat === '1' ? game.p2Uid : game.p1Uid;

    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTION_GAMES, newGameId), {
      hostUid: myProfile.uid,
      p1Uid: myNextSeat === '1' ? myProfile.uid : '',
      p1Name: myNextSeat === '1' ? myProfile.displayName.slice(0, 60) : '',
      p2Uid: myNextSeat === '2' ? myProfile.uid : '',
      p2Name: myNextSeat === '2' ? myProfile.displayName.slice(0, 60) : '',
      invitedUid: opponentUid,
      status: 'waiting',
      p1Ready: false,
      p2Ready: false,
      turn: '1',
      pendingShot: '',
      shots: [],
      p1SunkShips: [],
      p2SunkShips: [],
      timeControl: game.timeControl,
      p1TimeMs: initialMs,
      p2TimeMs: initialMs,
      lastMoveAt: serverTimestamp(),
      drawOfferBy: '',
      winner: '',
      endReason: '',
      rematchRequestedBy: '',
      rematchGameId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, COLLECTION_GAMES, game.id), {
      rematchRequestedBy: mySeat,
      rematchGameId: newGameId,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTION_GAMES}/${game.id}`);
    }
    return newGameId;
  }

  try {
    await updateDoc(doc(db, COLLECTION_GAMES, game.id), {
      rematchRequestedBy: mySeat,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_GAMES}/${game.id}`);
  }
  return null;
}

export async function sendGameMessage(params: {
  game: OnlineGameDoc;
  sender: PublicProfile;
  text: string;
  isPreset: boolean;
}): Promise<void> {
  const { game, sender, text, isPreset } = params;
  const trimmed = text.trim().slice(0, 120);
  if (!trimmed || !game.p1Uid || !game.p2Uid) return;

  const msgRef = doc(collection(db, COLLECTION_GAMES, game.id, 'messages'));
  try {
    await writeBatch(db)
      .set(msgRef, {
        senderUid: sender.uid,
        senderName: sender.displayName.slice(0, 60),
        p1Uid: game.p1Uid,
        p2Uid: game.p2Uid,
        text: trimmed,
        isPreset,
        createdAt: serverTimestamp(),
      })
      .commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `${COLLECTION_GAMES}/${game.id}/messages/${msgRef.id}`,
    );
  }
}
