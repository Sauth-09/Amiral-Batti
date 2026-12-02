import {
  FLEET_SPECS,
  GRID_SIZE,
  getShipCells,
  getSunkShipIds,
  getSunkShips,
  indexToCoord,
  indexToRowCol,
  rowColToIndex,
  ShotRecord,
  TOTAL_SHIP_CELLS,
} from './battleship';

export interface BotShotCandidate {
  coord: string;
  index: number;
  score: number;
  probability: number;
}

const ORTHOGONAL_DIRS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function buildBoardMasks(shotsByShooter: ShotRecord[]) {
  const shotSet = new Set<number>();
  const missOrSunkSet = new Set<number>();
  const sunkCellSet = new Set<number>();
  const unsunkHitCells: number[] = [];

  for (const s of shotsByShooter) {
    shotSet.add(s.index);
    if (s.result === 'miss') {
      missOrSunkSet.add(s.index);
    }
  }

  for (const sunkShip of getSunkShips(shotsByShooter, shotsByShooter[0]?.shooter ?? '1')) {
    for (const c of getShipCells(sunkShip)) {
      sunkCellSet.add(c);
      missOrSunkSet.add(c);
    }
  }

  for (const s of shotsByShooter) {
    if ((s.result === 'hit' || s.result === 'sunk') && !sunkCellSet.has(s.index)) {
      unsunkHitCells.push(s.index);
    }
  }

  return { shotSet, missOrSunkSet, sunkCellSet, unsunkHitCells };
}

export function computeProbabilityMap(shotsByShooter: ShotRecord[]): number[] {
  const shooter = shotsByShooter[0]?.shooter ?? '1';
  const sunkIds = new Set(getSunkShipIds(shotsByShooter, shooter));
  const remainingShips = FLEET_SPECS.filter((s) => !sunkIds.has(s.id));

  const shotSet = new Set<number>();
  const blockedSet = new Set<number>();
  const sunkCellSet = new Set<number>();

  for (const s of shotsByShooter) {
    shotSet.add(s.index);
    if (s.result === 'miss') {
      blockedSet.add(s.index);
    }
  }

  for (const sunkShip of getSunkShips(shotsByShooter, shooter)) {
    for (const idx of getShipCells(sunkShip)) {
      sunkCellSet.add(idx);
      blockedSet.add(idx);
    }
  }

  const unsunkHitSet = new Set<number>();
  for (const s of shotsByShooter) {
    if ((s.result === 'hit' || s.result === 'sunk') && !sunkCellSet.has(s.index)) {
      unsunkHitSet.add(s.index);
    }
  }

  const heatmap = new Array<number>(GRID_SIZE * GRID_SIZE).fill(0);
  const hasUnsunkHits = unsunkHitSet.size > 0;

  for (const ship of remainingShips) {
    // Horizontal placements
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c <= GRID_SIZE - ship.size; c++) {
        let valid = true;
        let hitOverlap = 0;
        const cells: number[] = [];
        for (let k = 0; k < ship.size; k++) {
          const idx = rowColToIndex(r, c + k);
          if (blockedSet.has(idx)) {
            valid = false;
            break;
          }
          if (unsunkHitSet.has(idx)) hitOverlap++;
          cells.push(idx);
        }
        if (!valid) continue;
        if (hasUnsunkHits && hitOverlap === 0) continue;

        const weight = hasUnsunkHits ? 1 + hitOverlap * hitOverlap * 30 : 1;
        for (const idx of cells) {
          if (!shotSet.has(idx)) {
            heatmap[idx] += weight;
          }
        }
      }
    }

    // Vertical placements
    for (let r = 0; r <= GRID_SIZE - ship.size; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        let valid = true;
        let hitOverlap = 0;
        const cells: number[] = [];
        for (let k = 0; k < ship.size; k++) {
          const idx = rowColToIndex(r + k, c);
          if (blockedSet.has(idx)) {
            valid = false;
            break;
          }
          if (unsunkHitSet.has(idx)) hitOverlap++;
          cells.push(idx);
        }
        if (!valid) continue;
        if (hasUnsunkHits && hitOverlap === 0) continue;

        const weight = hasUnsunkHits ? 1 + hitOverlap * hitOverlap * 30 : 1;
        for (const idx of cells) {
          if (!shotSet.has(idx)) {
            heatmap[idx] += weight;
          }
        }
      }
    }
  }

  // Safety fallback if somehow unsunk hits couldn't be matched (e.g. if sunkShip metadata missing)
  const totalHeat = heatmap.reduce((a, b) => a + b, 0);
  if (totalHeat === 0) {
    for (let idx = 0; idx < GRID_SIZE * GRID_SIZE; idx++) {
      if (!shotSet.has(idx)) {
        heatmap[idx] = 1;
      }
    }
    if (unsunkHitSet.size > 0) {
      for (const hitIdx of unsunkHitSet) {
        const { row, col } = indexToRowCol(hitIdx);
        for (const [dr, dc] of ORTHOGONAL_DIRS) {
          const nr = row + dr;
          const nc = col + dc;
          if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
            const nIdx = rowColToIndex(nr, nc);
            if (!shotSet.has(nIdx)) heatmap[nIdx] += 25;
          }
        }
      }
    }
  }

  return heatmap;
}

function getRankedCandidatesFromMap(heatmap: number[], shotSet: Set<number>): BotShotCandidate[] {
  const list: BotShotCandidate[] = [];
  let sum = 0;
  for (let i = 0; i < heatmap.length; i++) {
    if (!shotSet.has(i) && heatmap[i] > 0) {
      sum += heatmap[i];
    }
  }
  const safeSum = sum > 0 ? sum : 1;

  for (let i = 0; i < heatmap.length; i++) {
    if (!shotSet.has(i)) {
      const score = heatmap[i];
      list.push({
        coord: indexToCoord(i),
        index: i,
        score,
        probability: score / safeSum,
      });
    }
  }

  list.sort((a, b) => b.score - a.score);
  return list;
}

export function getTacticalHint(
  shotsByPlayer: ShotRecord[],
): { coord: string; index: number; candidates: BotShotCandidate[] } | null {
  const shotSet = new Set(shotsByPlayer.map((s) => s.index));
  if (shotSet.size >= GRID_SIZE * GRID_SIZE) return null;
  const heatmap = computeProbabilityMap(shotsByPlayer);
  const ranked = getRankedCandidatesFromMap(heatmap, shotSet);
  if (ranked.length === 0) return null;
  return {
    coord: ranked[0].coord,
    index: ranked[0].index,
    candidates: ranked.slice(0, 5),
  };
}

export function computeBotWinChance(myShots: ShotRecord[], botShots: ShotRecord[]): number {
  const myHits = myShots.filter((s) => s.result === 'hit' || s.result === 'sunk').length;
  const botHits = botShots.filter((s) => s.result === 'hit' || s.result === 'sunk').length;
  const enemyRemaining = Math.max(0, TOTAL_SHIP_CELLS - myHits);
  const myRemaining = Math.max(0, TOTAL_SHIP_CELLS - botHits);
  if (enemyRemaining === 0) return 100;
  if (myRemaining === 0) return 0;
  return Math.round((myRemaining / (myRemaining + enemyRemaining)) * 100);
}

export function chooseBotShot(
  shotsByBot: ShotRecord[],
  difficultyElo: number,
  temperature: number,
): { coord: string; index: number; candidates: BotShotCandidate[] } | null {
  const { shotSet, unsunkHitCells } = buildBoardMasks(shotsByBot);
  const available: number[] = [];
  for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) {
    if (!shotSet.has(i)) available.push(i);
  }
  if (available.length === 0) return null;

  const heatmap = computeProbabilityMap(shotsByBot);
  const ranked = getRankedCandidatesFromMap(heatmap, shotSet);

  // Kolay (<= 1250): Mostly random shots, occasional neighbor check
  if (difficultyElo <= 1250) {
    if (unsunkHitCells.length > 0 && Math.random() < 0.35) {
      const targetNeighbors: number[] = [];
      for (const hitIdx of unsunkHitCells) {
        const { row, col } = indexToRowCol(hitIdx);
        for (const [dr, dc] of ORTHOGONAL_DIRS) {
          const nr = row + dr;
          const nc = col + dc;
          if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
            const nIdx = rowColToIndex(nr, nc);
            if (!shotSet.has(nIdx)) targetNeighbors.push(nIdx);
          }
        }
      }
      if (targetNeighbors.length > 0) {
        const pick = targetNeighbors[Math.floor(Math.random() * targetNeighbors.length)];
        return { coord: indexToCoord(pick), index: pick, candidates: ranked.slice(0, 5) };
      }
    }
    const pick = available[Math.floor(Math.random() * available.length)];
    return { coord: indexToCoord(pick), index: pick, candidates: ranked.slice(0, 5) };
  }

  // Orta (<= 1650): Hunt randomly, Target orthogonal neighbors of unsunk hits
  if (difficultyElo <= 1650) {
    if (unsunkHitCells.length > 0) {
      const targetNeighbors: number[] = [];
      for (const hitIdx of unsunkHitCells) {
        const { row, col } = indexToRowCol(hitIdx);
        for (const [dr, dc] of ORTHOGONAL_DIRS) {
          const nr = row + dr;
          const nc = col + dc;
          if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
            const nIdx = rowColToIndex(nr, nc);
            if (!shotSet.has(nIdx)) targetNeighbors.push(nIdx);
          }
        }
      }
      if (targetNeighbors.length > 0) {
        const pick = targetNeighbors[Math.floor(Math.random() * targetNeighbors.length)];
        return { coord: indexToCoord(pick), index: pick, candidates: ranked.slice(0, 5) };
      }
    }
    const pick = available[Math.floor(Math.random() * available.length)];
    return { coord: indexToCoord(pick), index: pick, candidates: ranked.slice(0, 5) };
  }

  // Zor (<= 2050): Checkerboard parity Hunt + Directional line Target
  if (difficultyElo <= 2050) {
    if (unsunkHitCells.length > 0) {
      // Check if any 2 unsunk hits form a line
      const lineTargets: number[] = [];
      for (let i = 0; i < unsunkHitCells.length; i++) {
        const a = indexToRowCol(unsunkHitCells[i]);
        for (let j = i + 1; j < unsunkHitCells.length; j++) {
          const b = indexToRowCol(unsunkHitCells[j]);
          if (a.row === b.row && Math.abs(a.col - b.col) === 1) {
            const left = rowColToIndex(a.row, Math.min(a.col, b.col) - 1);
            const right = rowColToIndex(a.row, Math.max(a.col, b.col) + 1);
            if (Math.min(a.col, b.col) - 1 >= 0 && !shotSet.has(left)) lineTargets.push(left);
            if (Math.max(a.col, b.col) + 1 < GRID_SIZE && !shotSet.has(right)) {
              lineTargets.push(right);
            }
          } else if (a.col === b.col && Math.abs(a.row - b.row) === 1) {
            const up = rowColToIndex(Math.min(a.row, b.row) - 1, a.col);
            const down = rowColToIndex(Math.max(a.row, b.row) + 1, a.col);
            if (Math.min(a.row, b.row) - 1 >= 0 && !shotSet.has(up)) lineTargets.push(up);
            if (Math.max(a.row, b.row) + 1 < GRID_SIZE && !shotSet.has(down)) {
              lineTargets.push(down);
            }
          }
        }
      }
      if (lineTargets.length > 0) {
        const pick = lineTargets[Math.floor(Math.random() * lineTargets.length)];
        return { coord: indexToCoord(pick), index: pick, candidates: ranked.slice(0, 5) };
      }

      const orthoTargets: number[] = [];
      for (const hitIdx of unsunkHitCells) {
        const { row, col } = indexToRowCol(hitIdx);
        for (const [dr, dc] of ORTHOGONAL_DIRS) {
          const nr = row + dr;
          const nc = col + dc;
          if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
            const nIdx = rowColToIndex(nr, nc);
            if (!shotSet.has(nIdx)) orthoTargets.push(nIdx);
          }
        }
      }
      if (orthoTargets.length > 0) {
        const pick = orthoTargets[Math.floor(Math.random() * orthoTargets.length)];
        return { coord: indexToCoord(pick), index: pick, candidates: ranked.slice(0, 5) };
      }
    }

    const parityCells = available.filter((idx) => {
      const { row, col } = indexToRowCol(idx);
      return (row + col) % 2 === 0;
    });
    const pool = parityCells.length > 0 ? parityCells : available;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return { coord: indexToCoord(pick), index: pick, candidates: ranked.slice(0, 5) };
  }

  // Usta (> 2050): Full Probability Density Map + temperature sampling among top tied/near-top cells
  const bestScore = ranked[0].score;
  const tolerance = temperature >= 0.35 ? 0.72 : temperature >= 0.1 ? 0.92 : 0.999;
  const topPool = ranked.filter((c) => c.score >= bestScore * tolerance);
  const chosen = topPool[Math.floor(Math.random() * topPool.length)] ?? ranked[0];

  return {
    coord: chosen.coord,
    index: chosen.index,
    candidates: ranked.slice(0, 5),
  };
}
