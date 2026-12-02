import React from 'react';
import { X } from 'lucide-react';

export type InfoTopic = 'rules' | 'notation' | 'license' | null;

interface InfoModalProps {
  topic: InfoTopic;
  onClose: () => void;
}

export const InfoModal: React.FC<InfoModalProps> = ({ topic, onClose }) => {
  if (!topic) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg bg-[#1C2129] border border-white/10 rounded-t-2xl sm:rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[88dvh]"
      >
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10 shrink-0">
          <h2 className="font-display text-lg sm:text-xl font-semibold text-gray-100">
            {topic === 'rules' && 'Klasik Amiral Battı Kuralları'}
            {topic === 'notation' && 'Koordinat Sistemi'}
            {topic === 'license' && 'Lisans ve Motor Bilgisi'}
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

        <div className="p-4 sm:p-6 text-sm text-gray-300 leading-relaxed space-y-3 flex-1 overflow-y-auto">
          {topic === 'rules' && (
            <>
              <p>
                Her iki oyuncu da <strong>10×10</strong> deniz haritasına toplam 5 savaş gemisinden
                oluşan filosunu gizlice yerleştirir:
              </p>
              <ul className="space-y-1 text-gray-300 list-disc pl-5">
                <li>Uçak Gemisi (5 kare)</li>
                <li>Zırhlı (4 kare)</li>
                <li>Kruvazör (3 kare)</li>
                <li>Denizaltı (3 kare)</li>
                <li>Muhrip (2 kare)</li>
              </ul>
              <p>
                Gemiler yatay veya dikey yerleştirilebilir, ancak harita dışına taşamaz ve
                birbirleriyle çakışamaz.
              </p>
              <p>
                Savaş başladığında oyuncular sırayla rakip sularından bir koordinat seçerek atış
                yapar. Bir geminin tüm kareleri vurulduğunda gemi batmış sayılır ve rakip tüm
                gemileri (toplam 17 kare) ilk batıran kaptan oyunu kazanır.
              </p>
            </>
          )}

          {topic === 'notation' && (
            <>
              <p>
                Deniz haritasında sütunlar soldan sağa{' '}
                <span className="font-mono-tabular text-gray-100">A–J</span>, satırlar ise yukarıdan
                aşağıya <span className="font-mono-tabular text-gray-100">1–10</span> arasında
                numaralandırılır (örneğin{' '}
                <span className="font-mono-tabular text-amber-300">B4</span> veya{' '}
                <span className="font-mono-tabular text-amber-300">H10</span>).
              </p>
              <ul className="space-y-1.5 text-gray-300 list-disc pl-5">
                <li>
                  <strong>Karavana (Su):</strong> Seçilen koordinatta rakip gemisi yoktur; gri
                  nokta ile işaretlenir.
                </li>
                <li>
                  <strong>İsabet:</strong> Bir geminin parçası vuruldu; alev simgesiyle gösterilir.
                </li>
                <li>
                  <strong>Battı:</strong> Geminin son sağlam karesi vurulduğunda geminin tam
                  silüeti rakip sularında görünür hâle gelir.
                </li>
              </ul>
            </>
          )}

          {topic === 'license' && (
            <>
              <p>
                Bu uygulama, depoda yer alan GNU Genel Kamu Lisansı v3 (GPLv3) şartları kapsamında
                özgür yazılım olarak sunulmaktadır.
              </p>
              <p>
                Bilgisayar rakip ve taktik öneri sistemi tamamen tarayıcınız içinde çalışan olasılık
                yoğunluğu haritası ve arama-hedefleme algoritmaları kullanır; internet olmadan da
                oynanabilir.
              </p>
            </>
          )}
        </div>

        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-white/10 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 text-sm font-semibold text-[#12151A] bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
};
