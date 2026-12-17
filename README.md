# Chalkboard Wallpaper 🖍️

Windows masaüstü için **etkileşimli siyah tahta** duvar kâğıdı. Masaüstüne doğrudan tükenmez kalemle yaz, tebeşirle çiz, yapışkan not ve emoji çıkartma yapıştır. Bilgisayarı kapatıp açsan da her şey olduğu gibi kalır. İstersen tahtanın son hâli **kilit ekranında** da görünür.

![Önizleme](docs/preview.jpg)

## Özellikler

| Araç | Ne yapar | Seçenekler |
|---|---|---|
| ✏️ **Tükenmez kalem** | İnce, keskin mürekkep çizgisi | 6 renk + özel renk, 5 kalınlık, geri al |
| 🖍️ **Tebeşir** | Tanecikli, gerçek tebeşir dokusu | 6 renk + özel renk, 5 kalınlık, geri al |
| 🗒️ **Yapışkan not** | Kâğıt görünümlü, üstüne yazılabilen not | 6 kâğıt rengi |
| 😀 **Emoji** | Kâğıttan kesilmiş çıkartma görünümü | 24 emoji |
| 🧽 **Silgi** | Kalem ve tebeşir izlerini siler | 4 boyut, geri al, tümünü sil |

- **Sol üstteki buton** menüyü açar/kapatır. Bir araca dokununca çeşitleri açılır. Aynı araca tekrar dokunursan araç bırakılır (masaüstü normal davranır).
- Notlar ve emojiler **sürüklenerek** taşınır.
- Nota/emojiye **basılı tut** (ya da sağ tıkla): renk veya emoji değiştir, boyut seç, sil.
- Nota **dokun** → yaz. Dışarı dokununca kaydedilir.
- `Ctrl + Z` geri alır (klavye girişi açıksa).

![Basılı tutma menüsü](docs/long-press.jpg)

---

## Kurulum (adım adım)

### 1. Lively Wallpaper'ı kur
Duvar kâğıdını masaüstünün arkasında çalıştıran ücretsiz, açık kaynak program.

- **Microsoft Store** → "Lively Wallpaper" ara → Yükle
- veya terminalde: `winget install rocksdanister.LivelyWallpaper`

### 2. Bu projeyi indir
Bu sayfada yeşil **Code** → **Download ZIP** → indirdiğin zip'i bir klasöre çıkar (ör. `Belgeler\chalkboard-wallpaper`).

### 3. Duvar kâğıdını Lively'ye ekle
1. Lively'yi aç.
2. Sol üstteki **+ (Duvar kâğıdı ekle)** butonuna tıkla → **Dosya seç** → `dist\ChalkboardWallpaper.zip` dosyasını seç.
   *(Zip'i Lively penceresine sürükleyip bırakmak da olur.)*
3. Kütüphanede çıkan **Chalkboard** kartına tıkla → **Uygula / Set as wallpaper**.

### 4. Fare ve klavye girişini aç (önemli)
Lively varsayılan olarak duvar kâğıdına tıklamaları iletmez.

1. Lively → **Ayarlar (⚙)** → **Duvar kâğıdı (Wallpaper)** sekmesi
2. **Duvar kâğıdı girişi (Wallpaper input)** → **Klavye (Keyboard)** seç
   - *Fare (Mouse)* çizmek için yeterli; notlara **yazı yazmak** için *Klavye* gerekir.
3. **Genel (General)** sekmesinde **Windows ile başlat (Start with Windows)** açık olsun.

### 5. Masaüstü simgelerini gizle
Simgeler duvar kâğıdının **üstünde** durur; sol üstteki menü butonunu kapatır ve tıklamaları engeller.

Masaüstünde boş bir yere sağ tıkla → **Görünüm** → **Masaüstü simgelerini göster** işaretini kaldır.

> Simgeleri tutmak istersen onları sağa taşıyabilirsin; menü butonu sol üstte kalır.

### 6. Kilit ekranı yardımcısını kur (isteğe bağlı ama önerilir)
Bu küçük program iki iş yapar: tahtanın **yedeğini diske** kaydeder ve tahtanın son hâlini **kilit ekranı resmi** yapar.

1. `helper` klasöründeki **`install.cmd`** dosyasına çift tıkla.
   - "Windows bilgisayarınızı korudu" uyarısı çıkarsa: **Ek bilgi** → **Yine de çalıştır**.
2. "Kurulum tamam" yazısını gör, pencereyi kapat.

Yönetici izni gerekmez; her Windows açılışında arka planda kendiliğinden başlar.

### 7. Kilit ekranını "Resim" moduna al
**Ayarlar** → **Kişiselleştirme** → **Kilit ekranı** → *Kilit ekranınızı kişiselleştirin* → **Resim** seç.
("Windows spot ışığı" seçiliyse Windows kendi resimlerini gösterir.)

Aynı sayfada **"Oturum açma ekranında kilit ekranı arka plan resmini göster"** açık olsun.

### 8. Dene
Tahtaya bir şey çiz, ~5 saniye bekle, sonra **Windows + L**'ye bas. Kilit ekranında tahtanın son hâlini görmelisin.

![Kilit ekranı görüntüsü](docs/lockscreen.jpg)

---

## Nasıl çalışıyor?

```
wallpaper/index.html   ← Duvar kâğıdının kendisi (HTML + CSS + JS, tek dosya)
wallpaper/LivelyInfo.json, thumbnail.jpg
dist/ChalkboardWallpaper.zip   ← Lively'ye eklenecek paket
helper/ChalkboardHelper.ps1    ← Yedekleme + kilit ekranı yardımcısı
helper/install.cmd / uninstall.cmd
```

- **Kalıcılık:** Her değişiklik tarayıcının kalıcı deposuna (IndexedDB) kaydedilir. Yardımcı program çalışıyorsa ayrıca `%LOCALAPPDATA%\ChalkboardWallpaper\data\state.json` dosyasına yedeklenir. Açılışta hangisi daha yeniyse o yüklenir; Lively'yi silip yeniden kursan bile çizimler yedekten geri gelir.
- **Kilit ekranı:** Windows, Win+L'ye basıldığı anı programlara bildirmez ve o anda ekran görüntüsü almaya yetişmek güvenilir değildir. Bu yüzden tahta her değiştiğinde (~2,5 sn sonra) görüntüsü hazırlanır ve kilit ekranı resmi **önceden** güncellenir. Kilitlediğin an kilit ekranında hep tahtanın son hâli olur. Açık pencereler değil, **tahtanın kendisi** görünür.
- **Güvenlik:** Yardımcı program yalnızca `127.0.0.1:51777` adresini dinler; dışarıdan (ağdan) erişilemez.

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| Tıklayınca çizmiyor | Lively ayarlarında *Wallpaper input* = *Mouse* veya *Keyboard* olmalı. Masaüstünün önünde pencere olmamalı (`Win + D`). |
| Notlara yazı yazılmıyor | *Wallpaper input* = **Keyboard** yap. Bazı Lively sürümlerinde tuşlar iki kez basılmış gibi görünebilir; bu Lively'nin bilinen bir sorunudur. |
| Menü butonu görünmüyor | Masaüstü simgelerini gizle (Adım 5). |
| Kilit ekranı değişmiyor | Adım 7'yi kontrol et. Sonra `%LOCALAPPDATA%\ChalkboardWallpaper\helper.log` dosyasına bak. Yardımcıyı yeniden başlatmak için `install.cmd`'yi tekrar çalıştır. |
| Çok monitör | Duvar kâğıdını yalnızca ana ekrana uygula ya da Lively'de **Ekranlara yay (Span)** düzenini seç. Her ekrana ayrı ayrı uygularsan ekranlar aynı kaydı kullandığı için birbirinin üstüne yazar. |

## Kaldırma
- `helper\uninstall.cmd` → yardımcı programı durdurur ve otomatik başlatmayı kaldırır (çizim yedeğin silinmez).
- Lively'de başka bir duvar kâğıdı seç ya da Lively'yi kaldır.

## Geliştirme
`wallpaper/index.html` dosyasını herhangi bir tarayıcıda açarak duvar kâğıdını doğrudan deneyebilirsin. Değişiklik yaptıktan sonra paketi yeniden oluştur:

```powershell
Compress-Archive -Path wallpaper\LivelyInfo.json, wallpaper\index.html, wallpaper\thumbnail.jpg -DestinationPath dist\ChalkboardWallpaper.zip -Force
```
