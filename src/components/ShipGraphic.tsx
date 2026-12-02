import React from 'react';
import { SHIP_SPEC_MAP, ShipDirection, ShipId } from '../engine/battleship';

interface ShipGraphicProps {
  id: ShipId;
  dir?: ShipDirection;
  sunk?: boolean;
  ghost?: boolean;
  invalid?: boolean;
  className?: string;
}

export const ShipGraphic: React.FC<ShipGraphicProps> = ({
  id,
  dir = 'h',
  sunk = false,
  ghost = false,
  invalid = false,
  className = '',
}) => {
  const size = SHIP_SPEC_MAP[id].size;
  const totalLen = size * 100;
  const vbWidth = dir === 'h' ? totalLen : 100;
  const vbHeight = dir === 'h' ? 100 : totalLen;

  const hullFill = invalid
    ? '#7F1D1D'
    : sunk
      ? '#451A1A'
      : ghost
        ? '#1E3A5F'
        : '#4B5563';
  const hullStroke = invalid
    ? '#F87171'
    : sunk
      ? '#EF4444'
      : ghost
        ? '#60A5FA'
        : '#9CA3AF';
  const deckFill = invalid
    ? '#991B1B'
    : sunk
      ? '#2C1414'
      : ghost
        ? '#254E7A'
        : '#374151';
  const accentFill = invalid
    ? '#FCA5A5'
    : sunk
      ? '#DC2626'
      : ghost
        ? '#93C5FD'
        : '#D1D5DB';

  const renderHorizontalShip = () => {
    switch (id) {
      case 'carrier':
        return (
          <g>
            {/* Main hull & angled flight deck */}
            <polygon
              points="18,22 448,14 486,30 486,70 448,86 18,78 8,50"
              fill={hullFill}
              stroke={hullStroke}
              strokeWidth="4"
              strokeLinejoin="round"
            />
            {/* Flight deck runway */}
            <polygon
              points="28,28 446,21 476,34 476,66 446,79 28,72"
              fill={deckFill}
            />
            {/* Runway center dashes */}
            <line
              x1="44"
              y1="50"
              x2="454"
              y2="50"
              stroke={accentFill}
              strokeWidth="3"
              strokeDasharray="16 14"
              opacity={0.75}
            />
            {/* Angled landing strip */}
            <line
              x1="120"
              y1="68"
              x2="340"
              y2="32"
              stroke={accentFill}
              strokeWidth="2.5"
              strokeDasharray="12 12"
              opacity={0.45}
            />
            {/* Control tower island */}
            <rect
              x="275"
              y="16"
              width="66"
              height="18"
              rx="4"
              fill={hullStroke}
              opacity={0.85}
            />
            <rect x="292" y="20" width="22" height="10" rx="2" fill={deckFill} />
          </g>
        );
      case 'battleship':
        return (
          <g>
            {/* Armored tapered hull */}
            <path
              d="M 14 50 C 42 22, 110 18, 200 18 L 348 22 C 374 24, 388 38, 390 50 C 388 62, 374 76, 348 78 L 200 82 C 110 82, 42 78, 14 50 Z"
              fill={hullFill}
              stroke={hullStroke}
              strokeWidth="4"
            />
            <path
              d="M 32 50 C 58 29, 120 26, 200 26 L 342 29 C 362 31, 374 41, 376 50 C 374 59, 362 69, 342 71 L 200 74 C 120 74, 58 71, 32 50 Z"
              fill={deckFill}
            />
            {/* Forward twin turret */}
            <rect x="78" y="37" width="32" height="26" rx="6" fill={hullStroke} />
            <line x1="46" y1="45" x2="78" y2="45" stroke={accentFill} strokeWidth="4" strokeLinecap="round" />
            <line x1="46" y1="55" x2="78" y2="55" stroke={accentFill} strokeWidth="4" strokeLinecap="round" />
            {/* Central bridge superstructure */}
            <rect x="160" y="31" width="84" height="38" rx="6" fill={hullStroke} opacity={0.9} />
            <rect x="180" y="38" width="44" height="24" rx="4" fill={deckFill} />
            {/* Aft twin turret */}
            <rect x="292" y="37" width="32" height="26" rx="6" fill={hullStroke} />
            <line x1="324" y1="45" x2="356" y2="45" stroke={accentFill} strokeWidth="4" strokeLinecap="round" />
            <line x1="324" y1="55" x2="356" y2="55" stroke={accentFill} strokeWidth="4" strokeLinecap="round" />
          </g>
        );
      case 'cruiser':
        return (
          <g>
            <path
              d="M 12 50 C 36 24, 96 20, 155 20 L 266 24 C 282 26, 290 38, 290 50 C 290 62, 282 74, 266 76 L 155 80 C 96 80, 36 76, 12 50 Z"
              fill={hullFill}
              stroke={hullStroke}
              strokeWidth="4"
            />
            <path
              d="M 28 50 C 48 31, 100 28, 155 28 L 260 31 C 272 33, 278 42, 278 50 C 278 58, 272 67, 260 69 L 155 72 C 100 72, 48 69, 28 50 Z"
              fill={deckFill}
            />
            {/* Fore turret */}
            <circle cx="76" cy="50" r="13" fill={hullStroke} />
            <line x1="44" y1="50" x2="72" y2="50" stroke={accentFill} strokeWidth="4" strokeLinecap="round" />
            {/* Bridge & radar mast */}
            <rect x="126" y="34" width="66" height="32" rx="6" fill={hullStroke} opacity={0.9} />
            <circle cx="159" cy="50" r="8" fill={deckFill} />
            {/* Aft helipad */}
            <circle cx="236" cy="50" r="14" fill="none" stroke={accentFill} strokeWidth="2.5" opacity={0.65} />
          </g>
        );
      case 'submarine':
        return (
          <g>
            {/* Teardrop sub hull */}
            <rect
              x="14"
              y="26"
              width="272"
              height="48"
              rx="24"
              fill={hullFill}
              stroke={hullStroke}
              strokeWidth="4"
            />
            <rect x="28" y="34" width="244" height="32" rx="16" fill={deckFill} />
            {/* Diving planes */}
            <rect x="52" y="16" width="18" height="10" rx="2" fill={hullStroke} />
            <rect x="52" y="74" width="18" height="10" rx="2" fill={hullStroke} />
            {/* Conning tower sail */}
            <rect x="116" y="36" width="54" height="28" rx="10" fill={hullStroke} />
            <circle cx="136" cy="50" r="6" fill={accentFill} opacity={0.85} />
            {/* Stern rudder */}
            <line x1="274" y1="30" x2="274" y2="70" stroke={accentFill} strokeWidth="3" />
          </g>
        );
      case 'destroyer':
        return (
          <g>
            <path
              d="M 10 50 C 28 24, 72 22, 118 22 L 176 26 C 186 28, 190 38, 190 50 C 190 62, 186 72, 176 74 L 118 78 C 72 78, 28 76, 10 50 Z"
              fill={hullFill}
              stroke={hullStroke}
              strokeWidth="4"
            />
            <path
              d="M 24 50 C 40 31, 78 30, 118 30 L 170 33 C 177 35, 180 42, 180 50 C 180 58, 177 65, 170 67 L 118 70 C 78 70, 40 69, 24 50 Z"
              fill={deckFill}
            />
            {/* Bow gun */}
            <circle cx="58" cy="50" r="10" fill={hullStroke} />
            <line x1="34" y1="50" x2="54" y2="50" stroke={accentFill} strokeWidth="4" strokeLinecap="round" />
            {/* Compact superstructure */}
            <rect x="94" y="35" width="48" height="30" rx="5" fill={hullStroke} opacity={0.9} />
            <rect x="108" y="42" width="20" height="16" rx="3" fill={deckFill} />
          </g>
        );
    }
  };

  return (
    <svg
      viewBox={`0 0 ${vbWidth} ${vbHeight}`}
      className={`w-full h-full select-none pointer-events-none ${ghost ? 'opacity-80' : ''} ${className}`}
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <g transform={dir === 'v' ? 'translate(100, 0) rotate(90)' : undefined}>
        {renderHorizontalShip()}
      </g>
    </svg>
  );
};
