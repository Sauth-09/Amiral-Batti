import React from 'react';
import { X, RotateCcw, BookOpen, Hash, Scale } from 'lucide-react';
import { AppSettings, BoardTheme, DEFAULT_SETTINGS } from '../types/settings';
import { PWAInstallButton } from './PWAInstallButton';
import { InfoTopic } from './InfoModal';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
  onOpenInfo: (topic: Exclude<InfoTopic, null>) => void;
  onClose: () => void;
}

const ToggleRow: React.FC<{
  label: string;
  description: string;
  checked: boolean;
  onToggle: (val: boolean) => void;
}> = ({ label, description, checked, onToggle }) => (
  <button
    type="button"
    onClick={() => onToggle(!checked)}
    className="w-full flex items-center justify-between gap-4 py-3 text-left border-b border-white/6 last:border-b-0 cursor-pointer"
    role="switch"
    aria-checked={checked}
  >
    <div className="min-w-0">
      <p className="text-sm font-medium text-gray-100">{label}</p>
      <p className="text-xs text-gray-400 mt-0.5">{description}</p>
    </div>
    <span
      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border border-transparent transition-colors ${
        checked ? 'bg-amber-400' : 'bg-[#2B323D]'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full bg-[#12151A] shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0.5'
        } mt-0.5`}
      />
    </span>
  </button>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onChange,
  onOpenInfo,
  onClose,
}) => {
  if (!open) return null;

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="w-full max-w-lg bg-[#1C2129] border border-white/10 rounded-t-2xl sm:rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[94dvh] sm:max-h-[90dvh]"
      >
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10 shrink-0">
          <h2 id="settings-modal-title" className="font-display text-lg sm:text-xl font-semibold text-gray-100">
            Ayarlar
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-100 hover:bg-white/5 transition-colors cursor-pointer"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 overflow-y-auto">
          <section className="space-y-4">
            <h3 className="text-xs font-semibold text-amber-400">Bilgisayar Ayarları</h3>

            <div>
              <label className="block text-sm font-medium text-gray-100 mb-2">
                Bilgisayarın Oyun Tarzı
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#12151A] rounded-lg border border-white/6">
                {[
                  { value: 0, label: 'Keskin Atış' },
                  { value: 0.15, label: 'Dengeli' },
                  { value: 0.45, label: 'Sürprizli' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => update('temperature', opt.value)}
                    className={`min-h-[40px] py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      Math.abs(settings.temperature - opt.value) < 0.05
                        ? 'bg-[#262C36] text-white shadow-sm'
                        : 'text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-100 mb-2">
                Bilgisayarın Atış Hızı
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#12151A] rounded-lg border border-white/6">
                {[
                  { value: 0, label: 'Hızlı' },
                  { value: 400, label: 'Normal' },
                  { value: 850, label: 'Sakin' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => update('botDelayMs', opt.value)}
                    className={`min-h-[40px] py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      settings.botDelayMs === opt.value
                        ? 'bg-[#262C36] text-white shadow-sm'
                        : 'text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <hr className="border-white/8" />

          <section className="space-y-4">
            <h3 className="text-xs font-semibold text-amber-400">Deniz Haritası ve Görünüm</h3>

            <div>
              <label className="block text-sm font-medium text-gray-100 mb-2">Harita Teması</label>
              <div className="grid grid-cols-2 min-[380px]:grid-cols-4 gap-1.5 p-1 bg-[#12151A] rounded-lg border border-white/6">
                {(
                  [
                    { value: 'navy', label: 'Donanma' },
                    { value: 'slate', label: 'Kayrak' },
                    { value: 'radar', label: 'Radar' },
                    { value: 'abyss', label: 'Derin Su' },
                  ] as { value: BoardTheme; label: string }[]
                ).map((th) => (
                  <button
                    key={th.value}
                    type="button"
                    onClick={() => update('boardTheme', th.value)}
                    className={`min-h-[40px] py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      settings.boardTheme === th.value
                        ? 'bg-[#262C36] text-white shadow-sm'
                        : 'text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    {th.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <ToggleRow
                label="Kare Koordinatları (A–J / 1–10)"
                description="Haritanın kenarındaki sütun harflerini ve satır numaralarını gösterir"
                checked={settings.showCoordinates}
                onToggle={(v) => update('showCoordinates', v)}
              />
              <ToggleRow
                label="Son Atışı Vurgula"
                description="Yapılan son atış karesinin çevresini belirginleştirir"
                checked={settings.showLastShot}
                onToggle={(v) => update('showLastShot', v)}
              />
              <ToggleRow
                label="2 Kişilik Modda Gizlilik Perdesi"
                description="Aynı ekranda oynarken oyuncular arası geçişte gemileri gizler"
                checked={settings.autoPassCurtain}
                onToggle={(v) => update('autoPassCurtain', v)}
              />
              <ToggleRow
                label="Kazanma Şansını Üstte Göster"
                description="Bilgisayar maçında kalan filo gücüne göre üstte oran gösterir"
                checked={settings.showWinChanceInHeader}
                onToggle={(v) => update('showWinChanceInHeader', v)}
              />
            </div>
          </section>

          <hr className="border-white/8" />

          <section>
            <h3 className="text-xs font-semibold text-amber-400 mb-2">Ses</h3>
            <ToggleRow
              label="Atış, İsabet ve Su Efektleri"
              description="Gemi yerleştirme, karavana ve isabet ses efektleri"
              checked={settings.soundMove}
              onToggle={(v) => update('soundMove', v)}
            />
            <ToggleRow
              label="Gemi Batma ve Oyun Sonu Uyarıları"
              description="Bir gemi battığında veya maç tamamlandığında sesli uyarı"
              checked={settings.soundAlerts}
              onToggle={(v) => update('soundAlerts', v)}
            />
          </section>

          <hr className="border-white/8" />

          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-amber-400">Cihaz ve Kurulum</h3>
            <PWAInstallButton />
          </section>

          <hr className="border-white/8" />

          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-amber-400">Bilgi ve Kurallar</h3>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onOpenInfo('rules')}
                className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#12151A] hover:bg-[#262C36] border border-white/10 text-xs font-medium text-gray-200 transition-colors cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>Kurallar</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenInfo('notation')}
                className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#12151A] hover:bg-[#262C36] border border-white/10 text-xs font-medium text-gray-200 transition-colors cursor-pointer"
              >
                <Hash className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>Koordinatlar</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenInfo('license')}
                className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#12151A] hover:bg-[#262C36] border border-white/10 text-xs font-medium text-gray-200 transition-colors cursor-pointer"
              >
                <Scale className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>Lisans</span>
              </button>
            </div>
          </section>

          <p className="pt-1 text-center text-[11px] font-medium tracking-wider text-gray-500">
            Powered by S.ERKUT
          </p>
        </div>

        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-white/10 bg-[#171B22] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onChange(DEFAULT_SETTINGS)}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-400 hover:text-gray-100 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Varsayılana Dön</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-5 py-2 text-sm font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
          >
            Tamam
          </button>
        </div>
      </div>
    </div>
  );
};
