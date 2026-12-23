# Changelog / Sürüm notları

All notable changes are listed here. Versions follow [Semantic Versioning](https://semver.org).
Tüm önemli değişiklikler burada listelenir. Sürüm numaraları [Anlamsal Sürümleme](https://semver.org)'ye uyar.

## 4.2.0 — 2026-12-18

### Added / Eklendi
- **Fixes from testing on a real PC / Gerçek bilgisayardaki denemeden düzeltmeler:**
  - **The helper answered no request on real Windows** ("Method not found: String.Split(Char, StringSplitOptions)"):
    it was compiled on Linux against Mono's libraries. It is now compiled against the .NET Framework 4.8 reference
    assemblies, and the Windows CI job installs the very Setup.exe users download. This one bug caused the empty
    desktop area, the unchanged lock screen and boards not being saved. / Yardımcının Windows'ta hiçbir isteğe
    yanıt verememesi düzeltildi.
  - Switching boards could empty the previous board when neither the helper nor the browser storage worked;
    boards are now kept in memory while switching, stored without Blobs (Lively's storage rejected them), and you
    are warned if nothing can be saved. / Tahta değişince eskisinin boşalması düzeltildi.
  - The helper now serves every connection on its own thread: idle connections kept open by Lively's browser no
    longer block it (the wallpaper showed "helper app required" although it was running).
  - Drawing no longer flickers or stutters: the drawing layer stays on screen instead of being swapped for a
    picture after every stroke; strokes pass over notes and emoji instead of getting stuck on them.
  - Lively sends some keys twice: Enter and Backspace in notes are de-duplicated too, so bullets continue on Enter,
    end on a second Enter, and no blank lines appear. Empty lines are no longer turned into bullets.
  - Menus open where they belong (they flashed in the corner first); lists such as emoji scroll by dragging.
  - Arrows connect to the note inside a frame rather than the frame, several arrows can start from one note,
    and they leave from the note's edge.
  - Frames hold things (notes, folders, shortcuts, pictures...), not emoji or drawings, and move smoothly.
  - Focus mode hides drawings and emoji too, and turns itself off when you start drawing or adding something.
  - Second round / İkinci tur:
    - The desktop area resizes from every edge and corner and scrolls inside when it holds more files than fit
      (wheel or drag; a scroll never opens a file). / Masaüstü alanı her kenardan boyutlanır, içinde kayar.
    - Dragging the desktop area, a frame or a note over other notes and emoji no longer stutters or jumps back:
      a second "press" that Lively sends while the button is held is ignored, moves are followed on the whole
      page and applied once per frame. / Taşırken takılma ve eski yere dönme düzeltildi.
    - The lock screen shows the new board right after you switch boards (it waited a few seconds before).
    - The emoji list keeps its scroll position after picking; the first-run tour no longer covers the welcome
      note; a new desktop area or frame is placed away from drawings.
    - The installer's last page explains how to make Lively start with Windows.
  - Fourth round / Dördüncü tur:
    - Lock screen: a scrolled desktop area stays inside its frame and shows the same files as the board; long note
      and frame titles are shortened. / Kilit ekranında kaydırılan masaüstü alanı artık çerçeveden taşmıyor.
    - Shapes are drawn straight on the pen's fast canvas instead of a separate layer, and undo records no longer
      read pixels back from the graphics card. / Şekiller kalemle aynı hızlı tuvalde; gecikme giderildi.
    - Calendar designs: tear-off, month, chalk, week. / Takvim tasarımları: yaprak, ay, tebeşir, hafta.
  - Third round / Üçüncü tur:
    - Feature tips: the first time a feature becomes active on the board, a short tip explains what it does and how
      to use it (18 features; can be turned off in Settings > Advanced). / Özellik ipuçları.
    - Desktop area: rest the mouse on the new ▲ ▼ strip and the list scrolls by itself. Lively never passes the mouse
      wheel to wallpapers, so the wheel cannot work there. / Tekerleksiz kaydırma şeridi.
    - Installer: larger type, texts that were cut off now fit (checked on real Windows in both languages), live
      progress, quiet music with an on/off button. / Kurulum: kesilen yazılar düzeltildi, müzik ve kapatma düğmesi.
    - Fixes from a full review: doubled Enter in to-do lists and note titles; bug report closing while you type;
      doubled letters in Help; the helper froze while a file picker was open; the lock screen kept the old board
      after creating/deleting a board or when a window opened right away; pinned areas could be resized; boards kept
      only in memory were missing from backups; an interrupted save is now restored from its last good copy.
- **Resize notes from any edge or corner:** drag a note's left, right, top or bottom edge or a corner; the text
  size stays the same. Picking Small/Medium/Large in the note menu goes back to a square note.
  **Notlar her kenardan ve köşeden boyutlandırılıyor;** yazı boyutu değişmez.
- The menu is now fully opaque, so notes behind it no longer show through. / Menü artık tam opak.
- Setup checks that the helper app really runs and says what to do if antivirus software blocked it;
  the helper writes `helper-crash.log` if it ever fails to start.
- **Real installer:** `ChalkboardWallpaper-Setup.exe`, a Turkish/English setup wizard (Next → options → Install)
  instead of the zip with a command window. Installs per user without admin rights, can install Lively for you,
  and appears in Windows Settings → Apps with a proper uninstaller (asks whether to keep your boards).
  **Gerçek kurulum programı:** komut penceresi yerine Türkçe/İngilizce kurulum sihirbazı; Ayarlar → Uygulamalar'dan kaldırılır.
- **The helper is now a program, not a script:** `ChalkboardHelper.exe` (C#, .NET Framework 4.x, built in CI from `app/`)
  replaces the PowerShell helper, with exactly the same protocol and data. Antivirus tools flagged the old
  "hidden PowerShell started at logon" pattern (e.g. Kaspersky *PDM:Trojan.Win32.Generic*, a false positive).
  Setup no longer runs any script at all. Updating from 4.1 replaces the old helper automatically.
  **Yardımcı artık betik değil, program:** antivirüslerin takıldığı PowerShell yapısı kalktı; veriler ve bağlantı aynı.
- **Desktop area:** your real desktop files and shortcuts, with their Windows icons, live on the board
  inside a chalk frame; new files show up within seconds and a tap opens them. Desktop icons can stay hidden.
  **Masaüstü alanı:** masaüstündeki dosya ve kısayollar gerçek simgeleriyle tahtada, canlı.
- **Chalk frames:** group notes, folders, shortcuts and drawings under a title; drag the title and
  everything inside comes along (drawings too); resize, fold and unfold.
  **Tebeşir çerçeveler:** başlıklı, katlanabilir gruplar; içindekiler ve çizimler birlikte taşınır.
- **Lasso:** select drawings and items freely, then move, copy, delete or put them in a frame.
  Drawings are no longer stuck where you drew them. / **Kement:** çizimler artık taşınabilir.
- **Formatted notes:** bold, italic, strikethrough, highlight, headings, bullets (`- `, `# `),
  three text sizes; links in notes open in your browser after a confirmation.
  **Biçimli notlar** ve tıklanabilir bağlantılar.
- **Search across all boards** (Turkish-aware). / **Tüm tahtalarda arama.**
- **Pictures** (pinned photo look), **file and app shortcuts**, a **chalk digital clock** and a
  **tear-off daily calendar**. / Resim, kısayol, tebeşir saat, günlük takvim yaprağı.

- **Personalisation:** clock colour, chalk or plain lettering, 12/24-hour (small AM/PM), date on/off;
  calendar colour; frame line colour and solid/dashed line; desktop-area icon size, folder icon and
  sort order; picture frame (photo, tape, none). / Saat rengi ve yazısı, 12/24 saat, takvim rengi,
  çerçeve çizgisi, masaüstü simge boyutu, klasör simgesi ve sıralama, resim çerçevesi.
- **First-run tour** in your language (Turkish if Windows is Turkish, English otherwise): 8 short
  steps that point at the real buttons; skip any time, restart from Help. / İlk açılış rehberi.
- **Help (? button):** a searchable list of every feature with what it does and a "Show" button that
  highlights where it is. / Yardım: her özelliğin ne işe yaradığı ve nerede olduğu, "Göster" ile.
- **Report a bug:** pick a category, optionally describe it; a pre-filled GitHub issue opens in your
  browser (version, Windows and screen details can be included; never notes or file names).
  / Hata bildirimi: kategori + isteğe bağlı açıklama, GitHub'da hazır sayfa.
- **Folder icons that match the board:** Chalk (drawn on the board, follows the background), Paper
  and Kraft, for board folders and the desktop area; Windows' own folder icon is still an option.
  / Tahtaya uygun klasör simgeleri: Tebeşir, Kâğıt, Kraft.

### Changed / Değişti
- Language check: every menu, tooltip and item option is fully English or fully Turkish (now an
  automated test); the untouched welcome note follows the interface language; default names
  ("Folder", "Shortcut") are shown in the current language; installer messages use proper
  Turkish letters. / Dil denetimi: menüler iki dilde de karışmıyor; Türkçe karakter düzeltmeleri.
- Switching between dark and light backgrounds recolours existing drawings and arrows so they stay
  readable; one Undo reverts both. / Açık/koyu zemine geçince çizimler okunur kalıyor.
- Backups now include pictures. / Yedekler resimleri de içeriyor.

### Security / Güvenlik
- Helper v6. Only files currently on the desktop, or picked by you in a Windows file picker, can be
  opened, and Explorer does the opening. Links must be plain `http`/`https` (no credentials, quotes or
  other schemes). Pictures are stored encrypted with DPAPI. Rich note data is validated; pasted HTML
  is inserted as plain text.
- New feature test suite (59 checks) runs on every commit. The setup suite now tests the installer steps (20 checks),
  and the Windows job builds the installer, installs and uninstalls it silently on a real Windows machine.

## 4.1.0 — 2026-12-18

### Added / Eklendi
- One-click setup (`Kurulum - Setup.cmd`): installs Lively if needed, configures it, installs the
  helper and applies the wallpaper. `Kaldir - Uninstall.cmd` removes the helper.
  Tek tıkla kurulum ve kaldırma.
- One-time hint when Lively's keyboard input is off. / Klavye girişi kapalıysa bir kerelik ipucu.
- Continuous integration on Linux and real Windows for every commit, CodeQL, OpenSSF Scorecard,
  Dependabot, reproducible release zips with SHA-256 sums.

### Security / Güvenlik
- Helper v5: a random 256-bit session token, renewed on every start, is required for every data
  request. / Her açılışta yenilenen oturum anahtarı.
- Boards are encrypted at rest with Windows DPAPI; older plaintext files are migrated.
  / Tahtalar diskte şifreli.
- Strict CSP: `style-src 'self'` (no `unsafe-inline`). / Katı CSP.

## 4.0.1 — 2026-12-18

### Security / Güvenlik
- Fixed (found by our own attack tests / kendi saldırı testlerimizle bulundu):
  PNG decompression bomb (CVSS 4.0), slowloris (3.3), deeply nested JSON (3.3),
  bidirectional characters in exported file names (2.5); log flooding is rate-limited.

### Fixed / Düzeltildi
- Faster rendering of full boards, undo, arrow dragging, the lock screen image and very large pastes;
  quicker reconnect after a helper crash; rapid board switching.

## 4.0.0 — 2026-12-18
- Up to 10 boards, undo/redo with an Undo toast, one-file backups and weekly auto backup, focus mode,
  pinning, to-do lists, shapes, highlighter, PNG export, Turkish and English.

## 3.0.0 — 2026-12-17
- Two monitors, magnetic arrows, folder shortcuts, backgrounds, GIF layer, performance and security work.

## 2.x and earlier / ve öncesi — 2026-12-17
- First release: interactive chalkboard wallpaper, notes, emoji, lock screen, helper app.
