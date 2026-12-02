import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Cpu, Sparkles } from 'lucide-react';
import {
  FLEET_SPECS,
  ShipId,
  ShotRecord,
  TOTAL_SHIP_CELLS,
} from '../engine/battleship';
import { BotShotCandidate, getTacticalHint } from '../engine/battleshipBot';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { formatDurationTr, formatShortDateTime } from '../utils/dateTime';
import { getDifficultyLabel } from '../utils/difficulty';

interface DetailedInfoPanelProps {
  myShots: ShotRecord[];
  enemyShots: ShotRecord[];
  enemySunkIds: ShipId[];
  mySunkIds: ShipId[];
  botDifficulty: number;
  allowTacticalHint: boolean;
  startedAtMs: number | null;
  endedAtMs: number | null;
  isGameOver: boolean;
  onHighlightCoord: (coord: string) => void;
}

export const DetailedInfoPanel: React.FC<DetailedInfoPanelProps> = ({
  myShots,
  enemyShots,
  enemySunkIds,
  mySunkIds,
  botDifficulty,
  allowTacticalHint,
  startedAtMs,
  endedAtMs,
  isGameOver,
  onHighlightCoord,
}) => {
  const isOnline = useOnlineStatus();
  const [candidates, setCandidates] = useState<BotShotCandidate[]>([]);
  const [copiedLog, setCopiedLog] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    setCandidates([]);
  }, [myShots.length]);

  useEffect(() => {
    if (isGameOver || startedAtMs === null) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isGameOver, startedAtMs]);

  const myHits = useMemo(
    () => myShots.filter((s) => s.result === 'hit' || s.result === 'sunk').length,
    [myShots],
  );
  const enemyHits = useMemo(
    () => enemyShots.filter((s) => s.result === 'hit' || s.result === 'sunk').length,
    [enemyShots],
  );
  const accuracyPct = myShots.length > 0 ? Math.round((myHits / myShots.length) * 100) : 0;

  const logText = useMemo(() => {
    const combined = [...myShots, ...enemyShots];
    if (combined.length === 0) return '';
    return myShots
      .map((s, idx) => {
        const resLabel =
          s.result === 'sunk' ? 'Battı' : s.result === 'hit' ? 'İsabet' : 'Karavana';
        return `${idx + 1}. ${s.coord} (${resLabel})`;
      })
      .join(' · ');
  }, [enemyShots, myShots]);

  const handleAnalyzeNow = () => {
    if (!allowTacticalHint || isGameOver) return;
    const hint = getTacticalHint(myShots);
    if (hint) {
      setCandidates(hint.candidates);
      onHighlightCoord(hint.coord);
    }
  };

  const handleCopyLog = () => {
    if (!navigator.clipboard || !logText) return;
    navigator.clipboard.writeText(logText).then(() => {
      setCopiedLog(true);
      window.setTimeout(() => setCopiedLog(false), 1600);
    });
  };

  const startedAtText = startedAtMs ? formatShortDateTime(startedAtMs) : '—';
  const durationEndMs =
    isGameOver && endedAtMs ? Math.max(startedAtMs ?? endedAtMs, endedAtMs) : nowMs;
  const elapsedDurationText = startedAtMs
    ? formatDurationTr(Math.max(0, durationEndMs - startedAtMs))
    : '—';

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-5 max-h-[380px] sm:max-h-[440px] short-landscape:max-h-none desktop:max-h-[min(460px,calc(100dvh-390px))]">
      {allowTacticalHint && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-amber-400">Olasılık Haritası Analizi</h2>
            <button
              type="button"
              onClick={handleAnalyzeNow}
              disabled={isGameOver}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 disabled:opacity-40 rounded-md transition-colors cursor-pointer touch-manipulation shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Hedef Analizi Yap</span>
            </button>
          </div>

          {candidates.length === 0 ? (
            <div className="p-3 rounded-lg bg-[#12151A] border border-white/6 text-xs text-gray-400">
              Kalan düşman gemilerinin sığabileceği olası kareleri hesaplamak için{' '}
              <strong className="text-gray-200">Hedef Analizi Yap</strong> düğmesine dokunun.
            </div>
          ) : (
            <div className="rounded-lg border border-white/8 overflow-hidden bg-[#12151A]">
              <div className="grid grid-cols-[1fr_90px] px-3 py-1.5 text-[11px] font-medium text-gray-500 border-b border-white/6">
                <span>Önerilen Kare</span>
                <span className="text-right">Yoğunluk Payı</span>
              </div>
              {candidates.map((cand) => (
                <button
                  key={cand.coord}
                  type="button"
                  onClick={() => onHighlightCoord(cand.coord)}
                  className="w-full grid grid-cols-[1fr_90px] items-center px-3 py-2 text-xs font-mono-tabular hover:bg-white/5 border-b border-white/4 last:border-b-0 text-left cursor-pointer"
                >
                  <span className="font-semibold text-gray-100">{cand.coord}</span>
                  <span className="text-right text-amber-300">
                    %{Math.max(1, Math.round(cand.probability * 100))}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {allowTacticalHint && <hr className="border-white/8" />}

      <section className="space-y-2.5">
        <h2 className="text-xs font-semibold text-amber-400">Savaş ve Filo Verileri</h2>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-[#12151A] border border-white/6">
            <span className="text-gray-500 block">Başlangıç Zamanı</span>
            <span className="font-mono-tabular text-xs sm:text-sm font-semibold text-gray-100">
              {startedAtText}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#12151A] border border-white/6">
            <span className="text-gray-500 block">Oynama Süresi</span>
            <span className="font-mono-tabular text-xs sm:text-sm font-semibold text-gray-100">
              {elapsedDurationText}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#12151A] border border-white/6">
            <span className="text-gray-500 block">Atış / İsabet Oranı</span>
            <span className="font-mono-tabular text-sm font-semibold text-gray-100">
              {myShots.length} atış · %{accuracyPct}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#12151A] border border-white/6">
            <span className="text-gray-500 block">Batırılan Gemiler</span>
            <span className="font-mono-tabular text-sm font-semibold text-gray-100">
              {enemySunkIds.length} / {FLEET_SPECS.length}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#12151A] border border-white/6">
            <span className="text-gray-500 block">Kalan Hedef Karesi</span>
            <span className="font-mono-tabular text-sm font-semibold text-amber-300">
              {Math.max(0, TOTAL_SHIP_CELLS - myHits)} / {TOTAL_SHIP_CELLS}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#12151A] border border-white/6">
            <span className="text-gray-500 block">Sağlam Filo Karesi</span>
            <span className="font-mono-tabular text-sm font-semibold text-emerald-300">
              {Math.max(0, TOTAL_SHIP_CELLS - enemyHits)} / {TOTAL_SHIP_CELLS} ({FLEET_SPECS.length - mySunkIds.length} gemi)
            </span>
          </div>
        </div>
      </section>

      <hr className="border-white/8" />

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-amber-400">Atış Kaydı</h2>
          {logText && (
            <button
              type="button"
              onClick={handleCopyLog}
              className="inline-flex items-center gap-1 text-xs text-gray-400 hover:text-white cursor-pointer"
            >
              {copiedLog ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedLog ? 'Kopyalandı' : 'Kopyala'}</span>
            </button>
          )}
        </div>
        <div className="p-2.5 rounded-lg bg-[#12151A] border border-white/6 font-mono-tabular text-[11px] text-gray-300 break-words">
          {logText || 'Henüz atış yapılmadı.'}
        </div>
      </section>

      <hr className="border-white/8" />

      <section className="space-y-2 pb-1">
        <h2 className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
          <Cpu className="w-3.5 h-3.5" />
          <span>Sistem Durumu</span>
        </h2>
        <div className="p-3 rounded-lg bg-[#12151A] border border-white/6 space-y-1.5 text-xs text-gray-300">
          <div className="flex items-center justify-between gap-2">
            <span className="text-gray-500">Yapay Zekâ Motoru</span>
            <span className="font-medium">Olasılık Haritası ({getDifficultyLabel(botDifficulty)})</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-gray-500">Ağ Durumu</span>
            <span>{isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
          </div>
        </div>
      </section>
    </div>
  );
};
