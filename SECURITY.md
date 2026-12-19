# Security Policy / Güvenlik Politikası

## Reporting a vulnerability / Açık bildirme

**English:** Please do **not** open a public issue for security problems. Use GitHub's private
vulnerability reporting instead: <https://github.com/asafgiray/chalkboard-wallpaper/security/advisories/new>
(**Security → Report a vulnerability** on this repository). Include the version,
steps to reproduce and the impact. You will get an answer within 7 days. Fixes are released as soon
as possible and credited to you if you wish.

**Türkçe:** Güvenlik sorunları için lütfen herkese açık issue **açmayın**. Bu repodaki
**Security → Report a vulnerability** (özel bildirim) bölümünü kullanın:
<https://github.com/asafgiray/chalkboard-wallpaper/security/advisories/new> Sürümü, adım adım nasıl
tekrarlanacağını ve etkisini yazın. 7 gün içinde yanıt verilir; düzeltme en kısa sürede yayınlanır
ve isterseniz adınız teşekkür olarak eklenir.

### Disclosure timeline / Açıklama takvimi

1. Acknowledgement within 7 days / 7 gün içinde alındı yanıtı.
2. A fix or mitigation within 30 days for confirmed vulnerabilities / doğrulanan açıklar için 30 gün içinde düzeltme.
3. Coordinated public disclosure (GitHub Security Advisory) after the fix is released, normally
   within 90 days of the report / düzeltme yayınlandıktan sonra, genelde bildirimden en geç 90 gün
   içinde koordineli açıklama.

## Supported versions / Desteklenen sürümler

| Version | Supported |
|---|---|
| 4.2.x | ✅ |
| 4.1.x | ⚠️ security fixes only until 2027-06 |
| 4.0.x | ⚠️ security fixes only until 2027-03 |
| < 4 | ❌ (please update / lütfen güncelleyin) |

## Scope and design / Kapsam ve tasarım

- The wallpaper runs under a strict Content Security Policy: no remote code, no `eval`, no inline
  scripts **and no inline styles** (`style-src 'self'`). It validates everything it loads: saved
  boards, backup files, browser storage.
- The helper app listens only on `127.0.0.1:51777`, checks the `Host` header (DNS rebinding),
  pairs with one wallpaper origin and hands that origin a **random 256-bit session token** that
  changes on every start (`POST /pair`). Every data request must carry it in `X-Chalkboard-Token`
  (constant-time comparison), otherwise `401`. It rejects cross-site browser requests, limits
  request size, header time and JSON depth, checks file types by content and writes only to its own
  data folder and `Documents\Chalkboard`.
- Since 4.2 the helper is a small C# program (`app/`, .NET Framework 4.x, no third-party code) and the
  installer is NSIS (`installer/`). The installer runs per user without admin rights, writes only to
  `%LOCALAPPDATA%\ChalkboardWallpaper`, the user's `Run` key, the user's uninstall entry and Lively's
  settings/library, and starts no script interpreter. It downloads nothing unless the user asks it to
  install Lively (winget or Microsoft Store).
- The only program the helper starts is File Explorer (`explorer.exe`). It hands Explorer only a
  folder or file the user picked in a Windows picker, a file that is on the user's desktop at that
  moment (looked up by an opaque ID, never a path from the page), or a link that is a plain
  `http`/`https` URL without credentials, quotes or other schemes (notes ask before opening).
- Boards, the board index, folder/file shortcuts and pictures on boards are stored **encrypted at rest** with Windows DPAPI
  (`CurrentUser` scope plus an application-specific entropy). Plaintext files from older versions,
  including `.bak` copies, are encrypted on first start. Backups (`.chalkboard` files in
  `Documents\Chalkboard`) are intentionally **not** encrypted so they can be restored after a
  Windows reinstall or on another PC; treat them like any personal document.
- Out of scope: attacks that already run code as the same Windows user. Such a program can ask DPAPI
  to decrypt the files or read the session token from the running helper, exactly as the user can.
  The token and encryption protect against other websites, other Windows users, offline copies of
  the disk and stolen backups of the app folder, not against malware already running as you.

## Automated checks / Otomatik denetimler

Every commit runs on GitHub Actions: `tests/run_tests.py`, `tests/stress_tests.py`,
`tests/feature_tests.py`, `tests/attack_tests.py`, `tests/setup_tests.py` (Linux) and `tests/windows_smoke.py` (real Windows:
helper built with csc.exe, real DPAPI, silent install and uninstall), plus CodeQL and OpenSSF Scorecard. All GitHub Actions are pinned to
commit SHAs and test dependencies to hashes; Dependabot proposes updates weekly.
