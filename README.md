# Hibrit 3B Karakter Stüdyosu (`img2threejs` + `Three.js`)

4 yönlü (ön, arka, sağ ve sol) referans görsellerden yola çıkarak harici `.glb` dosyası indirmeye gerek kalmadan, tamamen tarayıcı içinde **prosedürel** ve **low-poly rigli (`SkinnedMesh`)** Three.js karakterleri üreten etkileşimli 3B stüdyo.

## Öne Çıkan Özellikler

- **Çift Karakter Desteği:**
  - **🤖 Scout Explorer Robot 3B:** Modüler mekanik gövde, asimetrik sırt rayı, parlak vizör, 19 eklem (`66.112` üçgen).
  - **🌙 Luna — Stylized Low-Poly 3B:** Kaynaklı düşük poligon ağ + 17 kemikli `SkinnedMesh` iskelet, prosedürel göz/saç/çorap `CanvasTexture` dokuları ve esnek saç fiziği (`4.162` üçgen).
- **Gerçek Zamanlı Rig & Pozlama:** `Raycaster` ile parça seçimi, `TransformControls` yerel eklem gizmosu, 3 eksenli eklem sürgüleri ve patlatılmış görünüm (explode).
- **6 Animasyon & Stüdyo Işıklandırma:** A-Poz, Yan Nötr, Idle, Yürüyüş, Selam Ver, Hover + Referans Stüdyo / Hangar / Kabartma ışık önayarları.
- **İstemci Tarafı Dışa Aktarma:** `GLTFExporter` ile doğrudan tarayıcıdan `.glb` ve parça manifestosu `.json` indirme.
- **Sistem & Referans Vitrini:** Üst bardaki **ℹ️ Sistem Hakkında** düğmesiyle 4 adımlı mimariyi ve 4 yönlü referans görsellerini inceleyin.

## Yerel Geliştirme

```bash
npm install
npm run dev
```

Üretim derlemesi:

```bash
npm run build
npm run preview
```

## GitHub Pages ile Yayınlama

Bu depo `.github/workflows/deploy.yml` ve dinamik `vite.config.ts` (`base` yolu otomatik olarak `<kullanici>.github.io` veya `<kullanici>.github.io/<repo>/` için ayarlanır) ile hazır gelir:

1. GitHub'da yeni bir repo oluşturun (ör. `hybrid-3d-studio`).
2. `Settings -> Pages -> Build and deployment -> Source` seçeneğini **GitHub Actions** yapın.
3. Kodu `main` dalına pushlayın — iş akışı otomatik derleyip yayınlayacaktır.
