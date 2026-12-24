# Microsoft Store başvuru metinleri / Store submission texts

Partner Center'da istenen alanlara buradan kopyalanır.

## Description (English)

**Requires the free Lively Wallpaper app (separate download from the Microsoft Store).**

Turn your desktop into a chalkboard. Write notes, draw, make to-do lists, add a calendar, folders and shortcuts, and move everything around right on your wallpaper.

- Notes, lists, frames, arrows, shapes, pictures and emoji
- Several boards you can switch between
- Your board on the lock screen (optional)
- Boards are saved encrypted on your computer; automatic backups go to your Documents folder
- No account, no ads, no data collection. Open source (MIT)

After installing, a short guide shows how to add the board to Lively in three steps.

## Açıklama (Türkçe)

**Ücretsiz Lively Wallpaper programı gerekir (Microsoft Store'dan ayrıca indirilir).**

Masaüstünüzü bir kara tahtaya çevirin. Not yazın, çizin, yapılacaklar listesi hazırlayın, takvim, klasör ve kısayol ekleyin; hepsini duvar kâğıdınızın üzerinde taşıyın.

- Notlar, listeler, çerçeveler, oklar, şekiller, resimler ve emojiler
- Aralarında geçiş yapabileceğiniz birden çok tahta
- İsterseniz tahtanız kilit ekranınızda
- Tahtalar bilgisayarınızda şifreli saklanır; otomatik yedekler Belgeler klasörünüze kaydedilir
- Hesap, reklam ve veri toplama yok. Açık kaynak (MIT)

Kurulumdan sonra kısa bir rehber, tahtayı Lively'ye üç adımda eklemeyi gösterir.

## Why runFullTrust is needed (restricted capability)

This is a .NET Framework desktop app packaged as MSIX, so it needs runFullTrust to run. It listens on 127.0.0.1:51777 only, so that the wallpaper running inside Lively Wallpaper can save boards to disk (encrypted with DPAPI), write backups to Documents\Chalkboard, show the names and icons of desktop files, open files the user clicks, and set the lock screen image if the user turns that on. It does not connect to the internet, does not need administrator rights and does not write to other apps' files.

## Notes for certification

1. Install Lively Wallpaper from the Microsoft Store and open it.
2. Open Chalkboard Wallpaper and follow the three steps in its window: show the wallpaper file, drag it onto Lively, click Chalkboard in the Library.
3. In Lively, choose Settings > Wallpaper > Input > Keyboard to type in notes.

The window then says "The board is connected and ready". No account is needed.

## Screenshots / Ekran görüntüleri

1920x1080 PNG, her dil için dört tane (Store en az bir tane ister): 1-notes, 2-calendar, 3-desktop, 4-cork.

| | English | Türkçe |
|---|---|---|
| 1 | Notes, lists and chalk drawings on your desktop | Masaüstünüzde notlar, listeler ve tebeşir çizimleri |
| 2 | Calendar, clock and to-do lists | Takvim, saat ve yapılacaklar listesi |
| 3 | Your desktop files on the board | Masaüstü dosyalarınız tahtada |
| 4 | Frames and a cork board theme | Çerçeveler ve mantar pano teması |

## Links

- Privacy policy: https://github.com/asafgiray/chalkboard-wallpaper/blob/main/PRIVACY.md (main dalına alındıktan sonra açılır)
- Support: https://github.com/asafgiray/chalkboard-wallpaper/issues
- Category: Personalization

## Yüklemeden önce

Partner Center'da ad ayrıldıktan sonra "Product identity" sayfasındaki `Package/Identity/Name`, `Publisher` ve `PublisherDisplayName` değerleri `store/identity.json` dosyasına yazılır; paket yeniden üretilir.

Store sürümündeki duvar kâğıdı `wallpaper/` ile aynıdır; yalnız "Setup.exe" geçen yazılar paketlenirken değişir (`tools/build_store.py`, TEXTS).
App Certification Kit sonucu CI'daki "Store package" işinde yazılır. "Blocked executables" (isteğe bağlı) yardımcının Dosya Gezgini'ni açmasından gelir.
