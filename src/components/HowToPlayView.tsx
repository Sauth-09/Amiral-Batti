import React, { useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  ArrowLeft,
  CheckCircle2,
  Compass,
  Crosshair,
  Flame,
  Lightbulb,
  Plus,
  RotateCcw,
  RotateCw,
  Shield,
  Shuffle,
  Trash2,
} from 'lucide-react';
import {
  canPlaceShip,
  coordToRowCol,
  FLEET_SPECS,
  generateRandomFleet,
  getShipCells,
  PlacedShip,
  resolveShotOnFleet,
  rowColToCoord,
  SHIP_SPEC_MAP,
  ShipDirection,
  ShipId,
  ShotRecord,
  TOTAL_SHIP_CELLS,
  validateFleet,
} from '../engine/battleship';
import { BoardTheme } from '../types/settings';
import { soundEngine } from '../utils/sound';
import { BattleshipGrid } from './BattleshipGrid';
import { ShipGraphic } from './ShipGraphic';

type TutorialStep = 'rules' | 'setup' | 'battle' | 'tactics';

interface HowToPlayViewProps {
  boardTheme: BoardTheme;
  soundEnabled: boolean;
  onBackHome: () => void;
  onNewGame: () => void;
}

const STEPS: { id: TutorialStep; label: string; shortLabel: string }[] = [
  { id: 'rules', label: '1. Kurallar ve Filo', shortLabel: '1. Kurallar' },
  { id: 'setup', label: '2. Filo Dizme', shortLabel: '2. Filo Dizme' },
  { id: 'battle', label: '3. Atış Pratiği', shortLabel: '3. Atış Pratiği' },
  { id: 'tactics', label: '4. Taktikler', shortLabel: '4. Taktikler' },
];

const SAMPLE_RULES_FLEET: PlacedShip[] = [
  { id: 'carrier', row: 1, col: 1, dir: 'h' },
  { id: 'battleship', row: 3, col: 7, dir: 'v' },
  { id: 'cruiser', row: 5, col: 2, dir: 'h' },
  { id: 'submarine', row: 7, col: 5, dir: 'h' },
  { id: 'destroyer', row: 8, col: 1, dir: 'v' },
];

const SAMPLE_RULES_SHOTS: ShotRecord[] = [
  { shooter: '1', coord: 'A1', index: 0, result: 'miss' },
  { shooter: '1', coord: 'D2', index: 13, result: 'hit' },
  { shooter: '1', coord: 'C6', index: 52, result: 'sunk', sunkShipId: 'cruiser' },
  { shooter: '1', coord: 'D6', index: 53, result: 'sunk', sunkShipId: 'cruiser' },
  { shooter: '1', coord: 'E6', index: 54, result: 'sunk', sunkShipId: 'cruiser' },
  { shooter: '1', coord: 'I4', index: 38, result: 'miss' },
];

const PRACTICE_DRILL_FLEETS: PlacedShip[][] = [
  [
    { id: 'cruiser', row: 3, col: 3, dir: 'h' }, // D4, E4, F4
    { id: 'destroyer', row: 6, col: 6, dir: 'v' }, // G7, G8
  ],
  [
    { id: 'cruiser', row: 2, col: 6, dir: 'v' }, // G3, G4, G5
    { id: 'destroyer', row: 7, col: 2, dir: 'h' }, // C8, D8
  ],
  [
    { id: 'cruiser', row: 5, col: 1, dir: 'h' }, // B6, C6, D6
    { id: 'destroyer', row: 2, col: 4, dir: 'v' }, // E3, E4
  ],
];

export const HowToPlayView: React.FC<HowToPlayViewProps> = ({
  boardTheme,
  soundEnabled,
  onBackHome,
  onNewGame,
}) => {
  const [step, setStep] = useState<TutorialStep>('rules');

  // Step 2: Interactive fleet placement state
  const [practiceFleet, setPracticeFleet] = useState<PlacedShip[]>([]);
  const [selectedShipId, setSelectedShipId] = useState<ShipId | null>(FLEET_SPECS[0].id);
  const [placementDir, setPlacementDir] = useState<ShipDirection>('h');
  const [setupFeedback, setSetupFeedback] = useState<string>(
    'Aşağıdaki listeden bir gemi seçin ve haritada yerleştirmek istediğiniz kareye tıklayın.',
  );

  // Step 3: Interactive battle firing drill state
  const [drillIdx, setDrillIdx] = useState<number>(0);
  const [drillShots, setDrillShots] = useState<ShotRecord[]>([]);
  const [drillHint, setDrillHint] = useState<string | null>(null);
  const [drillFeedback, setDrillFeedback] = useState<string>(
    'Haritada gizlenmiş 2 düşman gemisini (Kruvazör 3 kare, Muhrip 2 kare) bularak batırın.',
  );

  const practiceEnemyFleet = PRACTICE_DRILL_FLEETS[drillIdx % PRACTICE_DRILL_FLEETS.length];

  const practiceCellCount = useMemo(
    () => practiceFleet.reduce((sum, s) => sum + SHIP_SPEC_MAP[s.id].size, 0),
    [practiceFleet],
  );
  const isPracticeFleetValid = useMemo(() => validateFleet(practiceFleet), [practiceFleet]);

  const drillSunkShips = useMemo(() => {
    const sunkIds = new Set(
      drillShots
        .filter((s) => s.result === 'sunk' && s.sunkShipId)
        .map((s) => s.sunkShipId as ShipId),
    );
    return practiceEnemyFleet.filter((ship) => sunkIds.has(ship.id));
  }, [drillShots, practiceEnemyFleet]);

  const drillComplete = drillSunkShips.length === practiceEnemyFleet.length;
  const lastDrillShot = drillShots.length > 0 ? drillShots[drillShots.length - 1] : null;

  useEffect(() => {
    if (step !== 'setup') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'r' || e.key === 'R') {
        setPlacementDir((d) => (d === 'h' ? 'v' : 'h'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step]);

  const handlePlacePracticeShip = (row: number, col: number) => {
    if (!selectedShipId) return;
    const candidate: PlacedShip = {
      id: selectedShipId,
      row,
      col,
      dir: placementDir,
    };
    if (!canPlaceShip(practiceFleet, candidate, selectedShipId)) {
      setSetupFeedback(
        'Bu konuma gemi yerleştirilemiyor: harita dışına taşmamalı ve başka gemiyle çakışmamalı.',
      );
      return;
    }

    const nextFleet = [...practiceFleet.filter((s) => s.id !== selectedShipId), candidate];
    setPracticeFleet(nextFleet);
    const placedIds = new Set(nextFleet.map((s) => s.id));
    const nextUnplaced = FLEET_SPECS.find((s) => !placedIds.has(s.id));
    setSelectedShipId(nextUnplaced ? nextUnplaced.id : null);

    if (validateFleet(nextFleet)) {
      setSetupFeedback('Harika! 5 geminin tamamı kurallara uygun şekilde yerleştirildi.');
    } else if (nextUnplaced) {
      setSetupFeedback(
        `${SHIP_SPEC_MAP[selectedShipId].name} yerleştirildi. Sırada: ${nextUnplaced.name} (${nextUnplaced.size} kare).`,
      );
    }
  };

  const handlePickPracticeShip = (shipId: ShipId) => {
    setSelectedShipId(shipId);
    setSetupFeedback(
      `${SHIP_SPEC_MAP[shipId].name} seçildi. Yeni bir kareye tıklayarak konumunu değiştirebilirsiniz.`,
    );
  };

  const handleRandomPracticeFleet = () => {
    setPracticeFleet(generateRandomFleet());
    setSelectedShipId(null);
    setSetupFeedback('Filonuz rastgele dizildi. İsterseniz gemilere tıklayıp yerini değiştirebilirsiniz.');
  };

  const handleClearPracticeFleet = () => {
    setPracticeFleet([]);
    setSelectedShipId(FLEET_SPECS[0].id);
    setSetupFeedback('Harita temizlendi. Uçak Gemisi ile yeniden dizmeye başlayabilirsiniz.');
  };

  const handleFireDrillShot = (coord: string) => {
    if (drillComplete) return;
    const resolved = resolveShotOnFleet(practiceEnemyFleet, drillShots, coord, '1');
    if (!resolved) return;

    const nextShots = [...drillShots, resolved];
    setDrillShots(nextShots);
    setDrillHint(null);

    const sunkAfterShot = new Set(
      nextShots
        .filter((s) => s.result === 'sunk' && s.sunkShipId)
        .map((s) => s.sunkShipId as ShipId),
    );
    const allSunk = sunkAfterShot.size === practiceEnemyFleet.length;

    if (soundEnabled) {
      if (allSunk) {
        soundEngine.play('gameover');
      } else {
        soundEngine.play(resolved.result);
      }
    }

    if (allSunk) {
      setDrillFeedback(
        `Tebrikler! ${coord} atışıyla tüm pratik gemileri ${nextShots.length} atışta batırdınız.`,
      );
      return;
    }

    if (resolved.result === 'sunk' && resolved.sunkShipId) {
      setDrillFeedback(
        `${coord} → ${SHIP_SPEC_MAP[resolved.sunkShipId].name} Battı! Kalan gemiyi aramaya devam edin.`,
      );
    } else if (resolved.result === 'hit') {
      setDrillFeedback(
        `${coord} → İsabet! Gemi yatay veya dikey uzanıyor; komşu kareleri (üst, alt, sol, sağ) deneyin.`,
      );
    } else {
      setDrillFeedback(`${coord} → Karavana (Su). Burada gemi yok, başka bir koordinat seçin.`);
    }
  };

  const handleDrillHint = () => {
    if (drillComplete) return;
    const shotCoords = new Set(drillShots.map((s) => s.coord));
    const sunkIds = new Set(
      drillShots
        .filter((s) => s.result === 'sunk' && s.sunkShipId)
        .map((s) => s.sunkShipId as ShipId),
    );

    // 1. If there is an active hit on a ship that is not yet sunk, suggest an unshot orthogonal neighbor
    const activeHits = drillShots.filter((s) => {
      if (s.result !== 'hit') return false;
      const shipAtHit = practiceEnemyFleet.find((ship) => getShipCells(ship).includes(s.index));
      return shipAtHit ? !sunkIds.has(shipAtHit.id) : true;
    });

    for (const hit of activeHits) {
      const rc = coordToRowCol(hit.coord);
      if (!rc) continue;
      const neighbors = [
        [rc.row - 1, rc.col],
        [rc.row + 1, rc.col],
        [rc.row, rc.col - 1],
        [rc.row, rc.col + 1],
      ];
      for (const [nr, nc] of neighbors) {
        if (nr >= 0 && nr < 10 && nc >= 0 && nc < 10) {
          const candidateCoord = rowColToCoord(nr, nc);
          if (!shotCoords.has(candidateCoord)) {
            setDrillHint(candidateCoord);
            setDrillFeedback(
              `İpucu: ${hit.coord} isabetinin komşusu ${candidateCoord} karesini hedef alabilirsiniz.`,
            );
            return;
          }
        }
      }
    }

    // 2. Otherwise suggest a target cell from the remaining hidden ships so the learner progresses smoothly
    for (const ship of practiceEnemyFleet) {
      if (sunkIds.has(ship.id)) continue;
      for (const idx of getShipCells(ship)) {
        const row = Math.floor(idx / 10);
        const col = idx % 10;
        const coord = rowColToCoord(row, col);
        if (!shotCoords.has(coord)) {
          setDrillHint(coord);
          setDrillFeedback(`İpucu: ${coord} koordinatına atış yapmayı deneyin.`);
          return;
        }
      }
    }
  };

  const handleResetDrill = (rotateLayout = true) => {
    if (rotateLayout) {
      setDrillIdx((prev) => (prev + 1) % PRACTICE_DRILL_FLEETS.length);
    }
    setDrillShots([]);
    setDrillHint(null);
    setDrillFeedback(
      'Harita sıfırlandı. Gizlenen 2 düşman gemisini (Kruvazör 3 kare, Muhrip 2 kare) batırın.',
    );
  };

  const currentStepIdx = STEPS.findIndex((s) => s.id === step);

  return (
    <div className="max-w-5xl mx-auto space-y-4 sm:space-y-5">
      {/* Header Card */}
      <section className="rounded-2xl bg-[#1C2129] border border-white/8 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackHome}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#12151A] hover:bg-[#262C36] border border-white/8 text-gray-300 hover:text-white transition-colors shrink-0 cursor-pointer"
            aria-label="Ana Sayfaya Dön"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-gray-100">
              Amiral Battı Nasıl Oynanır
            </h1>
            <p className="text-xs sm:text-sm text-gray-400 mt-0.5">
              Kurallar, gemi yerleşimi, atış işaretleri ve kazanma taktikleri
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onNewGame}
          className="min-h-[42px] px-4 py-2 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Hemen Oyna</span>
        </button>
      </section>

      {/* Step Navigation Bar */}
      <div
        role="tablist"
        aria-label="Öğretici adımları"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-xl bg-[#1C2129] border border-white/8"
      >
        {STEPS.map((item) => {
          const active = step === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStep(item.id)}
              className={`min-h-[40px] px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-amber-400 text-[#12151A] font-semibold'
                  : 'text-gray-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <span className="sm:hidden">{item.shortLabel}</span>
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Step 1: Rules & Fleet */}
      {step === 'rules' && (
        <section className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-4 items-start">
          <div className="rounded-2xl bg-[#1C2129] border border-white/8 p-4 sm:p-5 space-y-4">
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-semibold text-gray-100">
                Oyunun Amacı ve Temel Kurallar
              </h2>
              <p className="text-sm text-gray-300 leading-relaxed">
                Her iki kaptan da kendi <strong>10×10</strong> deniz haritasına toplam{' '}
                <strong className="font-mono-tabular text-amber-300">5 gemi (17 kare)</strong>{' '}
                gizler. Oyuncular sırayla rakip haritasındaki koordinatlara (örneğin{' '}
                <span className="font-mono-tabular text-amber-300">B4</span> veya{' '}
                <span className="font-mono-tabular text-amber-300">H9</span>) atış yapar. Rakibin
                tüm gemilerini ilk batıran oyunu kazanır.
              </p>
            </div>

            <div className="space-y-2 pt-2 border-t border-white/8">
              <h3 className="text-xs font-semibold text-gray-400">
                Standart Filo (5 Gemi · 17 Kare)
              </h3>
              <div className="divide-y divide-white/6 rounded-xl bg-[#12151A] border border-white/6">
                {FLEET_SPECS.map((spec) => (
                  <div
                    key={spec.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="shrink-0 flex items-center"
                        style={{ width: `${spec.size * 18}px`, height: '18px' }}
                      >
                        <ShipGraphic id={spec.id} dir="h" />
                      </div>
                      <span className="text-sm font-medium text-gray-100 truncate">
                        {spec.name}
                      </span>
                    </div>
                    <span className="text-xs font-mono-tabular text-amber-300 shrink-0">
                      {spec.size} kare
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-white/8 text-xs sm:text-sm text-gray-300">
              <p className="font-semibold text-gray-100">Atış İşaretleri</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="p-2.5 rounded-lg bg-[#12151A] border border-white/6 flex items-center gap-2.5">
                  <span className="w-3 h-3 rounded-full bg-slate-300/50 border border-slate-200/75 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-gray-100">Karavana</p>
                    <p className="text-[11px] text-gray-400">Boş su</p>
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#12151A] border border-white/6 flex items-center gap-2.5">
                  <Flame className="w-4 h-4 text-amber-400 fill-orange-500/75 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-gray-100">İsabet</p>
                    <p className="text-[11px] text-gray-400">Gemi vuruldu</p>
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#12151A] border border-white/6 flex items-center gap-2.5">
                  <Flame className="w-4 h-4 text-red-400 fill-red-500/70 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-gray-100">Battı</p>
                    <p className="text-[11px] text-gray-400">Gemi açılır</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#1C2129] border border-white/8 p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-gray-400">
              <span className="font-semibold text-gray-200 flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-amber-400" />
                <span>Örnek Harita Görünümü</span>
              </span>
              <span className="font-mono-tabular">A–J · 1–10</span>
            </div>

            <div className="w-full max-w-[400px] mx-auto">
              <BattleshipGrid
                mode="defense"
                ships={SAMPLE_RULES_FLEET}
                shots={SAMPLE_RULES_SHOTS}
                boardTheme={boardTheme}
                showCoordinates
                showLastShot
                lastShotCoord="E6"
                disabled
              />
            </div>

            <p className="text-xs text-gray-400 leading-relaxed">
              Yukarıdaki örnekte <span className="font-mono-tabular text-gray-200">C6–E6</span>{' '}
              üzerindeki Kruvazörün tüm kareleri vurulduğu için kırmızı alevle battı;{' '}
              <span className="font-mono-tabular text-gray-200">D2</span> ise henüz batmamış bir
              isabeti gösterir.
            </p>
          </div>
        </section>
      )}

      {/* Step 2: Interactive Fleet Setup Practice */}
      {step === 'setup' && (
        <section className="grid grid-cols-1 lg:grid-cols-[420px_1fr] xl:grid-cols-[460px_1fr] gap-4 sm:gap-5 items-start">
          <div className="w-full max-w-[460px] mx-auto lg:max-w-none">
            <BattleshipGrid
              mode="setup"
              ships={practiceFleet}
              shots={[]}
              boardTheme={boardTheme}
              showCoordinates
              selectedShipId={selectedShipId}
              placementDir={placementDir}
              onPlaceShip={handlePlacePracticeShip}
              onPickShip={handlePickPracticeShip}
            />
          </div>

          <div className="rounded-2xl bg-[#1C2129] border border-white/8 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold text-gray-100">
                  Filonu Kendin Yerleştir
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Gemiler harita dışına taşamaz ve üst üste binemez.
                </p>
              </div>
              <span className="text-xs font-mono-tabular text-amber-300 font-semibold">
                {practiceFleet.length} / 5 gemi · {practiceCellCount} / {TOTAL_SHIP_CELLS} kare
              </span>
            </div>

            <div
              className={`p-3 rounded-xl border text-xs sm:text-sm leading-relaxed ${
                isPracticeFleetValid
                  ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                  : 'bg-[#12151A] border-white/8 text-gray-300'
              }`}
            >
              {isPracticeFleetValid && (
                <CheckCircle2 className="w-4 h-4 inline-block mr-1.5 -mt-0.5 text-emerald-400" />
              )}
              {setupFeedback}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPlacementDir((d) => (d === 'h' ? 'v' : 'h'))}
                className="min-h-[40px] px-3 py-2 inline-flex items-center gap-1.5 rounded-lg bg-[#12151A] hover:bg-[#262C36] border border-white/10 text-xs font-medium text-gray-100 transition-colors cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5 text-amber-400" />
                <span>Yön: {placementDir === 'h' ? 'Yatay' : 'Dikey'} (R)</span>
              </button>

              <button
                type="button"
                onClick={handleRandomPracticeFleet}
                className="min-h-[40px] px-3 py-2 inline-flex items-center gap-1.5 rounded-lg bg-[#12151A] hover:bg-[#262C36] border border-white/10 text-xs font-medium text-gray-100 transition-colors cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5 text-amber-400" />
                <span>Rastgele Diz</span>
              </button>

              <button
                type="button"
                onClick={handleClearPracticeFleet}
                className="min-h-[40px] px-3 py-2 inline-flex items-center gap-1.5 rounded-lg bg-[#12151A] hover:bg-[#262C36] border border-white/10 text-xs font-medium text-gray-300 hover:text-white transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Temizle</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {FLEET_SPECS.map((spec) => {
                const placed = practiceFleet.find((s) => s.id === spec.id);
                const selected = selectedShipId === spec.id;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() => setSelectedShipId(spec.id)}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-amber-400/15 border-amber-400/60 text-white'
                        : placed
                          ? 'bg-[#12151A] border-emerald-500/30 text-gray-200 hover:bg-[#262C36]'
                          : 'bg-[#12151A] border-white/8 text-gray-300 hover:bg-[#262C36]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="shrink-0 flex items-center"
                        style={{ width: `${spec.size * 14}px`, height: '16px' }}
                      >
                        <ShipGraphic id={spec.id} dir="h" />
                      </div>
                      <span className="text-xs sm:text-sm font-medium truncate">{spec.name}</span>
                    </div>
                    <span className="text-xs font-mono-tabular text-gray-400 shrink-0">
                      {placed
                        ? `${rowColToCoord(placed.row, placed.col)} · ${placed.dir === 'h' ? 'Yatay' : 'Dikey'}`
                        : `${spec.size} kare`}
                    </span>
                  </button>
                );
              })}
            </div>

            {isPracticeFleetValid && (
              <button
                type="button"
                onClick={() => setStep('battle')}
                className="min-h-[44px] w-full px-4 py-2.5 text-sm font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 rounded-xl transition-colors cursor-pointer"
              >
                Harika! Şimdi Atış Pratiğine Geç
              </button>
            )}
          </div>
        </section>
      )}

      {/* Step 3: Interactive Battle & Shooting Practice */}
      {step === 'battle' && (
        <section className="grid grid-cols-1 lg:grid-cols-[420px_1fr] xl:grid-cols-[460px_1fr] gap-4 sm:gap-5 items-start">
          <div className="w-full max-w-[460px] mx-auto lg:max-w-none">
            <BattleshipGrid
              mode="attack"
              ships={drillComplete ? practiceEnemyFleet : []}
              sunkShips={drillSunkShips}
              shots={drillShots}
              boardTheme={boardTheme}
              showCoordinates
              showLastShot
              hintCoord={drillHint}
              lastShotCoord={lastDrillShot?.coord ?? null}
              disabled={drillComplete}
              onFireShot={handleFireDrillShot}
            />
          </div>

          <div className="rounded-2xl bg-[#1C2129] border border-white/8 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold text-gray-100">
                  Hedef Avlama Pratiği
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Karelere tıklayarak ateş edin. Bir isabet aldığınızda komşu karelere yönelin.
                </p>
              </div>
              <span className="text-xs font-mono-tabular text-amber-300 font-semibold">
                {drillSunkShips.length} / {practiceEnemyFleet.length} gemi · {drillShots.length}{' '}
                atış
              </span>
            </div>

            <div
              className={`p-3 rounded-xl border text-xs sm:text-sm leading-relaxed ${
                drillComplete
                  ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                  : lastDrillShot?.result === 'hit' || lastDrillShot?.result === 'sunk'
                    ? 'bg-amber-500/12 border-amber-400/35 text-amber-200'
                    : 'bg-[#12151A] border-white/8 text-gray-300'
              }`}
            >
              {drillFeedback}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-gray-400">Gizli Pratik Hedefleri</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {practiceEnemyFleet.map((ship) => {
                  const spec = SHIP_SPEC_MAP[ship.id];
                  const sunk = drillSunkShips.some((s) => s.id === ship.id);
                  return (
                    <div
                      key={ship.id}
                      className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                        sunk
                          ? 'bg-red-500/10 border-red-500/30 text-red-200'
                          : 'bg-[#12151A] border-white/8 text-gray-200'
                      }`}
                    >
                      <span className="text-xs sm:text-sm font-medium">
                        {spec.name} ({spec.size} kare)
                      </span>
                      <span className="text-xs font-mono-tabular">
                        {sunk ? 'Battı' : 'Gizli'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDrillHint}
                disabled={drillComplete}
                className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-lg bg-[#12151A] hover:bg-[#262C36] border border-white/10 text-xs font-medium text-amber-300 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Taktik İpucu Göster</span>
              </button>

              <button
                type="button"
                onClick={() => handleResetDrill(true)}
                className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-lg bg-[#12151A] hover:bg-[#262C36] border border-white/10 text-xs font-medium text-gray-200 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                <span>Yeni Pratik Haritası</span>
              </button>
            </div>

            {drillComplete && (
              <button
                type="button"
                onClick={() => setStep('tactics')}
                className="min-h-[44px] w-full px-4 py-2.5 text-sm font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 rounded-xl transition-colors cursor-pointer"
              >
                Taktikler ve Oyun Modlarına Geç
              </button>
            )}
          </div>
        </section>
      )}

      {/* Step 4: Tactics & Game Modes */}
      {step === 'tactics' && (
        <section className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#1C2129] border border-white/8 p-4 sm:p-5 space-y-2">
              <div className="w-9 h-9 rounded-lg bg-[#12151A] border border-white/8 flex items-center justify-center">
                <Crosshair className="w-4 h-4 text-amber-400" />
              </div>
              <h2 className="text-base font-semibold text-gray-100">01. Dama Taraması</h2>
              <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                En küçük gemi olan Muhrip 2 kare kapladığı için dama tahtası gibi bir kare atlayarak
                ateş etmek, haritanın yalnızca yarısını tarayarak tüm gemilere denk gelmenizi
                sağlar.
              </p>
            </div>

            <div className="rounded-2xl bg-[#1C2129] border border-white/8 p-4 sm:p-5 space-y-2">
              <div className="w-9 h-9 rounded-lg bg-[#12151A] border border-white/8 flex items-center justify-center">
                <Flame className="w-4 h-4 text-amber-400" />
              </div>
              <h2 className="text-base font-semibold text-gray-100">02. Avlama ve Batırma</h2>
              <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                İsabet yakaladığınızda hemen üst, alt, sol ve sağ komşulara ateş edin. İkinci isabeti
                bulduğunuzda geminin yatay mı dikey mi durduğu ortaya çıkar; o doğrultudan devam
                edin.
              </p>
            </div>

            <div className="rounded-2xl bg-[#1C2129] border border-white/8 p-4 sm:p-5 space-y-2">
              <div className="w-9 h-9 rounded-lg bg-[#12151A] border border-white/8 flex items-center justify-center">
                <Shield className="w-4 h-4 text-amber-400" />
              </div>
              <h2 className="text-base font-semibold text-gray-100">03. Dengeli Filo Dizilimi</h2>
              <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                Tüm gemilerinizi aynı köşeye ya da yalnızca kenarlara yığmayın. Yatay ve dikey
                yerleşimleri karıştırarak rakibin olasılık tahminini zorlaştırın.
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#1C2129] border border-white/8 p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Anchor className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="text-base font-semibold text-gray-100">
                Uygulamadaki Oyun Modları ve Süreler
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs sm:text-sm">
              <div className="p-3.5 rounded-xl bg-[#12151A] border border-white/6 space-y-1">
                <p className="font-semibold text-gray-100">Bilgisayara Karşı</p>
                <p className="text-gray-400 leading-relaxed">
                  Kolay, Orta, Zor ve Usta seviyelerinde olasılık yoğunluğu tabanlı yapay zekâ ile
                  internetsiz de oynayabilirsiniz.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#12151A] border border-white/6 space-y-1">
                <p className="font-semibold text-gray-100">Aynı Ekran (2 Kişilik)</p>
                <p className="text-gray-400 leading-relaxed">
                  Tek cihazda gizlilik perdesi korumasıyla önce filolarınızı dizer, ardından sırayla
                  atış yaparsınız.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#12151A] border border-white/6 space-y-1">
                <p className="font-semibold text-gray-100">Online Çok Oyunculu</p>
                <p className="text-gray-400 leading-relaxed">
                  Oda bağlantısı veya arkadaş davetiyle gizli filonuzu kilitleyip canlı saat ve
                  sohbetle yarışabilirsiniz.
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-gray-400">
                Süre seçenekleri: <span className="font-mono-tabular text-gray-200">Süresiz</span> ·{' '}
                <span className="font-mono-tabular text-gray-200">3+2</span> ·{' '}
                <span className="font-mono-tabular text-gray-200">5+0</span> ·{' '}
                <span className="font-mono-tabular text-gray-200">10+0</span>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onBackHome}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#12151A] hover:bg-[#262C36] border border-white/10 text-xs sm:text-sm font-medium text-gray-200 transition-colors cursor-pointer"
                >
                  Ana Sayfaya Dön
                </button>
                <button
                  type="button"
                  onClick={onNewGame}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-xs sm:text-sm font-semibold text-[#12151A] inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>İlk Maçına Başla</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Prev / Next Step Controls */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          disabled={currentStepIdx <= 0}
          onClick={() => {
            if (currentStepIdx > 0) setStep(STEPS[currentStepIdx - 1].id);
          }}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1C2129] hover:bg-[#262C36] border border-white/8 text-xs sm:text-sm font-medium text-gray-200 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          Önceki Adım
        </button>

        <span className="text-xs font-mono-tabular text-gray-400">
          Adım {currentStepIdx + 1} / {STEPS.length}
        </span>

        {currentStepIdx < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={() => setStep(STEPS[currentStepIdx + 1].id)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-xs sm:text-sm font-semibold text-[#12151A] transition-colors cursor-pointer"
          >
            Sonraki Adım
          </button>
        ) : (
          <button
            type="button"
            onClick={onNewGame}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-xs sm:text-sm font-semibold text-[#12151A] transition-colors cursor-pointer"
          >
            Yeni Oyun Başlat
          </button>
        )}
      </div>
    </div>
  );
};
