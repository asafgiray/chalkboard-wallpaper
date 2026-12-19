# Contributing / Katkıda bulunma

Thank you for helping! / Katkın için teşekkürler!

## Reporting bugs and ideas / Hata ve öneri bildirme
- Open an issue: <https://github.com/asafgiray/chalkboard-wallpaper/issues>. Write your Windows version,
  Lively version, what you did and what happened. A screenshot helps.
- Security problems: **do not** open a public issue, see [SECURITY.md](SECURITY.md).
- Issue açarken Windows ve Lively sürümünü, ne yaptığını ve ne olduğunu yaz. Güvenlik sorunları için
  herkese açık issue açma, [SECURITY.md](SECURITY.md)'ye bak.

Bug reports and feature requests get an answer, usually within a week.
Hata bildirimlerine ve özellik isteklerine genelde bir hafta içinde yanıt verilir.

## Pull requests
1. Fork the repository and create a branch.
2. Keep the code style of the file you change (plain ES modules in `wallpaper/js`, C# for .NET Framework 4.x
   in `app/`, NSIS in `installer/`, no new dependencies or build step for the wallpaper).
3. **Test policy / Test politikası:** every new feature or bug fix must come with an automated test in
   `tests/` (a new `ok(...)` check in the matching suite). Pull requests without tests for new
   behaviour are not merged. / Her yeni özellik ya da hata düzeltmesi `tests/` altında otomatik bir
   testle gelmelidir.
4. Run the tests locally (see the README) or let GitHub Actions run them on your pull request.
   All suites must pass on Linux and Windows.
5. If you change files in `wallpaper/`, `app/` or `installer/`, run `python tools/build_dist.py`
   (needs Mono and NSIS on Linux) and commit the updated `dist/` files.
6. Add a line to [CHANGELOG.md](CHANGELOG.md).

The helper and installer must not use patterns that antivirus tools treat as suspicious
(`-ExecutionPolicy Bypass`, VBScript/`wscript.exe`, downloading and running code, base64 payloads,
keyboard hooks, `DllImport`). Never ask users to disable their antivirus.

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
