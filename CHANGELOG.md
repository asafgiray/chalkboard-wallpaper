# Changelog / Sürüm notları

All notable changes are listed here. Versions follow [Semantic Versioning](https://semver.org).
Tüm önemli değişiklikler burada listelenir. Sürüm numaraları [Anlamsal Sürümleme](https://semver.org)'ye uyar.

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
