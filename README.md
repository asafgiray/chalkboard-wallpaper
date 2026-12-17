<h1 align="center">🖍️ Chalkboard Wallpaper</h1>

<p align="center">
  <b>An interactive chalkboard for your Windows desktop.</b><br>
  <b>Windows masaüstün için etkileşimli bir kara tahta.</b>
</p>

<p align="center">
  <img alt="Windows 10/11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4">
  <img alt="Lively Wallpaper" src="https://img.shields.io/badge/runs%20on-Lively%20Wallpaper-6b4fbb">
  <img alt="Version 4.0" src="https://img.shields.io/badge/version-4.0-2ea44f">
  <img alt="MIT License" src="https://img.shields.io/badge/license-MIT-lightgrey">
</p>

<p align="center">
  <a href="#english"><b>🇬🇧 English</b></a> &nbsp;·&nbsp; <a href="#turkce"><b>🇹🇷 Türkçe</b></a> &nbsp;·&nbsp;
  <a href="https://github.com/asafgiray/chalkboard-wallpaper/archive/refs/heads/main.zip"><b>⬇️ Download / İndir</b></a>
</p>

![Chalkboard Wallpaper](docs/preview.jpg)

---

<a id="english"></a>
## 🇬🇧 English

Write and draw right on your desktop, stick notes and to-do lists, connect them with arrows, keep your folders on the board. Everything stays exactly where you left it, even after a restart. It works across two monitors and shows up on your lock screen too.

### Features

- ✏️ **Draw:** pen, chalk, highlighter and eraser, plus **boxes, circles and straight lines** (lines snap to 0°/45°/90°).
- 🗒️ **Sticky notes and to-do lists:** a title and a body, 6 paper colors, 3 sizes, tick-off checklists.
- 😀 **500+ emoji stickers** that look cut out of paper, with your most used ones on top.
- ↗️ **Magnetic arrows** that snap to notes and follow them when you move them.
- 🗂️ **Up to 10 boards** (Work, Home, Study…), each with its own drawings, notes and background.
- ↶ **Undo and redo everything**, with an **Undo** button right after you delete something.
- 👁️ **Focus mode** hides the whole board in one click. 📌 **Pin** items so they can't be moved by accident.
- 💾 **Backups:** one-file backup and restore, an automatic weekly backup, and **Save as PNG**.
- 📁 **Folder shortcuts** on the board that open in File Explorer.
- 🔒 **Lock screen:** press `Win + L` and your board is there.
- 🖥️🖥️ **Two monitors:** one board across both screens. Unplug a monitor and everything still fits on one screen.
- 🎨 **7 backgrounds** (blackboard, green board, dark grid, grid, lined and dotted paper, corkboard) and an optional **transparent GIF** layer.
- 🌍 **English and Turkish.** It follows your Windows language, and you can change it in Settings.
- 🪶 **Light on your PC.** It does no work while idle and pauses itself when a game or video is full screen. Nothing leaves your computer: no account, no internet.

![Menu and boards](docs/menu-en.jpg)

### Install (about 5 minutes)

1. **Install Lively Wallpaper.** It's the free, open-source app that runs wallpapers like this one. Get it from the Microsoft Store (search "Lively Wallpaper") or run `winget install rocksdanister.LivelyWallpaper`.
2. **Download Chalkboard.** Use [**this link**](https://github.com/asafgiray/chalkboard-wallpaper/archive/refs/heads/main.zip), or **Code → Download ZIP** on this page, then **extract** the ZIP to a folder.
3. **Add it to Lively.** In Lively, click **+** at the top left, choose `dist\ChalkboardWallpaper.zip`, then select **Chalkboard** and click **Apply**.
   - **Two monitors?** Choose **Span across screens** when applying. Otherwise each screen gets its own separate board.
4. **Run the helper (recommended).** Double-click `helper\install.cmd`. If Windows shows "Windows protected your PC", click **More info → Run anyway**. You don't need admin rights. [What does the helper do?](#the-helper-app)
5. **Adjust Lively's settings.** Open Lively's **Settings → Wallpaper** and:
   - set **Wallpaper input** to **Keyboard**, so you can type in notes (Mouse is enough for drawing);
   - optionally turn on **Web browser → Disk cache**, an extra safety net for saving.
6. **Hide your desktop icons.** Right-click the desktop → **View** → untick **Show desktop icons**. Icons sit on top of the wallpaper and catch your clicks. You can put your folders on the board instead.
7. **Lock screen (optional).** In Windows **Settings → Personalization → Lock screen**, choose **Picture**.

You're done. Click the button at the top left of your desktop to start.

### How to use

| Tool | What it does |
|---|---|
| ✏️ Pen · 🖍️ Chalk | Draw. 6 colors plus any custom color, 5 sizes. |
| 🖊️ Highlighter | Semi-transparent strokes that never get blotchy. |
| 🧽 Eraser | Erases strokes and shapes, or **Erase all** (you can undo it). |
| ⬜ Shape | Box, circle or straight line, in pen or chalk style. |
| 🗒️ Note | Tap the board to stick a note. Choose **Text** or **To-do**. |
| 😀 Emoji | Tap the board to stick an emoji. |
| ↗️ Arrow | Drag from one note, emoji or folder to another one. |
| ⚙️ Settings | Background, folders, backup, language, advanced options. |

- **Press and hold** a note, emoji or folder to change its color or size, **pin** it, turn a note into a to-do list, or delete it.
- The **board name** at the top of the menu opens your boards: switch, add, rename or delete (tap twice).
- **↶ ↷** at the top of the menu undo and redo, per board.
- The **👁 button** next to the menu hides or shows the board (focus mode).
- The menu button shows your **active tool**. Press **Esc**, or just leave it alone for 45 seconds (you can change this in Settings → Advanced), and the tool is released, so a forgotten pen never draws on your desktop.
- In a to-do list, **Enter** adds an item, **Backspace** at the start of an item merges it with the one above, and tapping a box ticks it.

### Backups

**Settings → Backup and export**

- **Back up now** saves all your boards into one `.chalkboard` file in `Documents\Chalkboard`.
- **Restore** asks for confirmation first, backs up your current boards, then restores.
- **Weekly auto backup** is on by default. It keeps the last 4.
- **Save as PNG** saves the current board as an image in the same folder.

Without the helper app, backups and PNGs go to your **Downloads** folder, and automatic backups don't run.

### The helper app

The wallpaper itself is a web page, and web pages can't touch your files. The small helper app (a readable PowerShell script) adds the things that need your PC:

| | Without helper | With helper |
|---|---|---|
| Drawing, notes, boards, undo… | ✅ | ✅ |
| Boards survive restarts | ⚠️ only if Lively's *Disk cache* is on | ✅ always (saved to disk) |
| Folder shortcuts | ❌ | ✅ |
| Lock screen shows your board | ❌ | ✅ |
| Backups and PNGs in `Documents\Chalkboard`, weekly auto backup | ❌ (Downloads only) | ✅ |

It only listens on `127.0.0.1` (your own PC), never connects to the internet, doesn't read your keyboard or screen, and only accepts requests from the Chalkboard wallpaper it paired with. It saves boards in `%LOCALAPPDATA%\ChalkboardWallpaper` and backups in `Documents\Chalkboard`. To remove it, run `helper\uninstall.cmd`. Your boards and backups are kept.

### FAQ and troubleshooting

| Problem | Fix |
|---|---|
| Clicking doesn't draw | Make sure nothing is in front of the desktop (`Win + D`). The first click may only bring the desktop to the front. |
| Letters appear twice in notes | It fixes itself after a few letters. If not: Settings → Advanced → *Double-letter fix: On*. |
| My boards were gone after a restart | Install the helper (step 4), or turn on Lively's *Disk cache*. |
| Two screens show two different boards | In Lively, apply the wallpaper with **Span across screens**. |
| Folders don't open / "pairing error" | Run `helper\install.cmd` again. This is needed after re-adding the wallpaper to Lively. |
| The lock screen doesn't change | Set the lock screen to **Picture** (step 7), then check `%LOCALAPPDATA%\ChalkboardWallpaper\helper.log`. |
| My antivirus warns about the helper | The helper is a background PowerShell script that starts with Windows, and some antivirus tools flag that pattern. Don't turn your antivirus off. You can read the script, check it on [VirusTotal](https://www.virustotal.com), or simply skip the helper. |
| Can I use `Ctrl+Z`? | It's left out on purpose: Lively also sends keys to the desktop, where `Ctrl+Z` undoes your last file operation. Use ↶ in the menu. |

### Updating from an older version

1. Add the new `dist\ChalkboardWallpaper.zip` to Lively and **apply** it (it replaces the old one).
2. Run `helper\install.cmd` again. This updates the helper to version 4 and pairs it with the new wallpaper.

Your old board moves over automatically as **Board 1** (it is read from the helper's copy, so keep the helper installed while updating).

### Privacy and security

- The wallpaper runs under a strict Content Security Policy: no remote code, no `eval`, and it connects only to the helper on your own PC.
- Everything it loads (saved boards, backup files) is validated. Text is always shown as plain text, so HTML and scripts never run.
- The helper checks the Host header (against DNS rebinding), pairs with one wallpaper, limits request sizes, checks file types by content, and opens only folders you picked yourself in the Windows folder picker.

---

<a id="turkce"></a>
## 🇹🇷 Türkçe

Masaüstüne doğrudan yaz ve çiz, yapışkan notlar ve yapılacaklar listeleri yapıştır, aralarına oklar çek, klasörlerini tahtaya koy. Bilgisayarı kapatıp açsan da her şey bıraktığın yerde kalır. İki ekranda da çalışır, kilit ekranında da görünür.

### Özellikler

- ✏️ **Çiz:** kalem, tebeşir, fosforlu kalem ve silgi; ayrıca **kutu, daire ve düz çizgi** (çizgi 0°/45°/90°'ye kendiliğinden oturur).
- 🗒️ **Yapışkan not ve yapılacaklar listesi:** başlık ve içerik, 6 kâğıt rengi, 3 boyut, tik atılan listeler.
- 😀 **500'den fazla emoji çıkartma:** kâğıttan kesilmiş gibi, en sık kullandıkların en üstte.
- ↗️ **Mıknatıslı oklar:** notlara yapışır, not taşınınca peşinden gelir.
- 🗂️ **10 tahtaya kadar** (İş, Ev, Ders…): her birinin kendi çizimi, notları ve arka planı vardır.
- ↶ **Her şeyi geri al ve yinele.** Bir şey silince hemen **Geri al** düğmesi çıkar.
- 👁️ **Odak modu** tek tıkla tüm tahtayı gizler. 📌 **Sabitle** ile öğeler yanlışlıkla taşınmaz.
- 💾 **Yedek:** tek dosyalık yedek ve geri yükleme, haftalık otomatik yedek ve **PNG olarak kaydet**.
- 📁 **Klasör kısayolları:** tahtadaki simgeye dokununca klasör Dosya Gezgini'nde açılır.
- 🔒 **Kilit ekranı:** `Win + L`'ye bastığında tahtan orada.
- 🖥️🖥️ **Çift ekran:** iki ekran tek bir tahta olur. Monitörü çıkarınca her şey tek ekrana sığar.
- 🎨 **7 arka plan** (kara tahta, yeşil tahta, koyu kareli, kareli, çizgili ve noktalı defter, mantar pano) ve isteğe bağlı **saydam GIF** katmanı.
- 🌍 **Türkçe ve İngilizce:** Windows'un diline göre açılır, Ayarlar'dan değiştirilebilir.
- 🪶 **Bilgisayarı yormaz.** Boştayken iş yapmaz; oyun ya da video tam ekrandayken kendini duraklatır. Hiçbir şey bilgisayarından çıkmaz: hesap yok, internet yok.

![Menü ve ayarlar](docs/menu-tr.jpg)

### Kurulum (yaklaşık 5 dakika)

1. **Lively Wallpaper'ı kur.** Bu tür duvar kâğıtlarını çalıştıran ücretsiz, açık kaynak bir programdır. Microsoft Store'da "Lively Wallpaper" diye aratıp kurabilir ya da `winget install rocksdanister.LivelyWallpaper` komutunu çalıştırabilirsin.
2. **Chalkboard'u indir.** [**Bu bağlantıyı**](https://github.com/asafgiray/chalkboard-wallpaper/archive/refs/heads/main.zip) ya da bu sayfadaki **Code → Download ZIP** düğmesini kullan, sonra ZIP'i bir klasöre **çıkar**.
3. **Lively'ye ekle.** Lively'de sol üstteki **+** düğmesine tıkla, `dist\ChalkboardWallpaper.zip` dosyasını seç. Sonra **Chalkboard**'u seçip **Uygula**'ya tıkla.
   - **İki ekranın mı var?** Uygularken **Ekranlara yay (Span)** düzenini seç. Seçmezsen her ekrana ayrı bir tahta açılır.
4. **Yardımcı programı kur (önerilir).** `helper\install.cmd` dosyasına çift tıkla. "Windows bilgisayarınızı korudu" uyarısı çıkarsa **Ek bilgi → Yine de çalıştır**'a tıkla. Yönetici izni gerekmez. [Yardımcı program ne işe yarar?](#yardimci-program)
5. **Lively ayarlarını yap.** Lively'de **Ayarlar → Duvar kâğıdı (Wallpaper)** bölümünü aç:
   - notlara yazabilmek için **Duvar kâğıdı girişi (Wallpaper input)** seçeneğini **Klavye (Keyboard)** yap (çizmek için Fare yeterli);
   - istersen **Web tarayıcısı → Disk önbelleği (Disk cache)** seçeneğini aç; kayıt için ek bir güvencedir.
6. **Masaüstü simgelerini gizle.** Masaüstüne sağ tıkla → **Görünüm** → **Masaüstü simgelerini göster** işaretini kaldır. Simgeler duvar kâğıdının üstünde durur ve tıklamaları kendileri alır. Klasörlerini tahtaya koyabilirsin.
7. **Kilit ekranı (isteğe bağlı).** Windows'ta **Ayarlar → Kişiselleştirme → Kilit ekranı** bölümünde **Resim**'i seç.

Hepsi bu kadar. Başlamak için masaüstünün sol üstündeki düğmeye tıkla.

### Kullanım

| Araç | Ne yapar |
|---|---|
| ✏️ Kalem · 🖍️ Tebeşir | Çizer. 6 renk ve istediğin özel renk, 5 kalınlık. |
| 🖊️ Fosforlu kalem | Yarı saydam boyar, üst üste gelince lekelenmez. |
| 🧽 Silgi | Çizgileri ve şekilleri siler, ya da **Tüm çizimleri sil** (geri alınabilir). |
| ⬜ Şekil | Kalem ya da tebeşir tarzında kutu, daire ya da düz çizgi. |
| 🗒️ Not | Tahtaya dokun, not yapışsın. **Metin** ya da **Yapılacaklar** seç. |
| 😀 Emoji | Tahtaya dokun, çıkartma yapışsın. |
| ↗️ Ok | Bir nottan, emojiden ya da klasörden diğerine sürükle. |
| ⚙️ Ayarlar | Arka plan, klasörler, yedek, dil, gelişmiş ayarlar. |

- Not, emoji ya da klasörü **basılı tut**: renk, boyut, **sabitle**, notu yapılacaklar listesine çevir, sil.
- Menünün üstündeki **tahta adı** tahtalarını açar: geç, ekle, adını değiştir, sil (iki kez dokun).
- Menünün üstündeki **↶ ↷** geri alır ve yineler; her tahtanın kendi geçmişi vardır.
- Menü düğmesinin yanındaki **👁** tahtayı gizler ya da gösterir (odak modu).
- Menü düğmesi **etkin aracı** gösterir. **Esc**'ye bas ya da 45 saniye kullanma (süre Ayarlar → Gelişmiş'ten değişir): araç bırakılır, unutulan kalem masaüstüne çizmez.
- Yapılacaklar listesinde **Enter** yeni madde açar. Maddenin başında **Backspace** onu üstteki maddeyle birleştirir. Kutuya dokununca madde işaretlenir.

### Yedek

**Ayarlar → Yedek ve dışa aktarma**

- **Şimdi yedekle** tüm tahtalarını `Belgeler\Chalkboard` klasörüne tek bir `.chalkboard` dosyası olarak kaydeder.
- **Geri yükle** önce onay ister, şu anki tahtalarını yedekler, sonra geri yükler.
- **Haftalık otomatik yedek** varsayılan olarak açıktır ve son 4 yedeği tutar.
- **PNG olarak kaydet** açık tahtayı resim olarak aynı klasöre kaydeder.

Yardımcı program yoksa yedekler ve PNG'ler **İndirilenler** klasörüne gider ve otomatik yedek çalışmaz.

<a id="yardimci-program"></a>
### Yardımcı program

Duvar kâğıdının kendisi bir web sayfasıdır ve web sayfaları dosyalarına dokunamaz. Küçük yardımcı program (okunabilir bir PowerShell betiği) bilgisayar gerektiren işleri ekler:

| | Yardımcısız | Yardımcıyla |
|---|---|---|
| Çizim, not, tahtalar, geri al… | ✅ | ✅ |
| Tahtalar yeniden başlatmada kaybolmaz | ⚠️ yalnız Lively'de *Disk önbelleği* açıksa | ✅ her zaman (diske kaydedilir) |
| Klasör kısayolları | ❌ | ✅ |
| Kilit ekranında tahta | ❌ | ✅ |
| `Belgeler\Chalkboard`'a yedek ve PNG, haftalık otomatik yedek | ❌ (yalnız İndirilenler) | ✅ |

Yalnız `127.0.0.1`'i (kendi bilgisayarın) dinler, internete bağlanmaz, klavyeni ya da ekranını okumaz ve yalnız eşleştiği Chalkboard duvar kâğıdından gelen istekleri kabul eder. Tahtaları `%LOCALAPPDATA%\ChalkboardWallpaper` klasörüne, yedekleri `Belgeler\Chalkboard` klasörüne kaydeder. Kaldırmak için `helper\uninstall.cmd` dosyasını çalıştır; tahtaların ve yedeklerin silinmez.

### Sık sorulanlar ve sorun giderme

| Sorun | Çözüm |
|---|---|
| Tıklayınca çizmiyor | Masaüstünün önünde pencere olmasın (`Win + D`). İlk tıklama yalnız masaüstünü öne getirebilir. |
| Notlarda harfler iki kez çıkıyor | Birkaç harf içinde kendiliğinden düzelir. Düzelmezse Ayarlar → Gelişmiş → *Çift harf düzeltmesi: Açık*. |
| Yeniden başlatınca tahtalarım gitti | Yardımcı programı kur (4. adım) ya da Lively'de *Disk önbelleği*ni aç. |
| İki ekranda iki ayrı tahta var | Duvar kâğıdını Lively'de **Ekranlara yay (Span)** ile uygula. |
| Klasör açılmıyor / "eşleşme hatası" | `helper\install.cmd` dosyasını yeniden çalıştır. Duvar kâğıdını Lively'ye yeniden ekledikten sonra bu gerekir. |
| Kilit ekranı değişmiyor | Kilit ekranını **Resim** yap (7. adım), sonra `%LOCALAPPDATA%\ChalkboardWallpaper\helper.log` dosyasına bak. |
| Antivirüs yardımcı program için uyarıyor | Yardımcı, Windows'la başlayan ve arka planda çalışan bir PowerShell betiğidir; bazı antivirüsler bu yapıyı şüpheli bulur. Antivirüsü kapatma. Betiği okuyabilir, [VirusTotal](https://www.virustotal.com)'da kontrol edebilir ya da yardımcıyı hiç kurmayabilirsin. |
| `Ctrl+Z` neden yok? | Bilerek yok: Lively tuşları masaüstüne de iletir ve orada `Ctrl+Z` son dosya işlemini geri alır. Menüdeki ↶ düğmesini kullan. |

### Eski sürümden güncelleme

1. Yeni `dist\ChalkboardWallpaper.zip` dosyasını Lively'ye ekle ve **uygula** (eskisinin yerini alır).
2. `helper\install.cmd` dosyasını yeniden çalıştır. Yardımcıyı sürüm 4'e günceller ve yeni duvar kâğıdıyla eşleştirir.

Eski tahtan kendiliğinden **Tahta 1** olarak taşınır. Yardımcı programın kopyasından okunduğu için güncellerken yardımcıyı kaldırma.

### Gizlilik ve güvenlik

- Duvar kâğıdı sıkı bir içerik güvenlik politikasıyla (CSP) çalışır: dışarıdan kod yok, `eval` yok; yalnız kendi bilgisayarındaki yardımcıya bağlanır.
- Yüklenen her veri (kayıtlı tahtalar, yedek dosyaları) doğrulanır. Metinler her zaman düz metin olarak gösterilir; HTML ve betikler asla çalışmaz.
- Yardımcı, Host başlığını denetler (DNS rebinding'e karşı), tek bir duvar kâğıdıyla eşleşir, istek boyutlarını sınırlar, dosya türlerini içeriğinden doğrular ve yalnız senin Windows'un klasör seçme penceresinden seçtiğin klasörleri açar.

---

## For developers / Geliştiriciler için

```
wallpaper/              the Lively wallpaper / Lively'ye giden duvar kâğıdı
  index.html, css/style.css
  js/main.js            start-up, Lively hooks
  js/storage.js         boards, IndexedDB + helper sync, backup/restore, PNG export
  js/state.js           data model, validation, migration from v1–v3
  js/history.js         undo / redo
  js/ink.js             pen, chalk, highlighter, eraser, shapes
  js/items.js           notes, to-do lists, emoji, folders, pinning
  js/arrows.js          magnetic arrows
  js/ui.js              menu, boards, settings, toasts, focus mode
  js/world.js           multi-monitor world model
  js/background.js      backgrounds, GIF layer
  js/composite.js       lock screen image, PNG export
  js/i18n.js, i18n-en.js  Turkish / English
  js/dedupe.js          double-keystroke fix
helper/                 helper app (Windows PowerShell 5.1)
dist/ChalkboardWallpaper.zip
tests/run_tests.py      feature, user-behaviour and upgrade tests (Playwright + the real helper on PowerShell 7)
tests/stress_tests.py   extreme usage: full boards, 16 MP ink, undo storms, board-switch races, crashes
tests/attack_tests.py   security: DNS rebinding, origin spoofing, malformed HTTP, DoS, JSON/PNG bombs, XSS
```

Rebuild the package / paketi yeniden oluştur (PowerShell):
```powershell
Compress-Archive -Path wallpaper\* -DestinationPath dist\ChalkboardWallpaper.zip -Force
```

Run the tests / testleri çalıştır (no Windows needed / Windows gerekmez):
```bash
pip install playwright pillow && playwright install chromium
python tests/run_tests.py          # optional: PWSH=/path/to/pwsh CHROME=/path/to/chrome
python tests/stress_tests.py
python tests/attack_tests.py
```

Found a security problem? Please read [SECURITY.md](SECURITY.md). / Güvenlik açığı mı buldun? [SECURITY.md](SECURITY.md)'yi oku.

Issues and pull requests are welcome. / Hata bildirimleri ve katkılar memnuniyetle karşılanır.

## License / Lisans

[MIT](LICENSE) © asafgiray
