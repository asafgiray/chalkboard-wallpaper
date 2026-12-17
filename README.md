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
- Nota/emojiye **basılı tut**: renk veya emoji değiştir, boyut seç, sil.
- Nota **dokun** → yaz. Dışarı dokununca kaydedilir.
- Geri almak için kalem, tebeşir ve silgi menüsündeki **↶** butonunu kullan. (`Ctrl + Z` bilerek yok: masaüstünde bu kısayol Windows Gezgini'nin son dosya işlemini geri alır.)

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

### 4. Lively ayarları (önemli)
Lively → **Ayarlar (⚙)** → **Duvar kâğıdı (Wallpaper)** sekmesi:

1. **Duvar kâğıdı girişi (Wallpaper input)** → **Klavye (Keyboard)** seç.
   *Fare (Mouse)* çizmek için yeterli; notlara **yazı yazmak** için *Klavye* gerekir.
2. **Web tarayıcısı** bölümünde **Disk önbelleği (Disk cache)** → **Açık**.
   Bu kapalıyken (varsayılan) Lively duvar kâğıdına her açılışta boş bir tarayıcı deposu verir; çizimler yalnızca yardımcı programın disk yedeğinden geri gelebilir.
3. **Genel (General)** sekmesinde **Windows ile başlat (Start with Windows)** açık olsun.

### 5. Masaüstü simgelerini gizle
Simgeler duvar kâğıdının **üstünde** durur; sol üstteki menü butonunu kapatır ve tıklamaları engeller.

Masaüstünde boş bir yere sağ tıkla → **Görünüm** → **Masaüstü simgelerini göster** işaretini kaldır.

> Simgeleri tutmak istersen onları sağa taşıyabilirsin; menü butonu sol üstte kalır.

### 6. Yardımcı programı kur (isteğe bağlı)
Duvar kâğıdı bu olmadan da tam çalışır (Adım 4'teki *Disk cache* açıksa çizimler kalıcıdır). Yardımcı program yalnızca şu ikisi için gerekir:
- tahtanın son hâlini **kilit ekranı resmi** yapmak,
- tahtanın ek bir **yedeğini diske** kaydetmek (Lively'yi silsen bile çizimler geri gelir).

1. `helper` klasöründeki **`install.cmd`** dosyasına çift tıkla.
   - "Windows bilgisayarınızı korudu" uyarısı çıkarsa: **Ek bilgi** → **Yine de çalıştır**.
   - Antivirüs uyarı verirse aşağıdaki [Antivirüs uyarısı](#antivirüs-uyarısı) bölümüne bak.
2. "Kurulum tamam" yazısını gör, pencereyi kapat.

Yönetici izni gerekmez; her Windows açılışında arka planda kendiliğinden başlar.

**Ne yapar, ne yapmaz** (kodu `helper/ChalkboardHelper.ps1`, tek dosya, okunabilir):
- Yalnızca `127.0.0.1:51777` adresini dinler; internete bağlanmaz, dışarıdan erişilemez.
- Yalnızca `%LOCALAPPDATA%\ChalkboardWallpaper\data` klasörüne yazar.
- Klavye/fare okumaz, ekran görüntüsü almaz, başka program indirmez ya da çalıştırmaz.
- Otomatik başlatma: Başlangıç klasöründe *Chalkboard Wallpaper Helper* kısayolu.

### 7. Kilit ekranını "Resim" moduna al
**Ayarlar** → **Kişiselleştirme** → **Kilit ekranı** → *Kilit ekranınızı kişiselleştirin* → **Resim** seç.
("Windows spot ışığı" seçiliyse Windows kendi resimlerini gösterir.)

Aynı sayfada **"Oturum açma ekranında kilit ekranı arka plan resmini göster"** açık olsun.

### 8. Dene
Tahtaya bir şey çiz, ~5 saniye bekle, sonra **Windows + L**'ye bas. Kilit ekranında tahtanın son hâlini görmelisin.

![Kilit ekranı görüntüsü](docs/lockscreen.jpg)

---

## Diğer uygulamaları etkiler mi?

Kısa cevap: **hayır**. Lively'nin kaynak koduna ve otomatik testlere göre:

- **Tıklamalar ve tuşlar** duvar kâğıdına yalnızca **masaüstü öndeyken** iletilir. Tarayıcıda, Word'de, oyunda yazarken ya da tıklarken duvar kâğıdı hiçbir şey almaz.
- Lively girdiyi yalnızca **dinler**, yakalamaz. Fare ve klavye diğer programlarda normal çalışır, gecikme olmaz.
- **Fare hareketleri** ise varsayılan ayarda başka uygulamalardayken de duvar kâğıdına iletilir. Bu yüzden tahta boştayken çizim katmanını düz bir resim olarak gösterir. Tarayıcı testinde fare hareketi başına maliyet boş bir web sayfasıyla neredeyse aynı çıktı (~0,4 ms). Boşta CPU kullanımı ~%0.
- Bir uygulama **tam ekran** olduğunda Lively duvar kâğıdını varsayılan olarak duraklatır.

Bilmen gerekenler:
- Başka bir pencereden masaüstüne geçtiğinde **ilk tıklama** bazen yalnızca masaüstünü öne getirir; ikinci tıklamada çizim başlar.
- Notlara yazarken tuşlar **Windows masaüstüne de** gider. Simgeler gizliyse sorun olmaz; simgeler görünürken seçili bir simge varsa `Enter` onu açabilir, `Delete` silebilir. Bu yüzden simgeleri gizlemeni öneriyorum (Adım 5).
- Sağ tık duvar kâğıdına iletilmez; Windows'un masaüstü menüsü açılır. Menüler için **basılı tut**.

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
- **Takılı hareket:** Lively, fare bırakmayı yalnız masaüstü öndeyken iletir. Çizerken ya da not sürüklerken başka bir pencere öne gelirse, bir sonraki tıklamada o yarım hareket tamamen geri alınır (çizgi silinir, not eski yerine döner).
- **Güvenlik:** Yardımcı program yalnızca `127.0.0.1:51777` adresini dinler; dışarıdan (ağdan) erişilemez.

## Antivirüs uyarısı

Yardımcı program, arka planda gizli pencereyle çalışan ve Windows açılışında başlayan bir PowerShell betiği. Kaspersky gibi bazı antivirüsler bu yapıyı **davranışa göre** (sezgisel olarak) şüpheli bulabiliyor; kötü amaçlı yazılımlar da aynı yöntemleri kullandığı için.

İlk sürüm bu yüzden daha çok dikkat çekiyordu: VBS ile gizli başlatma, `-ExecutionPolicy Bypass`, fare tuşu durumunu okuyan Windows API'si (`GetAsyncKeyState`, tuş kaydedicilerin de kullandığı API) ve base64 çözüp dosyaya yazma. Şu anki sürümde **bunların hiçbiri yok**.

Yine de uyarı alırsan:
1. **Antivirüsü kapatma.** Uyarıdaki tespit adını not et.
2. Dosyayı [VirusTotal](https://www.virustotal.com)'a yükleyip diğer antivirüslerin ne dediğine bakabilirsin.
3. Kodu okuyup güvendiğine karar verirsen antivirüste yalnızca `%LOCALAPPDATA%\ChalkboardWallpaper` klasörü için istisna ekleyebilir ve yanlış alarmı üreticiye bildirebilirsin.
4. Ya da **yardımcıyı hiç kurma**: duvar kâğıdı onsuz da çalışır, yalnızca kilit ekranı özelliği olmaz.

Önceki sürüm yarıda engellendiyse kalıntıları temizlemek için: `Win + R` → `shell:startup` → *Chalkboard Wallpaper Helper* kısayolunu sil; `%LOCALAPPDATA%\ChalkboardWallpaper\start-helper.vbs` varsa onu da sil. (Yeni `install.cmd` bunları kendisi de temizler.)

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| Tıklayınca çizmiyor | Lively ayarlarında *Wallpaper input* = *Mouse* veya *Keyboard* olmalı. Masaüstünün önünde pencere olmamalı (`Win + D`). |
| Notlara yazı yazılmıyor | *Wallpaper input* = **Keyboard** yap. Lively'de tuşların iki kez gelmesi bilinen bir sorundur; duvar kâğıdı 25 ms içinde gelen aynı tuşu yok sayarak bunu düzeltir. |
| Bilgisayarı açınca çizimler gitti | Lively'de **Disk cache**'i aç (Adım 4) ve yardımcı programı kur (Adım 6). |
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

Otomatik testler (Windows gerekmez; yardımcı programın yerine bir taklit sunucu kullanılır):

```bash
pip install playwright && playwright install chromium
python tests/run_tests.py
```
