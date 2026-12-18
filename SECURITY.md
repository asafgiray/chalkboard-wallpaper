# Security Policy / Güvenlik Politikası

## Reporting a vulnerability / Açık bildirme

**English:** Please do **not** open a public issue for security problems. Use GitHub's private
reporting instead: **Security → Report a vulnerability** on this repository. Include the version,
steps to reproduce and the impact. You will get an answer within 7 days. Fixes are released as soon
as possible and credited to you if you wish.

**Türkçe:** Güvenlik sorunları için lütfen herkese açık issue **açmayın**. Bu repodaki
**Security → Report a vulnerability** (özel bildirim) bölümünü kullanın. Sürümü, adım adım nasıl
tekrarlanacağını ve etkisini yazın. 7 gün içinde yanıt verilir; düzeltme en kısa sürede yayınlanır
ve isterseniz adınız teşekkür olarak eklenir.

## Supported versions / Desteklenen sürümler

| Version | Supported |
|---|---|
| 4.x | ✅ |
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
- Boards, the board index and folder shortcuts are stored **encrypted at rest** with Windows DPAPI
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
`tests/attack_tests.py`, `tests/setup_tests.py` (Linux) and `tests/windows_smoke.py` (real Windows,
PowerShell 5.1, real DPAPI), plus CodeQL and OpenSSF Scorecard. All GitHub Actions are pinned to
commit SHAs and test dependencies to hashes; Dependabot proposes updates weekly.
