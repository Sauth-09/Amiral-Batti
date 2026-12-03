<div align="center">
  <img src="public/icon.svg" alt="Amiral Battı Logo" width="84" height="84" />
  <h1>Amiral Battı</h1>
  <p>
    <strong>Sade, modern, taktiksel yapay zekâ ve gerçek zamanlı online destekli PWA Amiral Battı uygulaması</strong>
  </p>

  <p>
    <a href="https://sauth-09.github.io/Amiral-Batti/">
      <img src="https://img.shields.io/badge/Canlı_Uygulama-sauth--09.github.io%2FAmiral--Batti-FBBF24?style=for-the-badge&logo=githubpages&logoColor=12151A" alt="Canlı Uygulama" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/Lisans-GPL--3.0-blue?style=for-the-badge" alt="GPL-3.0 Lisansı" />
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 6" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/Firebase-Firestore_%26_Auth-FFCA28?style=flat-square&logo=firebase&logoColor=black" alt="Firebase" />
    <img src="https://img.shields.io/badge/PWA-Çevrimdışı_Destek-8B5CF6?style=flat-square" alt="PWA" />
  </p>
</div>

---

## Genel Bakış

**Amiral Battı**, klasik 10×10 deniz haritasında gereksiz karmaşıklıktan uzak, hem masaüstünde hem mobilde akıcı çalışan; tarayıcı içinde olasılık yoğunluğu tabanlı yapay zekâya karşı oynayabileceğiniz, aynı ekranda gizlilik perdeli 2 kişilik maç yapabileceğiniz ve **Firebase** altyapısı üzerinden arkadaşlarınızla gerçek zamanlı online karşılaşmalar düzenleyebileceğiniz modern bir web ve **PWA** uygulamasıdır.

**Oyun Sayfası:** [https://sauth-09.github.io/Amiral-Batti/](https://sauth-09.github.io/Amiral-Batti/)

---

## Öne Çıkan Özellikler

### Oyun Modları
- **Bilgisayara Karşı (Taktiksel Yapay Zekâ):** Tarayıcıda tamamen çevrimdışı da çalışabilen olasılık yoğunluğu ve avlama-hedefleme motoru.
  - **4 Zorluk Seviyesi:** `Kolay (1100)` · `Orta (1500)` · `Zor (1900)` · `Usta (2200)`
- **Online Çok Oyunculu:**
  - Tek tıkla oda oluşturma ve `?oda=...` bağlantısı ile davet etme.
  - Gizli filo yerleştirme, gerçek zamanlı atış çözümleme, canlı saat senkronizasyonu, beraberlik teklifi, rövanş isteği ve anlık maç içi sohbet.
  - 6 haneli arkadaş koduyla arkadaş ekleme, çevrimiçi durum takibi ve anlık maç daveti.
- **Aynı Ekran (2 Kişilik):** Tek cihazda gizlilik perdeli filo dizilimi ve sırayla atış akışı.

### Etkileşimli Öğretici ve Kontroller
- **Amiral Battı Nasıl Oynanır:** Ana sayfadan erişilebilen adım adım etkileşimli kurallar, filo dizilimi ve atış pratiği öğreticisi.
- **Süre Kontrolleri:** `Süresiz`, `3+2`, `5+0`, `10+0`
- **Oyun İçi Yardımcılar:** Atış geri alma (yerel/bot), taktiksel hedef ipucu, harita görünümü değiştirme, filo durumu takibi ve Web Audio API ses efektleri.
- **Kişiselleştirme & PWA:** Farklı deniz haritası temaları, son atış vurgusu, koordinat gösterimi, kurulabilir PWA ve tam ekran desteği.

---

## Teknoloji Yığını

| Alan | Kullanılan Teknoloji |
| :--- | :--- |
| **Ön Yüz (UI)** | React 19, TypeScript, Tailwind CSS v4, Lucide React |
| **Derleme & PWA** | Vite 6, `vite-plugin-pwa` (Workbox) |
| **Oyun Motoru** | Özel 10×10 Klasik Amiral Battı kuralları ve olasılık yoğunluğu botu |
| **Online Altyapı** | Firebase Authentication & Cloud Firestore |
| **Kod Kalitesi** | ESLint, `@firebase/eslint-plugin-security-rules` |

---

## Kurulum ve Geliştirme

Projeyi yerel ortamınızda çalıştırmak için **Node.js 20+** (önerilen: Node 22) gereklidir.

```bash
# 1. Depoyu klonlayın
git clone https://github.com/Sauth-09/Amiral-Batti.git
cd Amiral-Batti

# 2. Bağımlılıkları yükleyin
npm install

# 3. Geliştirme sunucusunu başlatın (http://localhost:3000)
npm run dev
```

### Diğer Komutlar

```bash
# Tip kontrolü ve üretim derlemesi
npm run build

# Derlenen paketi yerel olarak önizleme
npm run preview

# ESLint ve Firestore güvenlik kuralları kontrolü
npm run lint
```

---

## Dağıtım (GitHub Pages)

Depoda bulunan `.github/workflows/deploy.yml` iş akışı sayesinde `main` dalına yapılan her gönderimde uygulama otomatik olarak `VITE_BASE_PATH=/Amiral-Batti/` yapılandırmasıyla derlenir ve **GitHub Pages** üzerine yayınlanır.

---

## Lisans

Bu proje **GNU General Public License v3.0 (GPL-3.0)** altında lisanslanmıştır. Ayrıntılar için [`LICENSE`](LICENSE) dosyasına bakabilirsiniz.

<div align="center">
  <sub>Powered by <strong>S.ERKUT</strong></sub>
</div>
