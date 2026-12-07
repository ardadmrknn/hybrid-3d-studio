# Hibrit 3B Karakter Stüdyosu (`img2threejs` + `Three.js`)

> **🌐 Canlı Demo:** **[https://ardadmrknn.github.io/hybrid-3d-studio/](https://ardadmrknn.github.io/hybrid-3d-studio/)**

4 yönlü (ön, arka, sağ ve sol) referans görsellerden yola çıkarak harici `.glb` dosyası indirmeye gerek kalmadan, tamamen tarayıcı içinde **prosedürel** ve **low-poly rigli (`SkinnedMesh`)** Three.js karakterleri üreten etkileşimli 3B stüdyo.

## Öne Çıkan Özellikler

- **Çoklu Karakter & Oyun Modeli Desteği:**
  - **🤖 Scout Explorer Robot 3B:** Modüler mekanik gövde, asimetrik sırt rayı, parlak vizör, `19` eklem (`66.112` üçgen).
  - **🌙 Luna — Stylized Low-Poly 3B:** Kaynaklı düşük poligon ağ + `17` kemikli `SkinnedMesh` iskelet, prosedürel göz/saç/çorap `CanvasTexture` dokuları ve esnek saç fiziği (`13.524` üçgen).
  - **🧩 Quadrix — 5 Tetromino Parçası (`T`, `J`, `L`, `O`, `I`):** Yerleşik referanslarla **Quadrix Lit Tech Glass** stilinde üretilen keskin 45° pahlı 5 oyun parçası (`7.404` toplam üçgen · parça başına `1.476–1.500` üçgen · tekil veya set halinde `.glb` dışa aktarma).
  - **🎮 Quadrix 3B — Oynanabilir 10×20 Tahta:** Quadrix Classic (`#00FFDD` neon çerçeve, `#2a4e80` ızgara, 3B `HOLD` + `3-NEXT` kanatları) estetiğinde tam SRS duvar dönüşlü, gölge parçalı, klavye + dokunmatik kontrollü (`Başlat / Duraklat / Yeniden Başlat`) gerçek zamanlı 3B Tetris tahtası.
  - **🏎️ 2024 Chevrolet Corvette E-Ray (Riptide Blue):** 8 gerçek fotoğraftan modellenen C8 widebody HTC; doğrudan tıklanabilir ve HUD'dan kontrol edilebilir sol/sağ kapılar, ön kaput (`frunk`), LT2 V8 arka motor kapağı, açılır sert tavan (HTC), LED far/stop, direksiyon açısı ve `5-split-star` jantlar.
- **Mobil & `9:16` Dikey Ekran Uyumlu Arayüz:** Dikey ekran oranına göre otomatik kamera kadrajı, açılabilir alt kontrol çekmecesi, alt hızlı erişim çubuğu ve dokunmatik `OrbitControls` / `TransformControls` desteği.
- **Gerçek Zamanlı Rig & Pozlama:** `Raycaster` ile parça seçimi, yerel eksenli eklem döndürme gizmosu, 3 eksenli eklem sürgüleri ve patlatılmış görünüm (explode).
- **6 Animasyon & Stüdyo Işıklandırma:** A-Poz, Yan Nötr, Idle, Yürüyüş, Selam Ver, Hover + Referans Stüdyo / Hangar / Kabartma ışık önayarları.
- **İstemci Tarafı Dışa Aktarma:** `GLTFExporter` ile doğrudan tarayıcıdan `.glb` ve parça manifestosu `.json` indirme.
- **Sistem & Referans Vitrini:** Üst bardaki **ℹ️ Sistem Hakkında** düğmesiyle 4 adımlı mimariyi ve sıkıştırılmış 4 yönlü referans görsellerini doğrudan stüdyo içinde inceleyin.

## 4 Yönlü Referans Şeritleri

### Scout Explorer Robot 3B
![Scout Explorer Robot 4 Yönlü Referans Görselleri](public/refs/robot-views.webp)

### Luna — Stylized Low-Poly 3B
![Luna 4 Yönlü Referans Görselleri](public/refs/luna-views.webp)

### Quadrix — 5 Tetromino Parçası (T, J, L, O, I)
![Quadrix 5 Parça Referans Görselleri](public/refs/quadrix-views.webp)

### 2024 Chevrolet Corvette E-Ray (Riptide Blue)
![2024 Chevrolet Corvette E-Ray 4 Yönlü Referans Görselleri](public/refs/corvette-views.webp)

## Yerel Geliştirme

```bash
npm install
npm run dev
```

Üretim derlemesi ve önizleme:

```bash
npm run build
npm run preview
```

## GitHub Pages Yayını

Canlı site **[https://ardadmrknn.github.io/hybrid-3d-studio/](https://ardadmrknn.github.io/hybrid-3d-studio/)** adresinde [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) üzerinden otomatik yayınlanır:

- [`vite.config.ts`](vite.config.ts), `GITHUB_REPOSITORY` değerine göre `/<repo>/` veya `<kullanici>.github.io` kök yolunu otomatik çözümler.
- Kendi fork'unuzda yayınlamak için `Settings -> Pages -> Build and deployment -> Source` ayarını **GitHub Actions** seçip `main` dalına pushlamanız yeterlidir.
