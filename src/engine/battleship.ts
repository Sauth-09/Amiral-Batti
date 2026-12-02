export const GRID_SIZE = 10;
export const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;
export const ROWS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export type ShipId = 'carrier' | 'battleship' | 'cruiser' | 'submarine' | 'destroyer';
export type ShipDirection = 'h' | 'v';
export type PlayerSeat = '1' | '2';
export type ShotOutcome = 'miss' | 'hit' | 'sunk';

export interface ShipSpec {
  id: ShipId;
  name: string;
  shortName: string;
  size: number;
}

export const FLEET_SPECS: readonly ShipSpec[] = [
  { id: 'carrier', name: 'Uçak Gemisi', shortName: 'UG', size: 5 },
  { id: 'battleship', name: 'Zırhlı', shortName: 'Z', size: 4 },
  { id: 'cruiser', name: 'Kruvazör', shortName: 'K', size: 3 },
  { id: 'submarine', name: 'Denizaltı', shortName: 'D', size: 3 },
  { id: 'destroyer', name: 'Muhrip', shortName: 'M', size: 2 },
] as const;

export const TOTAL_SHIP_CELLS = FLEET_SPECS.reduce((sum, s) => sum + s.size, 0); // 17

export const SHIP_SPEC_MAP: Record<ShipId, ShipSpec> = {
  carrier: FLEET_SPECS[0],
  battleship: FLEET_SPECS[1],
  cruiser: FLEET_SPECS[2],
  submarine: FLEET_SPECS[3],
  destroyer: FLEET_SPECS[4],
};

export interface PlacedShip {
  id: ShipId;
  row: number;
  col: number;
  dir: ShipDirection;
}

export interface ShotRecord {
  shooter: PlayerSeat;
  coord: string;
  index: number;
  result: ShotOutcome;
  sunkShipId?: ShipId;
  sunkShip?: PlacedShip;
  playedAt?: number;
}

export function isValidCoord(coord: string): boolean {
  return /^[A-J](?:10|[1-9])$/.test(coord);
}

export function rowColToIndex(row: number, col: number): number {
  return row * GRID_SIZE + col;
}

export function indexToRowCol(index: number): { row: number; col: number } {
  return {
    row: Math.floor(index / GRID_SIZE),
    col: index % GRID_SIZE,
  };
}

export function rowColToCoord(row: number, col: number): string {
  return `${COLS[col]}${row + 1}`;
}

export function coordToRowCol(coord: string): { row: number; col: number } | null {
  if (!isValidCoord(coord)) return null;
  const colChar = coord.charAt(0) as (typeof COLS)[number];
  const col = COLS.indexOf(colChar);
  const row = Number(coord.slice(1)) - 1;
  if (col < 0 || col >= GRID_SIZE || row < 0 || row >= GRID_SIZE) return null;
  return { row, col };
}

export function coordToIndex(coord: string): number {
  const rc = coordToRowCol(coord);
  if (!rc) return -1;
  return rowColToIndex(rc.row, rc.col);
}

export function indexToCoord(index: number): string {
  const { row, col } = indexToRowCol(index);
  return rowColToCoord(row, col);
}

export function getShipCells(ship: PlacedShip): number[] {
  const spec = SHIP_SPEC_MAP[ship.id];
  const cells: number[] = [];
  for (let i = 0; i < spec.size; i++) {
    const r = ship.dir === 'v' ? ship.row + i : ship.row;
    const c = ship.dir === 'h' ? ship.col + i : ship.col;
    cells.push(rowColToIndex(r, c));
  }
  return cells;
}

export function isShipWithinBounds(ship: PlacedShip): boolean {
  const spec = SHIP_SPEC_MAP[ship.id];
  if (ship.row < 0 || ship.col < 0) return false;
  if (ship.dir === 'h') {
    return ship.row < GRID_SIZE && ship.col + spec.size <= GRID_SIZE;
  }
  return ship.col < GRID_SIZE && ship.row + spec.size <= GRID_SIZE;
}

export function canPlaceShip(
  fleet: PlacedShip[],
  candidate: PlacedShip,
  ignoreShipId?: ShipId,
): boolean {
  if (!isShipWithinBounds(candidate)) return false;
  const occupied = new Set<number>();
  for (const s of fleet) {
    if (s.id === ignoreShipId || s.id === candidate.id) continue;
    for (const idx of getShipCells(s)) {
      occupied.add(idx);
    }
  }
  for (const idx of getShipCells(candidate)) {
    if (occupied.has(idx)) return false;
  }
  return true;
}

export function validateFleet(fleet: PlacedShip[]): boolean {
  if (fleet.length !== FLEET_SPECS.length) return false;
  const seenIds = new Set<ShipId>();
  const occupied = new Set<number>();
  for (const ship of fleet) {
    if (!SHIP_SPEC_MAP[ship.id] || seenIds.has(ship.id)) return false;
    seenIds.add(ship.id);
    if (!isShipWithinBounds(ship)) return false;
    for (const idx of getShipCells(ship)) {
      if (occupied.has(idx)) return false;
      occupied.add(idx);
    }
  }
  return seenIds.size === FLEET_SPECS.length;
}

export function generateRandomFleet(): PlacedShip[] {
  const fleet: PlacedShip[] = [];
  for (const spec of FLEET_SPECS) {
    let placed = false;
    for (let attempt = 0; attempt < 300; attempt++) {
      const dir: ShipDirection = Math.random() < 0.5 ? 'h' : 'v';
      const maxRow = dir === 'v' ? GRID_SIZE - spec.size : GRID_SIZE - 1;
      const maxCol = dir === 'h' ? GRID_SIZE - spec.size : GRID_SIZE - 1;
      const row = Math.floor(Math.random() * (maxRow + 1));
      const col = Math.floor(Math.random() * (maxCol + 1));
      const candidate: PlacedShip = { id: spec.id, row, col, dir };
      if (canPlaceShip(fleet, candidate)) {
        fleet.push(candidate);
        placed = true;
        break;
      }
    }
    if (!placed) {
      // Deterministic fallback row placement
      fleet.push({ id: spec.id, row: fleet.length, col: 0, dir: 'h' });
    }
  }
  return fleet;
}

export function serializeShip(ship: PlacedShip): string {
  return `${ship.id}:${ship.row}:${ship.col}:${ship.dir}`;
}

export function parseShip(raw: string): PlacedShip | null {
  const parts = raw.split(':');
  if (parts.length !== 4) return null;
  const [id, rowStr, colStr, dir] = parts;
  if (!(id in SHIP_SPEC_MAP)) return null;
  const row = Number(rowStr);
  const col = Number(colStr);
  if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
  if (dir !== 'h' && dir !== 'v') return null;
  const ship: PlacedShip = { id: id as ShipId, row, col, dir };
  return isShipWithinBounds(ship) ? ship : null;
}

export function serializeFleet(fleet: PlacedShip[]): string[] {
  return fleet.map(serializeShip);
}

export function parseFleet(raw: string[]): PlacedShip[] {
  const parsed: PlacedShip[] = [];
  for (const item of raw) {
    const s = parseShip(item);
    if (s) parsed.push(s);
  }
  return parsed;
}

export function serializeShot(shot: ShotRecord): string {
  if (shot.result === 'sunk' && shot.sunkShip) {
    return `${shot.shooter}:${shot.coord}:sunk:${shot.sunkShip.id}:${shot.sunkShip.row}:${shot.sunkShip.col}:${shot.sunkShip.dir}`;
  }
  if (shot.result === 'sunk' && shot.sunkShipId) {
    return `${shot.shooter}:${shot.coord}:sunk:${shot.sunkShipId}`;
  }
  return `${shot.shooter}:${shot.coord}:${shot.result}`;
}

export function parseShot(raw: string): ShotRecord | null {
  const parts = raw.split(':');
  if (parts.length < 3) return null;
  const [shooter, coord, result] = parts;
  if (shooter !== '1' && shooter !== '2') return null;
  if (!isValidCoord(coord)) return null;
  if (result !== 'miss' && result !== 'hit' && result !== 'sunk') return null;
  const index = coordToIndex(coord);
  const record: ShotRecord = { shooter, coord, index, result };
  if (result === 'sunk' && parts[3] && parts[3] in SHIP_SPEC_MAP) {
    record.sunkShipId = parts[3] as ShipId;
    if (parts.length === 7) {
      const row = Number(parts[4]);
      const col = Number(parts[5]);
      const dir = parts[6];
      if (
        Number.isInteger(row) &&
        Number.isInteger(col) &&
        (dir === 'h' || dir === 'v')
      ) {
        const ship: PlacedShip = { id: record.sunkShipId, row, col, dir };
        if (isShipWithinBounds(ship)) {
          record.sunkShip = ship;
        }
      }
    }
  }
  return record;
}

export function parseShots(raw: string[]): ShotRecord[] {
  const list: ShotRecord[] = [];
  for (const entry of raw) {
    const parsed = parseShot(entry);
    if (parsed) list.push(parsed);
  }
  return list;
}

export function resolveShotOnFleet(
  targetFleet: PlacedShip[],
  priorShotsByShooter: ShotRecord[],
  coord: string,
  shooter: PlayerSeat,
): ShotRecord | null {
  if (!isValidCoord(coord)) return null;
  const index = coordToIndex(coord);
  if (index < 0) return null;
  if (priorShotsByShooter.some((s) => s.index === index)) {
    return null;
  }

  let hitShip: PlacedShip | null = null;
  for (const ship of targetFleet) {
    if (getShipCells(ship).includes(index)) {
      hitShip = ship;
      break;
    }
  }

  if (!hitShip) {
    return {
      shooter,
      coord,
      index,
      result: 'miss',
      playedAt: Date.now(),
    };
  }

  const shipCells = getShipCells(hitShip);
  const priorHitsSet = new Set(priorShotsByShooter.map((s) => s.index));
  priorHitsSet.add(index);
  const allSunk = shipCells.every((c) => priorHitsSet.has(c));

  if (allSunk) {
    return {
      shooter,
      coord,
      index,
      result: 'sunk',
      sunkShipId: hitShip.id,
      sunkShip: hitShip,
      playedAt: Date.now(),
    };
  }

  return {
    shooter,
    coord,
    index,
    result: 'hit',
    playedAt: Date.now(),
  };
}

export function getSunkShipIds(shots: ShotRecord[], byShooter: PlayerSeat): ShipId[] {
  const ids: ShipId[] = [];
  for (const s of shots) {
    if (s.shooter === byShooter && s.result === 'sunk' && s.sunkShipId && !ids.includes(s.sunkShipId)) {
      ids.push(s.sunkShipId);
    }
  }
  return ids;
}

export function getSunkShips(shots: ShotRecord[], byShooter: PlayerSeat): PlacedShip[] {
  const ships: PlacedShip[] = [];
  const seen = new Set<ShipId>();
  for (const s of shots) {
    if (s.shooter === byShooter && s.result === 'sunk' && s.sunkShip && !seen.has(s.sunkShip.id)) {
      seen.add(s.sunkShip.id);
      ships.push(s.sunkShip);
    }
  }
  return ships;
}

export function getHitCount(shots: ShotRecord[], byShooter: PlayerSeat): number {
  return shots.filter(
    (s) => s.shooter === byShooter && (s.result === 'hit' || s.result === 'sunk'),
  ).length;
}

export function getShotCount(shots: ShotRecord[], byShooter: PlayerSeat): number {
  return shots.filter((s) => s.shooter === byShooter).length;
}

export function isFleetDestroyed(shots: ShotRecord[], byShooter: PlayerSeat): boolean {
  return (
    getSunkShipIds(shots, byShooter).length >= FLEET_SPECS.length ||
    getHitCount(shots, byShooter) >= TOTAL_SHIP_CELLS
  );
}
