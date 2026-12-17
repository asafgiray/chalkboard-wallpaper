# Chalkboard Wallpaper 🖍️

Windows masaüstü için **etkileşimli tahta** duvar kâğıdı. Masaüstüne doğrudan kalemle yaz, tebeşirle çiz, başlıklı yapışkan notlar ve emoji çıkartmalar yapıştır, aralarına mıknatıslı oklar çek, sık kullandığın klasörleri tahtaya koy. Bilgisayarı kapatıp açsan da her şey olduğu gibi kalır; iki ekranda da çalışır, kilit ekranında da görünür.

![Önizleme](docs/preview.jpg)

## Sürüm 3'te neler var?

- **Silgi anında siliyor**, takılma yok. Çizim ekran karesine göre toplu yapılıyor, tebeşir hazır grenli damgalarla çiziliyor, resim kodlama ayrı iş parçacığında.
- **Çift ekran:** tahta iki ekranı birden kaplar; tek ekrana inince hiçbir şey kaymaz ya da kaybolmaz, tüm tahta sığdırılır. Kilit ekranına da tüm tahta gider.
- **Sürükleme düzeldi:** basılı tutup menü açıldıktan sonra da sürüklenebiliyor; not düzenlenirken başlığından tutup taşınabiliyor.
- **Çift harf ("bbeenn") düzeltmesi:** Lively'nin tuşları iki kez gönderme sorununu kendiliğinden fark edip düzeltir; gerçek çift harfler ("saat", "14:00") korunur.
- **Not başlığı:** her notun başlık ve içerik alanı var.
- **500+ emoji:** üstte en sık kullandığın 12'si, "Daha fazla" ile 8 kategori.
- **Mıknatıslı oklar** notlar, emojiler ve klasörler arasında.
- **Arka planlar:** kara tahta, yeşil tahta, koyu kareli, kareli defter, çizgili defter, noktalı defter, mantar pano.
- **Saydam GIF katmanı** (Lively duraklatınca durur, işlemciyi yormaz).
- **Klasör kısayolları:** tahtaya kendi klasör simgelerin; dokununca Dosya Gezgini'nde açılır.
- **Güvenlik:** sıkı içerik güvenlik politikası, yüklenen her verinin doğrulanması, yardımcı programda eşleşme ve DNS rebinding koruması.

## Kullanım

| Araç | Ne yapar | Seçenekler |
|---|---|---|
| ✏️ **Kalem** | İnce, keskin mürekkep | 6 renk + özel, 5 kalınlık, geri al |
| 🖍️ **Tebeşir** | Grenli, gerçek tebeşir dokusu | 6 renk + özel, 5 kalınlık, geri al |
| 🧽 **Silgi** | Kalem ve tebeşir izlerini siler | 4 boyut, geri al, tümünü sil |
| 🗒️ **Not** | Başlık + içerik, kâğıt görünümü | 6 renk, 3 boyut |
| 😀 **Emoji** | Kâğıttan kesilmiş çıkartma | 12 sık kullanılan + 500'den fazla |
| ↗️ **Ok** | Öğeler arasında yapışan ok | 6 renk, 3 kalınlık, düz/kıvrık |
| ⚙️ **Ayarlar** | Arka plan, klasörler, gelişmiş | GIF, ekran, klavye, yardımcı durumu |

- **Sol üstteki buton** menüyü açar. Bir araca dokununca seçenekleri açılır; aynı araca tekrar dokununca araç bırakılır (masaüstü normal davranır).
- Not, emoji ve klasörler **sürüklenerek** taşınır. **Basılı tut**: renk, boyut, emoji değiştir, sil.
- Notun **başlığına** ya da **içeriğine** dokunarak yaz. Başlıkta `Enter` içeriğe geçer.
- **Ok:** Ok aracını seç, bir nottan başlayıp diğerine sürükle; yaklaşınca yapışır. Not taşınınca ok da gelir. Oka dokun: renk, kıvrım, yön, sil.
- Geri almak için menüdeki **↶**. (`Ctrl+Z` bilerek yok: masaüstünde bu kısayol Windows'un son dosya işlemini geri alır.)

![Ayarlar](docs/settings.jpg)

---

## Kurulum (adım adım)

### 1. Lively Wallpaper'ı kur
Duvar kâğıdını masaüstünün arkasında çalıştıran ücretsiz, açık kaynak program.
- **Microsoft Store** → "Lively Wallpaper" → Yükle
- ya da terminalde: `winget install rocksdanister.LivelyWallpaper`

### 2. Bu projeyi indir
Bu sayfada **Code** → **Download ZIP** → bir klasöre çıkar.

### 3. Duvar kâğıdını Lively'ye ekle
1. Lively'yi aç → sol üstteki **+** → `dist\ChalkboardWallpaper.zip` dosyasını seç (ya da sürükleyip bırak).
2. Kütüphanedeki **Chalkboard** kartına tıkla → **Uygula**.
3. **İki ekranın varsa:** uygularken çıkan ekran seçiminde **Ekranlara yay (Span)** düzenini seç. Bu önemli: "Her ekrana ayrı" seçilirse iki ayrı tahta açılır ve birbirinin kaydının üstüne yazar.

> **Eski sürümden geçiyorsan:** Lively'de yeniden eklenen duvar kâğıdı yeni, boş bir tarayıcı deposu alır. Çizimlerin **yardımcı programın yedeğinden** taşınır: yeni duvar kâğıdını eklemeden önce yardımcının çalıştığından emin ol (eski yardımcı da olur), sonra `install.cmd`'yi yeniden çalıştırıp sürüm 3'e güncelle.

### 4. Lively ayarları (önemli)
Lively → **Ayarlar (⚙)** → **Duvar kâğıdı (Wallpaper)**:
1. **Duvar kâğıdı girişi (Wallpaper input)** → **Klavye (Keyboard)**. Çizmek için *Fare* yeter; notlara yazmak için *Klavye* gerekir. Harfler yine de iki kez çıkarsa duvar kâğıdı bunu kendiliğinden düzeltir (Ayarlar → Gelişmiş → *Çift harf düzeltmesi: Açık* ile zorlayabilirsin).
2. **Web tarayıcısı** → **Disk önbelleği (Disk cache)** → **Açık**. Kapalıyken (varsayılan) Lively her açılışta boş bir depo verir; çizimler yalnız yardımcı programın yedeğinden gelebilir.
3. **Genel** → **Windows ile başlat** açık olsun.

### 5. Masaüstü simgelerini gizle
Simgeler duvar kâğıdının **üstünde** durur, menü butonunu kapatır ve tıklamaları engeller. Masaüstünde sağ tık → **Görünüm** → **Masaüstü simgelerini göster** işaretini kaldır. (Klasörlerini tahtaya klasör simgesi olarak ekleyebilirsin.)

### 6. Yardımcı programı kur (klasörler ve kilit ekranı için)
Duvar kâğıdı onsuz da çalışır. Yardımcı program şunlar için gerekir:
- **klasör simgeleri** (web sayfası kendi başına klasör açamaz),
- tahtanın **kilit ekranı resmi** olması,
- ek **disk yedeği** (Lively'yi silsen bile tahtan geri gelir).

`helper\install.cmd` dosyasına çift tıkla. "Windows bilgisayarınızı korudu" çıkarsa **Ek bilgi → Yine de çalıştır**. Antivirüs uyarısı için [aşağıya](#antivirüs-uyarısı) bak. Yönetici izni gerekmez.

> Eski yardımcı kuruluysa `install.cmd`'yi **yeniden çalıştır**: sürüm 3'e güncellenir.

### 7. Kilit ekranını "Resim" moduna al
**Ayarlar → Kişiselleştirme → Kilit ekranı** → **Resim**. ("Windows spot ışığı" seçiliyse Windows kendi resimlerini gösterir.)

### 8. Dene
Çiz, ~5 sn bekle, **Windows + L**.

---

## Çift ekran nasıl çalışır?

Tahta, kullandığın en geniş ekran alanı kadar büyük tek bir yüzeydir. Lively'de **Ekranlara yay (Span)** seçiliyken iki ekranı birden kaplar.

- **Laptoptan monitörü çıkarınca** hiçbir şey kaymaz ya da kaybolmaz: tüm tahta tek ekrana sığacak şekilde küçültülür, diğer ekrandaki notlar ve çizimler de görünür. Monitörü takınca her şey 1:1 eski yerine döner.
- İstersen Ayarlar → Gelişmiş → **Kırpma, 1:1** ile küçültmeyi kapatabilirsin (o zaman yalnız sol kısım görünür, diğerleri kaybolmaz, bekler).
- **Kilit ekranı:** Windows kilit ekranında her ekrana aynı tek resmi gösterir; ekran başına farklı resim desteklemez. Bu yüzden kilit ekranına, tek ekranda gördüğün düzenin aynısı gider: **iki ekranın içeriği birlikte**, ekrana sığdırılmış.

| İki ekrandayken | Tek ekrana inince (ve kilit ekranında) |
|---|---|
| ![](docs/preview.jpg) | ![](docs/single-screen.jpg) |

## Klasör kısayolları

Ayarlar → **Klasör ekle** → Windows'un klasör seçme penceresinden klasörünü seç (Excel çıktıların, uygulamaların…). Tahtada klasör simgesi belirir.
- **Dokun:** Dosya Gezgini'nde açılır.
- **Basılı tut:** Aç, adını değiştir, başka klasöre bağla, renk, boyut, sil.
- Ayarlar'daki **Klasörlerim** listesinden de açıp kaldırabilirsin.

Güvenlik: tahta yalnız senin seçtiğin klasörleri açtırabilir. Yol yardımcı programda saklanır; sayfaya yalnız klasörün adı verilir ve sayfa rastgele bir yol ya da program açtıramaz.

![Klasör menüsü](docs/long-press.jpg)

## Arka planlar ve GIF

Ayarlar → **Arka plan**: kara tahta, yeşil tahta, koyu kareli, kareli defter, çizgili defter, noktalı defter, mantar pano. Açık zeminlerde kalem ve tebeşir renkleri okunur renklere kendiliğinden geçer.

**Saydam GIF** (Ayarlar → Gelişmiş): iki yolla eklenir:
- Lively'de duvar kâğıdına **sağ tık → Özelleştir → Hareketli GIF → +** (yardımcı program gerekmez), ya da
- Ayarlar → Gelişmiş → **GIF seç**.

Görünürlük, *Kapla / Sığdır / Döşe* ayarlanır. En fazla 15 MB. Lively duvar kâğıdını duraklattığında (tam ekran uygulama, oyun…) GIF tamamen durur.

![Kareli defter](docs/theme-grid.jpg)

---

## Diğer uygulamaları etkiler mi?

**Hayır.** Lively'nin kaynak koduna ve otomatik testlere göre:
- **Tıklamalar ve tuşlar** yalnız **masaüstü öndeyken** duvar kâğıdına gider. Tarayıcıda, Excel'de, oyunda çalışırken duvar kâğıdı hiçbir şey almaz.
- Lively girdiyi yalnız **dinler**, yakalamaz: diğer programlarda gecikme olmaz.
- **Fare hareketleri** başka uygulamalardayken de iletilir; bu yüzden tahta boştayken düz resim olarak gösterilir. Testte fare hareketi başına ~0,6 ms, boşta işlemci ~%0.
- Tam ekran uygulamada Lively duvar kâğıdını duraklatır.

Bilmen gerekenler:
- Başka pencereden masaüstüne geçince **ilk tıklama** bazen yalnız masaüstünü öne getirir.
- Notlara yazarken tuşlar Windows masaüstüne de gider; simgeler gizliyse sorun olmaz (Adım 5).
- Sağ tık duvar kâğıdına iletilmez; menüler için **basılı tut**.
- Çizerken başka bir pencere öne gelirse Lively fareyi bırakmayı iletmez. Bir sonraki tıklamada yarım kalan çizgi silinir, sürüklenen not eski yerine döner.

## Güvenlik

**Duvar kâğıdı (sayfa)**
- Sıkı içerik güvenlik politikası (CSP): yalnız kendi dosyalarını çalıştırır; satır içi betik, `eval`, form, eklenti yok; dışarıya yalnız bu bilgisayardaki yardımcıya bağlanır.
- Yüklenen her veri (tarayıcı deposu ya da disk yedeği) doğrulanır: renkler, boyutlar, emoji, dosya yolları, öğe/ok sayısı sınırlı. Metinler her zaman düz metin olarak gösterilir (HTML/betik çalışmaz).

**Yardımcı program**
- Yalnız `127.0.0.1:51777` dinler; internete bağlanmaz.
- **Host** başlığı denetlenir (DNS rebinding saldırısına karşı).
- Tarayıcıdan yalnız Lively'nin yerel sayfası kabul edilir ve **ilk bağlanan sayfayla eşleşilir**: başka bir web sitesi ya da başka bir duvar kâğıdı notlarını okuyamaz, klasör açtıramaz. (Duvar kâğıdını yeniden kurarsan `install.cmd`'yi tekrar çalıştır; eşleşme sıfırlanır.)
- Sitelerin `<img>`/`<script>` ile gizli istekleri reddedilir; her istek için boyut sınırı vardır; dosya türleri içeriğinden doğrulanır.
- Klasörler yalnız Windows seçme penceresinden eklenir, yalnız **var olan klasörler** Dosya Gezgini'ne verilir.
- Klavye/fare okumaz, ekran görüntüsü almaz, base64 çözme / gizli VBS / `ExecutionPolicy Bypass` kullanmaz.

## Antivirüs uyarısı

Yardımcı program arka planda gizli pencereyle çalışan ve açılışta başlayan bir PowerShell betiğidir. Bazı antivirüsler (ör. Kaspersky) bu yapıyı **davranışa göre** şüpheli bulabilir. Uyarı alırsan:
1. **Antivirüsü kapatma.** Tespit adını not et.
2. Dosyayı [VirusTotal](https://www.virustotal.com)'a yükleyip bakabilirsin.
3. Kodu okuyup güvenirsen yalnız `%LOCALAPPDATA%\ChalkboardWallpaper` için istisna ekle ve yanlış alarmı üreticiye bildir.
4. Ya da yardımcıyı kurma: duvar kâğıdı çalışır; klasörler ve kilit ekranı olmaz (GIF Lively'nin Özelleştir panelinden eklenebilir).

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| Tıklayınca çizmiyor | *Wallpaper input* = *Mouse* ya da *Keyboard*. Önde pencere olmasın (`Win + D`). |
| Harfler iki kez çıkıyor | Birkaç harf içinde kendiliğinden düzelir. Düzelmezse Ayarlar → Gelişmiş → *Çift harf düzeltmesi: Açık*. Ya da Lively'de *Wallpaper input: Mouse* dene. |
| Not/emoji sürüklenmiyor | Önce tıklanan yer masaüstü olmalı; ilk tıklama masaüstünü öne getirebilir, tekrar dene. |
| Bilgisayarı açınca çizimler gitti | Lively'de **Disk cache** aç (Adım 4) ve yardımcıyı kur. |
| İkinci ekranda tahta yok / ayrı tahta | Lively'de düzeni **Ekranlara yay (Span)** yap. |
| Klasör açılmıyor | Ayarlar → Gelişmiş → *Yardımcı program* durumuna bak. "Eşleşme hatası" ya da sürüm < 3 ise `install.cmd`'yi yeniden çalıştır. |
| Kilit ekranı değişmiyor | Adım 7; sonra `%LOCALAPPDATA%\ChalkboardWallpaper\helper.log`. |
| Menü butonu görünmüyor | Simgeleri gizle (Adım 5) ya da Ayarlar → Gelişmiş → *Menü sağda*. |

## Kaldırma
- `helper\uninstall.cmd` → yardımcıyı durdurur ve otomatik başlatmayı kaldırır (yedeğin silinmez).
- Lively'de başka bir duvar kâğıdı seç.

## Proje yapısı ve geliştirme

```
wallpaper/                 ← Lively'ye giden duvar kâğıdı
  index.html, css/style.css
  js/main.js        başlangıç, Lively kancaları
  js/ink.js         kalem/tebeşir/silgi, geri al, PNG kodlama (Worker)
  js/items.js       not, emoji, klasör; sürükleme, uzun basma
  js/arrows.js      mıknatıslı oklar
  js/world.js       çift ekran (dünya modeli, sığdırma)
  js/background.js  arka plan temaları, GIF katmanı
  js/storage.js     IndexedDB + yardımcı ile eşitleme
  js/composite.js   kilit ekranı görüntüsü
  js/ui.js          menü, ayarlar, emoji seçici
  js/dedupe.js      çift harf düzeltmesi
  js/state.js       veri doğrulama, eski sürümden taşıma
  LivelyInfo.json, LivelyProperties.json (GIF seçimi), media/
helper/                    ← yardımcı program (PowerShell 5.1)
dist/ChalkboardWallpaper.zip
tests/run_tests.py         ← 60+ otomatik test
```

Paketi yeniden oluşturmak (PowerShell):
```powershell
Compress-Archive -Path wallpaper\* -DestinationPath dist\ChalkboardWallpaper.zip -Force
```

Testler (Windows gerekmez; yardımcı programın kendisi PowerShell 7 ile çalıştırılır, Windows'a özgü seçme pencereleri ve kilit ekranı hariç):
```bash
pip install playwright pillow && playwright install chromium
python tests/run_tests.py          # PWSH=/yol/pwsh  CHROME=/yol/chrome isteğe bağlı
```
