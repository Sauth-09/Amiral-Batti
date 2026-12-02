import React, { useMemo } from 'react';
import { getShipCells, GRID_SIZE, PlacedShip, ShotRecord } from '../engine/battleship';

interface MiniBoardProps {
  fleet?: PlacedShip[];
  shots: ShotRecord[];
  className?: string;
}

export const MiniBoard: React.FC<MiniBoardProps> = ({
  fleet = [],
  shots,
  className = 'w-20 h-20',
}) => {
  const shipCells = useMemo(() => {
    const set = new Set<number>();
    for (const s of fleet) {
      for (const c of getShipCells(s)) {
        set.add(c);
      }
    }
    return set;
  }, [fleet]);

  const shotByIndex = useMemo(() => {
    const map = new Map<number, ShotRecord>();
    for (const s of shots) {
      map.set(s.index, s);
    }
    return map;
  }, [shots]);

  return (
    <div
      aria-hidden="true"
      className={`grid grid-cols-10 grid-rows-10 aspect-square rounded-lg overflow-hidden border border-white/15 bg-[#0E1A2B] select-none pointer-events-none shrink-0 ${className}`}
    >
      {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, idx) => {
        const shot = shotByIndex.get(idx);
        const hasShip = shipCells.has(idx);
        const isHit = shot && (shot.result === 'hit' || shot.result === 'sunk');
        const isMiss = shot && shot.result === 'miss';

        let cellBg = (Math.floor(idx / GRID_SIZE) + (idx % GRID_SIZE)) % 2 === 0
          ? '#122238'
          : '#162A44';

        if (hasShip) cellBg = '#4B5563';
        if (isHit) cellBg = shot.result === 'sunk' ? '#DC2626' : '#F59E0B';

        return (
          <div
            key={idx}
            className="flex items-center justify-center border-r border-b border-white/[0.06]"
            style={{ backgroundColor: cellBg }}
          >
            {isMiss && <span className="w-[42%] h-[42%] rounded-full bg-slate-300/60" />}
          </div>
        );
      })}
    </div>
  );
};
