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

- The wallpaper runs under a strict Content Security Policy (no remote code, no `eval`, no inline
  scripts) and validates everything it loads: saved boards, backup files, browser storage.
- The helper app listens only on `127.0.0.1:51777`, checks the `Host` header (DNS rebinding),
  pairs with one wallpaper origin, rejects cross-site browser requests, limits request size, header
  time and JSON depth, checks file types by content and writes only to its own data folder and
  `Documents\Chalkboard`.
- Out of scope: attacks that already require running code as the same Windows user (such a program
  can read the user's files directly).

Automated security tests: `tests/attack_tests.py` (also `tests/run_tests.py` sections 13 and 23).
