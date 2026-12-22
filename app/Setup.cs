// Kurulum programının (Setup.exe) çağırdığı adımlar. Kurulum penceresi bu komutları çalıştırır:
//   ChalkboardHelper.exe --quit                 çalışan yardımcıyı kibarca kapatır
//   ChalkboardHelper.exe --find-lively          Lively kurulu mu? (çıkış kodu 0 = evet)
//   ChalkboardHelper.exe --configure [...]      Lively'yi ayarlar, duvar kâğıdını kütüphaneye koyar ve uygular
//   ChalkboardHelper.exe --remove-wallpaper     kaldırırken duvar kâğıdını Lively kütüphanesinden çıkarır
// Hiçbir şey internetten indirilmez, virüs koruması ayarlarına dokunulmaz.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace Chalkboard
{
    class LivelyInfo { public string Kind, Exe, Data; }

    // Her satırı UTF-16 olarak dosyaya ekler ve dosyayı hemen bırakır: kurulum penceresi aynı anda okuyabilir
    class LogWriter : TextWriter
    {
        readonly string path;
        public LogWriter(string p) { path = p; }
        public override Encoding Encoding { get { return new UnicodeEncoding(false, false); } }
        public override void WriteLine(string line)
        {
            for (int i = 0; i < 100; i++)
            {
                try { File.AppendAllText(path, line + "\r\n", new UnicodeEncoding(false, false)); return; }
                catch (IOException) { Thread.Sleep(20); }
            }
        }
    }

    static class Setup
    {
        static bool Test { get { return Environment.GetEnvironmentVariable("CHALKBOARD_SETUP_TEST") != null; } }
        static string Env(string n) { var v = Environment.GetEnvironmentVariable(n); return string.IsNullOrEmpty(v) ? null : v; }
        static string L(string tr, string en) { return Helper.L(tr, en); }
        static TextWriter Out = Console.Out;
        static string Lad;
        const string StoreFamily = "12030rocksdanister.LivelyWallpaper_97hta09mmv6hy";
        static LivelyInfo Lively;

        static void Say(string tr, string en) { Out.WriteLine(L(tr, en)); Out.Flush(); }
        static void Good(string tr, string en) { Say("✓ " + tr, "✓ " + en); }
        static void Warn(string tr, string en) { Say("! " + tr, "! " + en); }

        public static int Main2(string[] args)
        {
            string outFile = Arg(args, "--out");
            if (outFile != null) Out = new LogWriter(outFile);          // kurulum penceresi bu dosyayı canlı okur
            else if (args.Contains("--utf16"))
            {
                // Kurulum penceresi çıktıyı UTF-16 olarak okur (Türkçe harfler bozulmasın)
                var w = new StreamWriter(Console.OpenStandardOutput(), new UnicodeEncoding(false, false));   // BOM yok: kurulum penceresi UTF-16'yı kendisi tanır
                w.AutoFlush = true; Out = w;
            }
            else
            {
                // Pencereli (winexe) programda Console.OutputEncoding çalışmaz; Windows'ta çıktı ANSI'ye düşüp
                // Türkçe harfler bozuluyordu. UTF-8 doğrudan yazılır.
                var w = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
                w.AutoFlush = true; Out = w;
            }
            if (Env("CHALKBOARD_SETUP_LANG") != null) { Helper.UiLang = Env("CHALKBOARD_SETUP_LANG"); Helper.IsTr = Helper.UiLang == "tr"; }
            Lad = Helper.LocalAppData();
            try
            {
                if (args.Contains("--quit")) return QuitHelper();
                if (args.Contains("--find-lively")) { var l = FindLively(); if (l == null) return 1; Out.WriteLine(l.Kind + "|" + (l.Exe ?? "")); return 0; }
                if (args.Contains("--configure")) return Configure(args);
                if (args.Contains("--remove-wallpaper")) return RemoveWallpaper();
                if (args.Contains("--check-helper")) return CheckHelper();
            }
            catch (Exception e) { Say("✗ Beklenmeyen hata: " + e.Message, "✗ Unexpected error: " + e.Message); return 1; }
            return 2;
        }

        static string Arg(string[] a, string name) { int i = Array.IndexOf(a, name); return i >= 0 && i + 1 < a.Length ? a[i + 1] : null; }

        // ---------- Yardımcıyı kapat ----------
        static bool HelperAlive()
        {
            try { using (var c = new TcpClient()) { var r = c.BeginConnect("127.0.0.1", Helper.Port, null, null); bool ok = r.AsyncWaitHandle.WaitOne(500) && c.Connected; return ok; } }
            catch { return false; }
        }
        public static int QuitHelper()
        {
            if (!HelperAlive()) return 0;
            try
            {
                using (var c = new TcpClient("127.0.0.1", Helper.Port))
                {
                    c.ReceiveTimeout = 3000;
                    var s = c.GetStream();
                    var req = Encoding.ASCII.GetBytes("POST /quit HTTP/1.1\r\nHost: 127.0.0.1:" + Helper.Port + "\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}");
                    s.Write(req, 0, req.Length);
                    var buf = new byte[512]; try { s.Read(buf, 0, buf.Length); } catch { }
                }
            }
            catch { }
            var end = DateTime.UtcNow.AddSeconds(6);
            while (DateTime.UtcNow < end && HelperAlive()) Thread.Sleep(200);
            if (HelperAlive()) KillOldHelpers();     // kapanma isteğine yanıt veremeyen eski sürüm (dosyası kilitli kalıp güncellenemiyordu)
            Thread.Sleep(300);
            return HelperAlive() ? 1 : 0;
        }

        // Kurulumdan sonra yardımcı yanıt veriyor mu? (en çok 15 sn bekler)
        static int CheckHelper()
        {
            var end = DateTime.UtcNow.AddSeconds(Test ? 3 : 15);
            while (DateTime.UtcNow < end)
            {
                if (HelperAlive()) { Good("Yardımcı program çalışıyor.", "The helper app is running."); return 0; }
                Thread.Sleep(300);
            }
            string crash = Path.Combine(Lad, "ChalkboardWallpaper", "helper-crash.log"), log = Path.Combine(Lad, "ChalkboardWallpaper", "helper.log");
            Warn("Yardımcı program yanıt vermiyor. Virüs koruması engellemiş olabilir; ayrıntılar: " + (File.Exists(crash) ? crash : log),
                 "The helper app is not responding. Antivirus software may have blocked it; details: " + (File.Exists(crash) ? crash : log));
            return 1;
        }

        // Yalnız bizim kurulum klasörümüzdeki ChalkboardHelper.exe süreçleri, bu süreç hariç
        static void KillOldHelpers()
        {
            int me = Process.GetCurrentProcess().Id;
            string dir = Path.Combine(Lad, "ChalkboardWallpaper");
            foreach (var p in Process.GetProcessesByName("ChalkboardHelper"))
            {
                try
                {
                    if (p.Id == me) continue;
                    string path = null; try { path = p.MainModule.FileName; } catch { }
                    if (path != null && !path.StartsWith(dir, StringComparison.OrdinalIgnoreCase)) continue;
                    p.Kill(); p.WaitForExit(3000);
                }
                catch { }
                finally { p.Dispose(); }
            }
        }

        // ---------- Lively ----------
        static string StoreData() { return Path.Combine(Lad, "Packages", StoreFamily, "LocalCache", "Local", "Lively Wallpaper"); }
        public static LivelyInfo FindLively()
        {
            if (Test)
            {
                var v = Env("CHALKBOARD_SETUP_LIVELY");
                if (v == "store") return new LivelyInfo { Kind = "store", Data = StoreData() };
                if (v != null && File.Exists(v)) return new LivelyInfo { Kind = "classic", Exe = v, Data = Path.Combine(Lad, "Lively Wallpaper") };
                return null;
            }
            var cands = new List<string>();
            try
            {
                const string key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\{E3E43E1B-DEC8-44BF-84A6-243DBA3F2CB1}_is1";
                foreach (var k in new[] { Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key), Microsoft.Win32.Registry.LocalMachine.OpenSubKey(key),
                                          Microsoft.Win32.Registry.LocalMachine.OpenSubKey(key.Replace(@"Software\Microsoft", @"Software\WOW6432Node\Microsoft")) })
                {
                    if (k == null) continue;
                    using (k) { var loc = k.GetValue("InstallLocation") as string; if (!string.IsNullOrEmpty(loc)) cands.Add(Path.Combine(loc, "Lively.exe")); }
                }
            }
            catch { }
            cands.Add(Path.Combine(Lad, "Programs", "Lively Wallpaper", "Lively.exe"));
            var pf = Env("ProgramFiles"); if (pf != null) cands.Add(Path.Combine(pf, "Lively Wallpaper", "Lively.exe"));
            foreach (var c in cands) if (File.Exists(c)) return new LivelyInfo { Kind = "classic", Exe = c, Data = Path.Combine(Lad, "Lively Wallpaper") };
            if (Directory.Exists(Path.Combine(Lad, "Packages", StoreFamily))) return new LivelyInfo { Kind = "store", Data = StoreData() };
            return null;
        }
        static string FakeRunning { get { return Path.Combine(Lad, "fake-lively-running"); } }
        static string FakeLog { get { return Path.Combine(Lad, "fake-lively.log"); } }
        static bool LivelyRunning()
        {
            if (Test) return File.Exists(FakeRunning);
            return Process.GetProcessesByName("Lively").Length > 0;
        }
        // Lively'nin komut satırı: çalışan Lively'ye komut iletir (https://github.com/rocksdanister/lively/wiki/Command-Line-Controls)
        static void LivelyCmd(params string[] argv)
        {
            string line = string.Join(" ", argv.Select(a => Regex.IsMatch(a, "\\s") ? "\"" + a + "\"" : a));
            if (Test)
            {
                File.AppendAllText(FakeLog, line + "\n", new UTF8Encoding(false));
                if (line == "app --shutdown true") File.Delete(FakeRunning);
                return;
            }
            using (var p = Process.Start(new ProcessStartInfo(Lively.Exe, line) { UseShellExecute = false, CreateNoWindow = true })) { p.WaitForExit(15000); }
        }
        static void StartLively()
        {
            if (Test) { File.WriteAllText(FakeRunning, "1"); File.AppendAllText(FakeLog, "START\n", new UTF8Encoding(false)); return; }
            using (Process.Start(new ProcessStartInfo(Lively.Exe) { UseShellExecute = true })) { }
        }
        static bool WaitUntil(Func<bool> cond, double seconds)
        {
            var end = DateTime.UtcNow.AddSeconds(seconds);
            while (DateTime.UtcNow < end) { if (cond()) return true; Thread.Sleep(Test ? 50 : 500); }
            return cond();
        }

        // JSON'u yeniden yazmadan yalnız gereken değeri değiştir (Lively'nin diğer ayarlarına dokunmaz)
        public static string SetJsonValue(string text, string name, string value)
        {
            var re = new Regex("(\"" + Regex.Escape(name) + "\"\\s*:\\s*)(-?\\d+|true|false|null|\"[^\"]*\")");
            if (re.IsMatch(text)) return re.Replace(text, m => m.Groups[1].Value + value, 1);
            int i = text.IndexOf('{');
            if (i < 0) return text;
            return text.Substring(0, i + 1) + "\"" + name + "\": " + value + "," + text.Substring(i + 1);
        }

        static string FindExistingCopy(string libWalls)
        {
            if (!Directory.Exists(libWalls)) return null;
            foreach (var d in new DirectoryInfo(libWalls).GetDirectories().OrderByDescending(x => x.LastWriteTime))
            {
                var info = Path.Combine(d.FullName, "LivelyInfo.json");
                if (File.Exists(info) && File.Exists(Path.Combine(d.FullName, "js", "storage.js")))
                {
                    try { if (Regex.IsMatch(File.ReadAllText(info, Encoding.UTF8), "\"Title\"\\s*:\\s*\"Chalkboard", RegexOptions.IgnoreCase)) return d.FullName; } catch { }
                }
            }
            return null;
        }
        static void CopyDir(string src, string dst)
        {
            Directory.CreateDirectory(dst);
            foreach (var f in Directory.GetFiles(src)) File.Copy(f, Path.Combine(dst, Path.GetFileName(f)), true);
            foreach (var d in Directory.GetDirectories(src)) CopyDir(d, Path.Combine(dst, Path.GetFileName(d)));
        }
        static string WallpaperDir(string settingsFile, out string text, out bool bom)
        {
            text = null; bom = false;
            string dir = Path.Combine(Lively.Data, "Library");
            if (!File.Exists(settingsFile)) return dir;
            var bytes = File.ReadAllBytes(settingsFile);
            bom = bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF;
            text = Encoding.UTF8.GetString(bytes, bom ? 3 : 0, bytes.Length - (bom ? 3 : 0));
            var m = Regex.Match(text, "\"WallpaperDir\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
            if (m.Success && m.Groups[1].Value.Length > 0) { try { var d = Json.Parse("\"" + m.Groups[1].Value + "\"") as string; if (!string.IsNullOrEmpty(d)) dir = d; } catch { } }
            return dir;
        }

        static void InfoBox(string tr, string en)
        {
            if (Test) return;
            System.Windows.Forms.MessageBox.Show(L(tr, en), "Chalkboard Wallpaper", System.Windows.Forms.MessageBoxButtons.OK, System.Windows.Forms.MessageBoxIcon.Information);
        }

        // Çıkış: 0 tamam, 10 tamam ama son adım elle (Store sürümü), 11 tamam ama bağlantı doğrulanamadı, 3 Lively yok, 1 hata
        static int Configure(string[] args)
        {
            bool span = args.Contains("--span"), hideIcons = args.Contains("--hide-icons");
            string wallSrc = Arg(args, "--wallpaper");
            if (wallSrc == null || !File.Exists(Path.Combine(wallSrc, "LivelyInfo.json")))
            {
                Say("✗ Kurulum dosyaları eksik. Kurulumu yeniden indirip çalıştırın.", "✗ Setup files are missing. Download and run the setup again.");
                return 1;
            }
            Lively = FindLively();
            if (Lively == null) { Say("✗ Lively Wallpaper bulunamadı.", "✗ Lively Wallpaper was not found."); return 3; }
            bool isStore = Lively.Kind == "store";
            Good(isStore ? "Lively bulundu (Microsoft Store sürümü)" : "Lively bulundu: " + Lively.Exe, isStore ? "Found Lively (Microsoft Store version)" : "Found Lively: " + Lively.Exe);

            // Lively'yi kapat
            string settingsFile = Path.Combine(Lively.Data, "Settings.json");
            if (!isStore)
            {
                if (!File.Exists(settingsFile))
                {
                    Say("Lively ilk kez açılıyor...", "Starting Lively for the first time...");
                    if (!LivelyRunning()) StartLively();
                    if (Test && Env("CHALKBOARD_SETUP_FAKE_FIRSTRUN") != null) { Directory.CreateDirectory(Path.GetDirectoryName(settingsFile)); File.WriteAllText(settingsFile, "{\"IsFirstRun\":true,\"InputForward\":1}"); }
                    if (!WaitUntil(() => File.Exists(settingsFile), 40)) Warn("Lively ayar dosyası oluşmadı; ayarları elle yapmanız gerekebilir.", "Lively did not create its settings file; you may need to set it by hand.");
                    if (!Test) Thread.Sleep(3000);
                }
                if (LivelyRunning())
                {
                    Say("Lively kısa bir süre kapatılıyor...", "Closing Lively for a moment...");
                    LivelyCmd("closewp", "--monitor", "-1");      // açılışta eski duvar kâğıdı geri gelip eşleşmeyi kapmasın
                    if (!Test) Thread.Sleep(800);
                    LivelyCmd("app", "--shutdown", "true");
                    if (!WaitUntil(() => !LivelyRunning(), 20)) Warn("Lively kapanmadı; ayarlar yine de denenecek.", "Lively did not close; trying anyway.");
                }
            }
            else if (LivelyRunning())
            {
                InfoBox("Lively açık. Lütfen kapatın: saatin yanındaki Lively simgesine sağ tıklayıp \"Çıkış\"ı seçin. Sonra Tamam'a basın.",
                        "Lively is running. Please close it: right-click the Lively icon next to the clock and choose \"Exit\". Then click OK.");
                WaitUntil(() => !LivelyRunning(), 10);
            }

            // Ayarlar
            string text; bool bom;
            string wallpaperDir = WallpaperDir(settingsFile, out text, out bom);
            if (text != null)
            {
                string nw = SetJsonValue(text, "InputForward", "2");          // 2 = fare + klavye (notlara yazmak için)
                nw = SetJsonValue(nw, "CefDiskCache", "true");                 // tarayıcı deposu yeniden açılışta silinmesin
                if (span) nw = SetJsonValue(nw, "WallpaperArrangement", "1");  // 1 = ekranlara yay
                if (nw != text)
                {
                    File.Copy(settingsFile, settingsFile + ".chalkboard-backup", true);
                    File.WriteAllText(settingsFile, nw, new UTF8Encoding(bom));
                }
                Good("Klavye girişi ve kayıt güvencesi açıldı (eski ayarlar yedeklendi).", "Keyboard input and the extra saving safety net are on (old settings backed up).");
                if (span) Good("Tahta ekranlara yayılacak.", "The board will span your screens.");
            }
            else Warn("Lively ayarları bulunamadı. Lively > Ayarlar > Duvar Kâğıdı > Giriş: \"Klavye\" seçin.", "Lively settings not found. In Lively > Settings > Wallpaper > Input, choose \"Keyboard\".");

            // Duvar kâğıdını kütüphaneye kopyala (eski kopya varsa yerinde güncelle)
            string libWalls = Path.Combine(wallpaperDir, "wallpapers");
            Directory.CreateDirectory(libWalls);
            string target = FindExistingCopy(libWalls);
            bool updated = target != null;
            if (target == null) target = Path.Combine(libWalls, "chalkboard-wallpaper");
            CopyDir(wallSrc, target);
            Good(updated ? "Önceki kopya güncellendi: " + target : "Kütüphaneye eklendi: " + target, updated ? "Updated the existing copy: " + target : "Added to the library: " + target);

            // Uygula
            if (isStore)
            {
                Warn("Microsoft Store sürümünde son adım elle yapılır: Lively'yi açıp Kütüphane'de \"Chalkboard\"a tıklayın.",
                     "With the Microsoft Store version the last step is manual: open Lively and click \"Chalkboard\" in the Library.");
                return 10;
            }
            string pinFile = Path.Combine(Lad, "ChalkboardWallpaper", "data", "origin.txt");
            if (!LivelyRunning()) StartLively();
            WaitUntil(LivelyRunning, 20);
            if (!Test) Thread.Sleep(6000);                                     // Lively'nin hazır olmasını bekle
            Say("Duvar kâğıdı uygulanıyor...", "Applying the wallpaper...");
            LivelyCmd("setwp", "--file", target);
            if (hideIcons) LivelyCmd("app", "--showIcons", "false");
            if (Test && Env("CHALKBOARD_SETUP_FAKE_PAIR") != null) { Directory.CreateDirectory(Path.GetDirectoryName(pinFile)); File.WriteAllText(pinFile, "https://x.localhost"); }
            if (WaitUntil(() => File.Exists(pinFile), Test ? 2 : 40))
            {
                Good("Duvar kâğıdı çalışıyor ve yardımcı programa bağlandı.", "The wallpaper is running and connected to the helper app.");
                return 0;
            }
            Warn("Bağlantı doğrulanamadı. Masaüstünde tahta görünmüyorsa Lively'yi açıp Kütüphane'de \"Chalkboard\"a tıklayın.",
                 "Could not confirm the connection. If you don't see the board, open Lively and click \"Chalkboard\" in the Library.");
            return 11;
        }

        static int RemoveWallpaper()
        {
            Lively = FindLively();
            if (Lively == null) return 0;
            string text; bool bom;
            string libWalls = Path.Combine(WallpaperDir(Path.Combine(Lively.Data, "Settings.json"), out text, out bom), "wallpapers");
            string target = FindExistingCopy(libWalls);
            if (target == null) return 0;
            if (Lively.Kind == "classic" && LivelyRunning()) { LivelyCmd("closewp", "--monitor", "-1"); if (!Test) Thread.Sleep(1500); }
            try { Directory.Delete(target, true); Good("Duvar kâğıdı Lively'den kaldırıldı.", "The wallpaper was removed from Lively."); }
            catch { Warn("Duvar kâğıdı Lively'den kaldırılamadı; Lively'de Chalkboard'a sağ tıklayıp Sil'i seçin.", "Could not remove the wallpaper from Lively; right-click Chalkboard in Lively and choose Delete."); }
            return 0;
        }
    }
}
