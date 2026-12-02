import React, { useMemo, useState } from 'react';
import { Flame } from 'lucide-react';
import {
  canPlaceShip,
  COLS,
  coordToIndex,
  getShipCells,
  GRID_SIZE,
  indexToCoord,
  PlacedShip,
  ROWS,
  SHIP_SPEC_MAP,
  ShipDirection,
  ShipId,
  ShotRecord,
} from '../engine/battleship';
import { BoardTheme } from '../types/settings';
import { ShipGraphic } from './ShipGraphic';

export type GridMode = 'setup' | 'attack' | 'defense';

interface ThemePalette {
  waterBg: string;
  waterAltBg: string;
  gridLine: string;
  frameBg: string;
  frameBorder: string;
  coordColor: string;
}

const THEME_PALETTES: Record<BoardTheme, ThemePalette> = {
  navy: {
    waterBg: '#122238',
    waterAltBg: '#152740',
    gridLine: 'rgba(148, 163, 184, 0.16)',
    frameBg: '#0E1A2B',
    frameBorder: 'rgba(255, 255, 255, 0.12)',
    coordColor: '#94A3B8',
  },
  slate: {
    waterBg: '#1B222D',
    waterAltBg: '#1F2733',
    gridLine: 'rgba(203, 213, 225, 0.14)',
    frameBg: '#151A23',
    frameBorder: 'rgba(255, 255, 255, 0.12)',
    coordColor: '#9CA3AF',
  },
  radar: {
    waterBg: '#0B241E',
    waterAltBg: '#0E2B24',
    gridLine: 'rgba(52, 211, 153, 0.18)',
    frameBg: '#071B16',
    frameBorder: 'rgba(52, 211, 153, 0.24)',
    coordColor: '#6EE7B7',
  },
  abyss: {
    waterBg: '#111622',
    waterAltBg: '#141A28',
    gridLine: 'rgba(129, 140, 248, 0.16)',
    frameBg: '#0B0F18',
    frameBorder: 'rgba(255, 255, 255, 0.1)',
    coordColor: '#94A3B8',
  },
};

interface BattleshipGridProps {
  mode: GridMode;
  ships?: PlacedShip[];
  sunkShips?: PlacedShip[];
  shots: ShotRecord[];
  boardTheme: BoardTheme;
  showCoordinates?: boolean;
  showLastShot?: boolean;
  disabled?: boolean;
  selectedShipId?: ShipId | null;
  placementDir?: ShipDirection;
  pendingCoord?: string | null;
  hintCoord?: string | null;
  lastShotCoord?: string | null;
  onPlaceShip?: (row: number, col: number) => void;
  onPickShip?: (shipId: ShipId) => void;
  onFireShot?: (coord: string) => void;
  className?: string;
}

export const BattleshipGrid: React.FC<BattleshipGridProps> = ({
  mode,
  ships = [],
  sunkShips = [],
  shots,
  boardTheme,
  showCoordinates = true,
  showLastShot = true,
  disabled = false,
  selectedShipId = null,
  placementDir = 'h',
  pendingCoord = null,
  hintCoord = null,
  lastShotCoord = null,
  onPlaceShip,
  onPickShip,
  onFireShot,
  className = '',
}) => {
  const [hoverCell, setHoverCell] = useState<{ row: number; col: number } | null>(null);
  const palette = THEME_PALETTES[boardTheme];

  const shotByIndex = useMemo(() => {
    const map = new Map<number, ShotRecord>();
    for (const s of shots) {
      map.set(s.index, s);
    }
    return map;
  }, [shots]);

  const sunkIdSet = useMemo(() => {
    const set = new Set<ShipId>();
    for (const s of shots) {
      if (s.result === 'sunk' && s.sunkShipId) {
        set.add(s.sunkShipId);
      }
    }
    for (const s of sunkShips) {
      set.add(s.id);
    }
    return set;
  }, [shots, sunkShips]);

  const shipAtCell = useMemo(() => {
    const map = new Map<number, PlacedShip>();
    for (const ship of ships) {
      for (const idx of getShipCells(ship)) {
        map.set(idx, ship);
      }
    }
    return map;
  }, [ships]);

  // Visible ship overlays:
  // - setup / defense: player's placed ships (marking sunk ones)
  // - attack: sunk enemy ships revealed when destroyed (or all ships after game over if passed via ships)
  const visibleShips = useMemo(() => {
    if (mode === 'attack') {
      const merged = new Map<ShipId, PlacedShip>();
      for (const s of sunkShips) merged.set(s.id, s);
      for (const s of ships) merged.set(s.id, s);
      return Array.from(merged.values());
    }
    return ships;
  }, [mode, ships, sunkShips]);

  // Preview ghost placement during setup
  const previewShip = useMemo(() => {
    if (mode !== 'setup' || !selectedShipId || !hoverCell) return null;
    const candidate: PlacedShip = {
      id: selectedShipId,
      row: hoverCell.row,
      col: hoverCell.col,
      dir: placementDir,
    };
    const valid = canPlaceShip(ships, candidate, selectedShipId);
    return { candidate, valid };
  }, [hoverCell, mode, placementDir, selectedShipId, ships]);

  const pendingIdx = pendingCoord ? coordToIndex(pendingCoord) : -1;
  const hintIdx = hintCoord ? coordToIndex(hintCoord) : -1;
  const lastShotIdx = showLastShot && lastShotCoord ? coordToIndex(lastShotCoord) : -1;

  const handleCellClick = (row: number, col: number) => {
    if (disabled) return;
    const idx = row * GRID_SIZE + col;
    const coord = indexToCoord(idx);

    if (mode === 'setup') {
      const existingShip = shipAtCell.get(idx);
      if (existingShip && existingShip.id !== selectedShipId && onPickShip) {
        onPickShip(existingShip.id);
        return;
      }
      if (selectedShipId && onPlaceShip) {
        onPlaceShip(row, col);
      } else if (existingShip && onPickShip) {
        onPickShip(existingShip.id);
      }
      return;
    }

    if (mode === 'attack') {
      if (shotByIndex.has(idx) || pendingCoord) return;
      onFireShot?.(coord);
    }
  };

  return (
    <div
      className={`select-none rounded-xl p-1.5 sm:p-2 border shadow-lg ${className}`}
      style={{
        backgroundColor: palette.frameBg,
        borderColor: palette.frameBorder,
      }}
      onMouseLeave={() => setHoverCell(null)}
    >
      <div className="flex flex-col">
        {showCoordinates && (
          <div className="flex items-center mb-1">
            <div className="w-5 sm:w-6 shrink-0" />
            <div className="flex-1 grid grid-cols-10">
              {COLS.map((c) => (
                <div
                  key={c}
                  className="text-center text-[10px] sm:text-xs font-mono-tabular font-semibold leading-none"
                  style={{ color: palette.coordColor }}
                >
                  {c}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-stretch">
          {showCoordinates && (
            <div className="w-5 sm:w-6 shrink-0 grid grid-rows-10 pr-1">
              {ROWS.map((r) => (
                <div
                  key={r}
                  className="flex items-center justify-end text-[10px] sm:text-xs font-mono-tabular font-semibold leading-none"
                  style={{ color: palette.coordColor }}
                >
                  {r}
                </div>
              ))}
            </div>
          )}

          {/* 10x10 Grid Surface */}
          <div
            className="relative flex-1 aspect-square rounded-lg overflow-hidden border"
            style={{ borderColor: palette.gridLine }}
          >
            {/* Water Cells Layer */}
            <div className="grid grid-cols-10 grid-rows-10 w-full h-full">
              {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, idx) => {
                const row = Math.floor(idx / GRID_SIZE);
                const col = idx % GRID_SIZE;
                const coord = indexToCoord(idx);
                const shot = shotByIndex.get(idx);
                const isCheckerAlt = (row + col) % 2 === 1;
                const isLast = idx === lastShotIdx;
                const isPending = idx === pendingIdx;
                const isHint = idx === hintIdx;
                const canFireHere =
                  mode === 'attack' && !disabled && !shot && !pendingCoord;
                const canSetupClick = mode === 'setup' && !disabled;

                return (
                  <button
                    key={coord}
                    type="button"
                    disabled={
                      disabled ||
                      mode === 'defense' ||
                      (mode === 'attack' && (Boolean(shot) || Boolean(pendingCoord)))
                    }
                    onMouseEnter={() => {
                      if (mode === 'setup' && !disabled) {
                        setHoverCell({ row, col });
                      }
                    }}
                    onClick={() => handleCellClick(row, col)}
                    aria-label={`${coord}${
                      shot
                        ? shot.result === 'miss'
                          ? ' Karavana'
                          : shot.result === 'sunk'
                            ? ' Batırıldı'
                            : ' İsabet'
                        : ''
                    }`}
                    className={`relative flex items-center justify-center border-r border-b last:border-r-0 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400 ${
                      canFireHere
                        ? 'cursor-crosshair hover:bg-amber-400/20 active:bg-amber-400/30'
                        : canSetupClick
                          ? 'cursor-pointer hover:bg-sky-400/15'
                          : 'cursor-default'
                    }`}
                    style={{
                      backgroundColor: isCheckerAlt
                        ? palette.waterAltBg
                        : palette.waterBg,
                      borderColor: palette.gridLine,
                    }}
                  >
                    {/* Last shot reticle frame */}
                    {isLast && (
                      <span
                        className="absolute inset-0.5 rounded-sm border-2 border-amber-400/90 pointer-events-none z-20"
                        aria-hidden="true"
                      />
                    )}

                    {/* Tactical hint target highlight */}
                    {isHint && !shot && (
                      <span
                        className="absolute inset-0.5 rounded-sm border-2 border-emerald-400 bg-emerald-400/20 pointer-events-none z-20"
                        aria-hidden="true"
                      />
                    )}

                    {/* Pending online shot aiming reticle */}
                    {isPending && (
                      <span
                        className="relative z-20 w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 border-amber-300 flex items-center justify-center"
                        aria-hidden="true"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Ship Silhouettes Layer (below hit/miss markers) */}
            <div className="absolute inset-0 pointer-events-none z-10">
              {visibleShips.map((ship) => {
                const spec = SHIP_SPEC_MAP[ship.id];
                const isSunk = sunkIdSet.has(ship.id);
                const leftPct = ship.col * 10;
                const topPct = ship.row * 10;
                const widthPct = (ship.dir === 'h' ? spec.size : 1) * 10;
                const heightPct = (ship.dir === 'v' ? spec.size : 1) * 10;

                return (
                  <div
                    key={ship.id}
                    className={`absolute p-[2px] transition-opacity ${
                      mode === 'setup' && selectedShipId === ship.id ? 'opacity-50' : 'opacity-100'
                    }`}
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      width: `${widthPct}%`,
                      height: `${heightPct}%`,
                    }}
                  >
                    <ShipGraphic id={ship.id} dir={ship.dir} sunk={isSunk} />
                  </div>
                );
              })}

              {/* Setup Placement Ghost Preview */}
              {previewShip && (
                <div
                  className={`absolute p-[2px] rounded-sm border ${
                    previewShip.valid
                      ? 'border-amber-300/80 bg-amber-400/10'
                      : 'border-red-400/90 bg-red-500/20'
                  }`}
                  style={{
                    left: `${previewShip.candidate.col * 10}%`,
                    top: `${previewShip.candidate.row * 10}%`,
                    width: `${
                      (previewShip.candidate.dir === 'h'
                        ? SHIP_SPEC_MAP[previewShip.candidate.id].size
                        : 1) * 10
                    }%`,
                    height: `${
                      (previewShip.candidate.dir === 'v'
                        ? SHIP_SPEC_MAP[previewShip.candidate.id].size
                        : 1) * 10
                    }%`,
                  }}
                >
                  <ShipGraphic
                    id={previewShip.candidate.id}
                    dir={previewShip.candidate.dir}
                    ghost
                    invalid={!previewShip.valid}
                  />
                </div>
              )}
            </div>

            {/* Shot Outcome Markers Layer (always above ships so hits are unmistakable) */}
            <div className="absolute inset-0 grid grid-cols-10 grid-rows-10 pointer-events-none z-20">
              {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, idx) => {
                const shot = shotByIndex.get(idx);
                if (!shot) return <div key={idx} />;

                if (shot.result === 'miss') {
                  return (
                    <div key={idx} className="flex items-center justify-center">
                      <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-slate-300/45 border border-slate-200/75 shadow-xs" />
                    </div>
                  );
                }

                const isSunkCell =
                  shot.result === 'sunk' ||
                  (shot.sunkShipId ? sunkIdSet.has(shot.sunkShipId) : false);

                return (
                  <div
                    key={idx}
                    className={`flex items-center justify-center ${
                      isSunkCell ? 'bg-red-950/35' : 'bg-orange-500/15'
                    }`}
                  >
                    <Flame
                      className={`w-[62%] h-[62%] drop-shadow ${
                        isSunkCell
                          ? 'text-red-400 fill-red-500/70'
                          : 'text-amber-400 fill-orange-500/75'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
