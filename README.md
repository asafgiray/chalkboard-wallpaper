<h1 align="center">🖍️ Chalkboard Wallpaper</h1>

<p align="center">
  <b>An interactive chalkboard for your Windows desktop.</b><br>
  <b>Windows masaüstün için etkileşimli bir kara tahta.</b>
</p>

<p align="center">
  <img alt="Windows 10/11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4">
  <img alt="Lively Wallpaper" src="https://img.shields.io/badge/runs%20on-Lively%20Wallpaper-6b4fbb">
  <img alt="Version 4.1" src="https://img.shields.io/badge/version-4.1-2ea44f">
  <img alt="MIT License" src="https://img.shields.io/badge/license-MIT-lightgrey"><br>
  <a href="https://github.com/asafgiray/chalkboard-wallpaper/actions/workflows/tests.yml"><img alt="Tests" src="https://github.com/asafgiray/chalkboard-wallpaper/actions/workflows/tests.yml/badge.svg"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/asafgiray/chalkboard-wallpaper"><img alt="OpenSSF Scorecard" src="https://api.scorecard.dev/projects/github.com/asafgiray/chalkboard-wallpaper/badge"></a>
  <a href="https://www.bestpractices.dev/projects/18342"><img alt="OpenSSF Best Practices" src="https://www.bestpractices.dev/projects/18342/badge"></a>
</p>

<p align="center">
  <a href="#english"><b>🇬🇧 English</b></a> &nbsp;·&nbsp; <a href="#turkce"><b>🇹🇷 Türkçe</b></a> &nbsp;·&nbsp;
  <a href="https://github.com/asafgiray/chalkboard-wallpaper/releases/latest/download/ChalkboardWallpaper-Setup.zip"><b>⬇️ Download / İndir</b></a>
</p>

![Chalkboard Wallpaper](docs/preview.jpg)

---

<a id="english"></a>
## 🇬🇧 English

Write and draw right on your desktop, stick notes and to-do lists, connect them with arrows, keep your folders on the board. Everything stays exactly where you left it, even after a restart. It works across two monitors and shows up on your lock screen too.

### Features

- ✏️ **Draw:** pen, chalk, highlighter and eraser, plus **boxes, circles and straight lines** (lines snap to 0°/45°/90°).
- 🖥️ **Desktop area:** the files and shortcuts on your desktop, with their real icons, in a chalk frame on the board. Save something to the desktop and it shows up there; tap to open. You can keep Windows' desktop icons hidden.
- 🪢 **Lasso:** draw around anything (drawings too) to move, copy, delete it or put it in a frame.
- 🖼️ **Chalk frames:** group notes, folders and shortcuts under a title (say, *Code*). Drag the title and everything inside comes along; resize or fold it.
- 🗒️ **Sticky notes and to-do lists:** a title and a body, 6 paper colors, 3 sizes, tick-off checklists. **Bold, italic, strikethrough, highlight, headings and bullets**, three text sizes, and links that open in your browser.
- 🔎 **Search all your boards** at once.
- 📷 **Pictures, file and app shortcuts, a chalk clock and a calendar in four designs (tear-off, month, chalk, week).**
- ❓ **Help is built in:** a short tour on first start in your language, a searchable **?** list that shows what each feature does and where it is, and **Report a bug** (opens a pre-filled GitHub issue).
- 🎛️ **Make it yours:** clock colour and lettering, 12/24-hour, calendar colour, dashed or solid frames, desktop icon size and sort order, folder icons that match the board (Chalk, Paper, Kraft), picture frames. Press and hold any item for its options.
- 😀 **500+ emoji stickers** that look cut out of paper, with your most used ones on top.
- ↗️ **Magnetic arrows** that snap to notes and follow them when you move them.
- 🗂️ **Up to 10 boards** (Work, Home, Study…), each with its own drawings, notes and background.
- ↶ **Undo and redo everything**, with an **Undo** button right after you delete something.
- 👁️ **Focus mode** hides the whole board in one click. 📌 **Pin** items so they can't be moved by accident.
- 💾 **Backups:** one-file backup and restore, an automatic weekly backup, and **Save as PNG**.
- 📁 **Folder shortcuts** on the board that open in File Explorer.
- 🔒 **Lock screen:** press `Win + L` and your board is there.
- 🖥️🖥️ **Two monitors:** one board across both screens. Unplug a monitor and everything still fits on one screen.
- 🎨 **7 backgrounds** (blackboard, green board, dark grid, grid, lined and dotted paper, corkboard) and an optional **transparent GIF** layer. Switch between dark and light and your drawings change colour so they stay readable.
- 🌍 **English and Turkish.** It follows your Windows language, and you can change it in Settings.
- 🪶 **Light on your PC.** It does no work while idle and pauses itself when a game or video is full screen. Nothing leaves your computer: no account, no internet.

![Menu and boards](docs/menu-en.jpg)

### Install (about 1 minute)

1. **[Download ChalkboardWallpaper-Setup.exe](https://github.com/asafgiray/chalkboard-wallpaper/releases/latest/download/ChalkboardWallpaper-Setup.exe)** and double-click it.
   If Windows shows *"Windows protected your PC"*, click **More info → Run anyway** (the installer is not code-signed yet).
2. Click **Next**, pick your options, click **Install**. That's it.

The installer opens in Turkish on Turkish Windows and in English everywhere else. It does everything else for you, and no admin rights are needed:

- installs **[Lively Wallpaper](https://www.rocksdanister.com/lively/)** if you don't have it (the free, open-source app that runs this wallpaper; it asks first),
- turns on **keyboard input** in Lively so you can type in notes, and an extra saving safety net (your old Lively settings are backed up),
- installs the small **[helper app](#the-helper-app)** and applies the wallpaper,
- if you want: stretches the board across **two monitors**, hides **desktop icons** (they catch your clicks), and opens the **lock screen** setting,
- adds **Chalkboard Wallpaper** to Windows **Settings → Apps**, where you can uninstall it like any other app.

When it's done, click the button at the top left of your desktop. A short tour shows you around.

> You do **not** need to turn off your antivirus, and please don't. The installer and the helper are built from the source in this repository ([`installer/`](installer), [`app/`](app)) by GitHub Actions, with a signed build provenance you can verify.

<details>
<summary><b>Manual install</b> (if you prefer to do it yourself, or use Lively from the Microsoft Store)</summary>

1. Install Lively Wallpaper from the Microsoft Store or with `winget install rocksdanister.LivelyWallpaper`.
2. In Lively, click **+**, choose `dist\ChalkboardWallpaper.zip`, select **Chalkboard** and click **Apply**. With two monitors, choose **Span across screens**.
3. For the helper app, run the installer anyway: it detects that Lively is already set up.
4. Lively **Settings → Wallpaper**: set **Wallpaper input** to **Keyboard**; optionally turn on **Web browser → Disk cache**.
5. Right-click the desktop → **View** → untick **Show desktop icons**.
6. Lock screen: Windows **Settings → Personalization → Lock screen → Picture**.

</details>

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
| 🪢 Lasso | Draw around drawings and items, then drag to move them, or copy, delete or frame them. |
| ➕ Add | Desktop area, frame, file or app shortcut, folder, picture, clock, tear-off calendar. |
| 🔎 Search (top of the menu) | Finds notes, lists, shortcuts and frames on all your boards. |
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

The wallpaper itself is a web page, and web pages can't touch your files. The small helper app (`ChalkboardHelper.exe`, open source in [`app/`](app)) adds the things that need your PC:

| | Without helper | With helper |
|---|---|---|
| Drawing, notes, boards, undo… | ✅ | ✅ |
| Boards survive restarts | ⚠️ only if Lively's *Disk cache* is on | ✅ always (saved to disk) |
| Folder shortcuts | ❌ | ✅ |
| Desktop area, file/app shortcuts, opening links | ❌ | ✅ |
| Lock screen shows your board | ❌ | ✅ |
| Backups and PNGs in `Documents\Chalkboard`, weekly auto backup | ❌ (Downloads only) | ✅ |

It only listens on `127.0.0.1` (your own PC), never connects to the internet, doesn't read your keyboard or screen, and only accepts requests from the Chalkboard wallpaper it paired with. It can only open files that are on your desktop right now or that you picked yourself in a Windows file picker, and the opening is always done by File Explorer, exactly like a double-click. Links from notes open only if they are plain `http`/`https` addresses, and only after you confirm. It saves boards and pictures in `%LOCALAPPDATA%\ChalkboardWallpaper`, **encrypted** with your Windows account (DPAPI), so other users of the PC, or someone who copies the files, can't read them. Backups in `Documents\Chalkboard` are deliberately not encrypted, so you can restore them after reinstalling Windows or on another PC. To remove everything, uninstall **Chalkboard Wallpaper** in Windows **Settings → Apps**. It asks whether to keep your boards; backups are never deleted.

### FAQ and troubleshooting

| Problem | Fix |
|---|---|
| Clicking doesn't draw | Make sure nothing is in front of the desktop (`Win + D`). The first click may only bring the desktop to the front. |
| Letters appear twice in notes | It fixes itself after a few letters. If not: Settings → Advanced → *Double-letter fix: On*. |
| I can't type in notes | Lively's keyboard input is off. Run **`ChalkboardWallpaper-Setup.exe`** again, or in Lively choose **Settings → Wallpaper → Input → Keyboard**. |
| My boards were gone after a restart | Run **`ChalkboardWallpaper-Setup.exe`** again (it installs the helper), or turn on Lively's *Disk cache*. |
| The board doesn't appear after restarting the PC (boards are still there) | Lively itself didn't start. In Lively open **Settings → General** and turn on **Start with Windows**. |
| Two screens show two different boards | In Lively, apply the wallpaper with **Span across screens**. |
| Folders don't open / "pairing error" | Run **`ChalkboardWallpaper-Setup.exe`** again. This is needed after re-adding the wallpaper to Lively by hand. |
| The lock screen doesn't change | Set the lock screen to **Picture** (Windows Settings → Personalization → Lock screen), then check `%LOCALAPPDATA%\ChalkboardWallpaper\helper.log`. |
| My antivirus warns about the installer or helper | Since 4.2 the helper is a regular program instead of a script, which antivirus tools trust much more. The installer is not code-signed yet, so a new release can still get a warning. Don't turn your antivirus off: check the file on [VirusTotal](https://www.virustotal.com) and report it as a false positive to your antivirus vendor (for Kaspersky: [opentip.kaspersky.com](https://opentip.kaspersky.com)). |
| Can I use `Ctrl+Z`? | It's left out on purpose: Lively also sends keys to the desktop, where `Ctrl+Z` undoes your last file operation. Use ↶ in the menu. |

### Updating from an older version

Download the new **`ChalkboardWallpaper-Setup.exe`** and run it. Coming from 4.1 or older? It replaces the old script-based helper automatically. It updates the wallpaper in place and keeps all your boards. (Older boards from version 1–3 move over automatically as **Board 1**.)

### Privacy and security

- The wallpaper runs under a strict Content Security Policy: no remote code, no `eval`, and it connects only to the helper on your own PC.
- Everything it loads (saved boards, backup files) is validated. Text is always shown as plain text, so HTML and scripts never run.
- The helper checks the Host header (against DNS rebinding), pairs with one wallpaper and gives it a **secret key that changes every time it starts**; requests without the key are refused. It limits request sizes, checks file types by content, and opens only folders you picked yourself in the Windows folder picker.
- Boards on disk are **encrypted** with your Windows account (DPAPI). The page itself uses no inline scripts or inline styles.
- Every commit runs **250+ automated tests** on Linux and Windows ([Tests](https://github.com/asafgiray/chalkboard-wallpaper/actions/workflows/tests.yml)), plus CodeQL and [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/asafgiray/chalkboard-wallpaper). The project meets the [OpenSSF Best Practices](https://www.bestpractices.dev/projects/18342) passing criteria.

---

<a id="turkce"></a>
## 🇹🇷 Türkçe

Masaüstüne doğrudan yaz ve çiz, yapışkan notlar ve yapılacaklar listeleri yapıştır, aralarına oklar çek, klasörlerini tahtaya koy. Bilgisayarı kapatıp açsan da her şey bıraktığın yerde kalır. İki ekranda da çalışır, kilit ekranında da görünür.

### Özellikler

- ✏️ **Çiz:** kalem, tebeşir, fosforlu kalem ve silgi; ayrıca **kutu, daire ve düz çizgi** (çizgi 0°/45°/90°'ye kendiliğinden oturur).
- 🖥️ **Masaüstü alanı:** masaüstündeki dosya ve kısayollar, gerçek simgeleriyle tahtada bir tebeşir çerçevenin içinde. Masaüstüne bir şey kaydedince orada da belirir; dokununca açılır. Windows'un masaüstü simgeleri gizli kalabilir.
- 🪢 **Kement:** bir alanın etrafını çiz (çizimler dahil); taşı, kopyala, sil ya da bir çerçeveye al.
- 🖼️ **Tebeşir çerçeveler:** notları, klasörleri ve kısayolları bir başlık altında topla (ör. *Yazılım*). Başlığından tutup taşıyınca içindeki her şey gelir; boyutlandır ya da katla.
- 🗒️ **Yapışkan not ve yapılacaklar listesi:** başlık ve içerik, 6 kâğıt rengi, 3 boyut, tik atılan listeler. **Kalın, italik, üstü çizili, fosforlu vurgu, başlık ve madde işareti**, üç yazı boyutu; nottaki bağlantılar tarayıcıda açılır.
- 🔎 **Tüm tahtalarında ara.**
- 📷 **Resim, dosya ve uygulama kısayolu, tebeşir saat ve dört tasarımlı takvim (yaprak, ay, tebeşir, hafta).**
- ❓ **Yardım içinde:** ilk açılışta kendi dilinde kısa bir tur, her özelliğin ne işe yaradığını ve nerede olduğunu gösteren aranabilir **?** listesi ve **Hata bildir** (GitHub'da hazır doldurulmuş sayfa açar).
- 🎛️ **Kendine göre ayarla:** saat rengi ve yazısı, 12/24 saat, takvim rengi, kesikli ya da düz çerçeve, masaüstü simge boyutu ve sıralaması, tahtaya uygun klasör simgeleri (Tebeşir, Kâğıt, Kraft), resim çerçevesi. Bir öğenin ayarları için üzerine basılı tut.
- 😀 **500'den fazla emoji çıkartma:** kâğıttan kesilmiş gibi, en sık kullandıkların en üstte.
- ↗️ **Mıknatıslı oklar:** notlara yapışır, not taşınınca peşinden gelir.
- 🗂️ **10 tahtaya kadar** (İş, Ev, Ders…): her birinin kendi çizimi, notları ve arka planı vardır.
- ↶ **Her şeyi geri al ve yinele.** Bir şey silince hemen **Geri al** düğmesi çıkar.
- 👁️ **Odak modu** tek tıkla tüm tahtayı gizler. 📌 **Sabitle** ile öğeler yanlışlıkla taşınmaz.
- 💾 **Yedek:** tek dosyalık yedek ve geri yükleme, haftalık otomatik yedek ve **PNG olarak kaydet**.
- 📁 **Klasör kısayolları:** tahtadaki simgeye dokununca klasör Dosya Gezgini'nde açılır.
- 🔒 **Kilit ekranı:** `Win + L`'ye bastığında tahtan orada.
- 🖥️🖥️ **Çift ekran:** iki ekran tek bir tahta olur. Monitörü çıkarınca her şey tek ekrana sığar.
- 🎨 **7 arka plan** (kara tahta, yeşil tahta, koyu kareli, kareli, çizgili ve noktalı defter, mantar pano) ve isteğe bağlı **saydam GIF** katmanı. Koyu ve açık zemin arasında geçince çizimlerin rengi de değişir, okunur kalır.
- 🌍 **Türkçe ve İngilizce:** Windows'un diline göre açılır, Ayarlar'dan değiştirilebilir.
- 🪶 **Bilgisayarı yormaz.** Boştayken iş yapmaz; oyun ya da video tam ekrandayken kendini duraklatır. Hiçbir şey bilgisayarından çıkmaz: hesap yok, internet yok.

![Menü ve ayarlar](docs/menu-tr.jpg)

### Kurulum (yaklaşık 1 dakika)

1. **[ChalkboardWallpaper-Setup.exe dosyasını indir](https://github.com/asafgiray/chalkboard-wallpaper/releases/latest/download/ChalkboardWallpaper-Setup.exe)** ve çift tıkla.
   Windows *"Windows bilgisayarınızı korudu"* derse **Ek bilgi → Yine de çalıştır**'a tıkla (kurulum henüz kod imzalı değil).
2. **İleri**'ye tıkla, seçeneklerini işaretle, **Kur**'a tıkla. Bu kadar.

Windows Türkçeyse kurulum Türkçe, diğer dillerde İngilizce açılır. Gerisini kendisi yapar, yönetici izni gerekmez:

- **[Lively Wallpaper](https://www.rocksdanister.com/lively/)** yoksa kurar (bu duvar kâğıdını çalıştıran ücretsiz, açık kaynak program; önce sorar),
- Lively'de notlara yazabilmen için **klavye girişini** ve kayıt için ek güvenceyi açar (eski Lively ayarların yedeklenir),
- küçük **[yardımcı programı](#yardimci-program)** kurar ve duvar kâğıdını uygular,
- istersen: tahtayı **iki ekrana** yayar, tıklamaları yakalayan **masaüstü simgelerini** gizler ve **kilit ekranı** ayarını açar,
- **Chalkboard Wallpaper**'ı Windows **Ayarlar → Uygulamalar** listesine ekler; diğer programlar gibi oradan kaldırabilirsin.

Bitince masaüstünün sol üstündeki düğmeye tıkla. Kısa bir rehber sana her şeyi gösterir.

> Antivirüsünü kapatman **gerekmez**, lütfen kapatma. Kurulum ve yardımcı program bu depodaki kaynak koddan ([`installer/`](installer), [`app/`](app)) GitHub Actions'ta derlenir; doğrulanabilir imzalı bir derleme kaydı vardır.

<details>
<summary><b>Elle kurulum</b> (kendin yapmak istersen ya da Lively'yi Microsoft Store'dan kurduysan)</summary>

1. Lively Wallpaper'ı Microsoft Store'dan ya da `winget install rocksdanister.LivelyWallpaper` ile kur.
2. Lively'de **+** düğmesine tıkla, `dist\ChalkboardWallpaper.zip` dosyasını seç, **Chalkboard**'u seçip **Uygula**'ya tıkla. İki ekranın varsa **Ekranlara yay (Span)** seç.
3. Yardımcı program için kurulumu yine de çalıştır: Lively'nin hazır olduğunu kendisi görür.
4. Lively **Ayarlar → Duvar kâğıdı**: **Duvar kâğıdı girişi**ni **Klavye** yap; istersen **Web tarayıcısı → Disk önbelleği**ni aç.
5. Masaüstüne sağ tıkla → **Görünüm** → **Masaüstü simgelerini göster** işaretini kaldır.
6. Kilit ekranı: Windows **Ayarlar → Kişiselleştirme → Kilit ekranı → Resim**.

</details>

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
| 🪢 Kement | Çizimlerin ve öğelerin etrafını çiz; sürükleyerek taşı, kopyala, sil ya da çerçeveye al. |
| ➕ Ekle | Masaüstü alanı, çerçeve, dosya/uygulama kısayolu, klasör, resim, saat, takvim yaprağı. |
| 🔎 Ara (menünün üstünde) | Tüm tahtalarındaki notları, listeleri, kısayolları ve çerçeveleri bulur. |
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

Duvar kâğıdının kendisi bir web sayfasıdır ve web sayfaları dosyalarına dokunamaz. Küçük yardımcı program (`ChalkboardHelper.exe`, kaynak kodu [`app/`](app) klasöründe) bilgisayar gerektiren işleri ekler:

| | Yardımcısız | Yardımcıyla |
|---|---|---|
| Çizim, not, tahtalar, geri al… | ✅ | ✅ |
| Tahtalar yeniden başlatmada kaybolmaz | ⚠️ yalnız Lively'de *Disk önbelleği* açıksa | ✅ her zaman (diske kaydedilir) |
| Klasör kısayolları | ❌ | ✅ |
| Masaüstü alanı, dosya/uygulama kısayolları, bağlantıları açma | ❌ | ✅ |
| Kilit ekranında tahta | ❌ | ✅ |
| `Belgeler\Chalkboard`'a yedek ve PNG, haftalık otomatik yedek | ❌ (yalnız İndirilenler) | ✅ |

Yalnız `127.0.0.1`'i (kendi bilgisayarın) dinler, internete bağlanmaz, klavyeni ya da ekranını okumaz ve yalnız eşleştiği Chalkboard duvar kâğıdından gelen istekleri kabul eder. Yalnız şu an masaüstünde duran ya da senin Windows seçme penceresinde seçtiğin dosyaları açabilir; açma işini her zaman Dosya Gezgini yapar, çift tıklamakla aynıdır. Nottaki bağlantılar yalnız düz `http`/`https` adresiyse ve sen onaylayınca açılır. Tahtaları ve resimleri `%LOCALAPPDATA%\ChalkboardWallpaper` klasörüne Windows hesabınla **şifreleyerek** (DPAPI) kaydeder: bilgisayardaki diğer kullanıcılar ya da dosyaları kopyalayan biri okuyamaz. `Belgeler\Chalkboard`'daki yedekler bilerek şifresizdir; Windows'u yeniden kursan ya da başka bilgisayara geçsen de geri yükleyebilesin diye. Her şeyi kaldırmak için Windows **Ayarlar → Uygulamalar**'da **Chalkboard Wallpaper**'ı kaldır. Tahtalarının saklanıp saklanmayacağını sorar; yedeklerine hiç dokunmaz.

### Sık sorulanlar ve sorun giderme

| Sorun | Çözüm |
|---|---|
| Tıklayınca çizmiyor | Masaüstünün önünde pencere olmasın (`Win + D`). İlk tıklama yalnız masaüstünü öne getirebilir. |
| Notlarda harfler iki kez çıkıyor | Birkaç harf içinde kendiliğinden düzelir. Düzelmezse Ayarlar → Gelişmiş → *Çift harf düzeltmesi: Açık*. |
| Notlara yazamıyorum | Lively'de klavye girişi kapalı. **`ChalkboardWallpaper-Setup.exe`** dosyasını yeniden çalıştır ya da Lively'de **Ayarlar → Duvar kâğıdı → Giriş → Klavye** seç. |
| Yeniden başlatınca tahtalarım gitti | **`ChalkboardWallpaper-Setup.exe`** dosyasını yeniden çalıştır (yardımcıyı kurar) ya da Lively'de *Disk önbelleği*ni aç. |
| Bilgisayarı yeniden açınca tahta gelmiyor (tahtalar duruyor) | Lively kendisi açılmadı. Lively'de **Ayarlar → Genel** bölümünde **Windows ile başlat**'ı aç. |
| İki ekranda iki ayrı tahta var | Duvar kâğıdını Lively'de **Ekranlara yay (Span)** ile uygula. |
| Klasör açılmıyor / "eşleşme hatası" | **`ChalkboardWallpaper-Setup.exe`** dosyasını yeniden çalıştır. Duvar kâğıdını Lively'ye elle yeniden ekledikten sonra bu gerekir. |
| Kilit ekranı değişmiyor | Kilit ekranını **Resim** yap (Windows Ayarlar → Kişiselleştirme → Kilit ekranı), sonra `%LOCALAPPDATA%\ChalkboardWallpaper\helper.log` dosyasına bak. |
| Antivirüs kurulum ya da yardımcı için uyarıyor | 4.2'den beri yardımcı bir betik değil, normal bir programdır; antivirüsler buna çok daha az takılır. Kurulum henüz kod imzalı olmadığı için yeni bir sürümde yine uyarı çıkabilir. Antivirüsü kapatma: dosyayı [VirusTotal](https://www.virustotal.com)'da kontrol et ve antivirüs firmasına yanlış alarm olarak bildir (Kaspersky için: [opentip.kaspersky.com](https://opentip.kaspersky.com)). |
| `Ctrl+Z` neden yok? | Bilerek yok: Lively tuşları masaüstüne de iletir ve orada `Ctrl+Z` son dosya işlemini geri alır. Menüdeki ↶ düğmesini kullan. |

### Eski sürümden güncelleme

Yeni **`ChalkboardWallpaper-Setup.exe`** dosyasını indirip çalıştır. 4.1 ya da daha eskisinden mi geliyorsun? Eski betikli yardımcıyı kendisi değiştirir. Duvar kâğıdını yerinde günceller, tüm tahtaların kalır. (Sürüm 1–3'ten kalan tahtan kendiliğinden **Tahta 1** olarak taşınır.)

### Gizlilik ve güvenlik

- Duvar kâğıdı sıkı bir içerik güvenlik politikasıyla (CSP) çalışır: dışarıdan kod yok, `eval` yok; yalnız kendi bilgisayarındaki yardımcıya bağlanır.
- Yüklenen her veri (kayıtlı tahtalar, yedek dosyaları) doğrulanır. Metinler her zaman düz metin olarak gösterilir; HTML ve betikler asla çalışmaz.
- Yardımcı, Host başlığını denetler (DNS rebinding'e karşı), tek bir duvar kâğıdıyla eşleşir ve ona **her açılışta değişen gizli bir anahtar** verir; anahtarsız istekler reddedilir. İstek boyutlarını sınırlar, dosya türlerini içeriğinden doğrular ve yalnız senin Windows'un klasör seçme penceresinden seçtiğin klasörleri açar.
- Diskteki tahtalar Windows hesabınla **şifrelenir** (DPAPI). Sayfanın kendisinde satır içi betik de satır içi stil de yoktur.
- Her commit'te Linux ve Windows'ta **250'den fazla otomatik test** çalışır ([Tests](https://github.com/asafgiray/chalkboard-wallpaper/actions/workflows/tests.yml)); ayrıca CodeQL ve [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/asafgiray/chalkboard-wallpaper). Proje [OpenSSF Best Practices](https://www.bestpractices.dev/projects/18342) "passing" ölçütlerini karşılıyor.

---

## For developers / Geliştiriciler için

```
installer/              Setup.exe (NSIS, Turkish/English): ChalkboardSetup.nsi, strings.nsh, artwork
app/                    helper app (C#, .NET Framework 4.x, no dependencies): HTTP on 127.0.0.1, DPAPI storage,
                        lock screen, icons; plus the steps the installer runs (--configure, --quit, ...)
wallpaper/              the Lively wallpaper / Lively'ye giden duvar kâğıdı
  index.html, css/style.css
  js/main.js            start-up, Lively hooks
  js/storage.js         boards, IndexedDB + helper sync (session token), backup/restore, PNG export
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
tools/build_app.py      builds build/ChalkboardHelper.exe (csc.exe on Windows, Mono mcs elsewhere)
tools/build_dist.py     builds dist/ChalkboardWallpaper-Setup.exe and dist/ChalkboardWallpaper.zip (+ SHA256SUMS.txt)
tests/run_tests.py      features, user behaviour, upgrades, encryption, token (Playwright + real helper)
tests/stress_tests.py   extreme usage: full boards, 16 MP ink, undo storms, board-switch races, crashes
tests/attack_tests.py   security: DNS rebinding, origin spoofing, token, malformed HTTP, DoS, JSON/PNG bombs, XSS
tests/setup_tests.py    installer steps against a simulated Lively, both languages, AV-safe patterns
tests/windows_smoke.py  real Windows: csc build, real DPAPI and icons, silent install + uninstall (CI only)
.github/workflows/      Tests (every commit), CodeQL, Scorecard, Release (on v* tags)
```

Build / paketle:
```bash
python tools/build_dist.py            # dist/ChalkboardWallpaper-Setup.exe, dist/ChalkboardWallpaper.zip (needs Mono + NSIS on Linux)
python tools/build_dist.py --check    # were the committed dist files built from the current sources?
```

Run the tests / testleri çalıştır (no Windows needed / Windows gerekmez):
```bash
pip install --require-hashes -r tests/requirements.txt
export CHROME=/path/to/chrome PWSH=/path/to/pwsh
python tests/run_tests.py && python tests/stress_tests.py && python tests/feature_tests.py && python tests/attack_tests.py && python tests/setup_tests.py
```

Release / sürüm yayınlamak: `git tag v4.2.0 && git push origin v4.2.0` → GitHub Actions builds the zips and creates the release.

Found a security problem? Please read [SECURITY.md](SECURITY.md). / Güvenlik açığı mı buldun? [SECURITY.md](SECURITY.md)'yi oku.

Issues and pull requests are welcome. / Hata bildirimleri ve katkılar memnuniyetle karşılanır.

## License / Lisans

[MIT](LICENSE) © asafgiray
