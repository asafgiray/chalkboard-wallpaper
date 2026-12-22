/*
  Chalkboard Wallpaper - Yardımcı Program / Helper (protokol sürümü 6)
  ---------------------------------------------------------------------
  Ne yapar / What it does:
  * Tahtaları diske kaydeder (kalıcı kayıt) -> %LOCALAPPDATA%\ChalkboardWallpaper\data
  * İstenince tek dosyalık yedek ve PNG kaydeder; haftalık otomatik yedek alır -> Belgeler\Chalkboard
  * Tahtaları diskte Windows'un kullanıcıya özel şifrelemesiyle (DPAPI) saklar
  * Tahtanın güncel görüntüsünü Windows kilit ekranı resmi yapar
  * Senin seçtiğin klasörleri, masaüstündeki dosyaları ve seçtiğin kısayolları Dosya Gezgini'yle açar
  * Nottaki bir bağlantıyı (yalnız http/https) varsayılan tarayıcıda açar
  * Senin seçtiğin GIF'i duvar kâğıdına verir; tahtaya eklediğin resimleri diskte şifreli saklar

  Ne yapmaz: internete bağlanmaz, klavye/fare okumaz, ekran görüntüsü almaz, program indirmez.
  Kendisi yalnız Dosya Gezgini'ni (explorer.exe) başlatır.

  Güvenlik:
  * Yalnız 127.0.0.1:51777 (bu bilgisayar) dinlenir; Host başlığı denetlenir (DNS rebinding).
  * Tarayıcıdan gelen istek yalnız Lively'nin yerel sayfasından (https://<...>.localhost) kabul edilir
    ve ilk bağlanan sayfayla eşleşilir. Kurulumu yeniden çalıştırmak eşleşmeyi sıfırlar.
  * Eşleşen sayfa her açılışta değişen gizli bir oturum anahtarı alır; anahtarsız istek reddedilir.
  * Her istek için boyut sınırı vardır.
*/
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace Chalkboard
{
    class Entry { public string id, name, path, kind; }
    class DeskItem { public string id, name, kind, ext, m, path; }

    static partial class Helper
    {
        public const int HelperVersion = 6;
        public const int Port = 51777;
        static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);

        static string Root, DataDir, MediaDir, StateFile, InkFile, FoldersFile, PinFile, IndexFile, BoardsDir, ConfigFile, ImagesDir, LogFile;
        public static string UiLang = "en";
        public static bool IsTr;
        public static string L(string tr, string en) { return IsTr ? tr : en; }
        static string Env(string n) { var v = Environment.GetEnvironmentVariable(n); return string.IsNullOrEmpty(v) ? null : v; }

        public static string LocalAppData()
        {
            return Env("LOCALAPPDATA") ?? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        }

        public static void InitLang()
        {
            try { UiLang = (CultureInfo.CurrentUICulture.TwoLetterISOLanguageName ?? "en").ToLowerInvariant(); } catch { }
            if (Env("CHALKBOARD_TEST_LANG") != null) UiLang = Env("CHALKBOARD_TEST_LANG");
            if (!Regex.IsMatch(UiLang, "^[a-z]{2,3}$") || UiLang == "iv") UiLang = "en";
            IsTr = UiLang == "tr";
        }

        static void InitPaths()
        {
            Root = Path.Combine(LocalAppData(), "ChalkboardWallpaper");
            DataDir = Path.Combine(Root, "data");
            MediaDir = Path.Combine(DataDir, "media");
            StateFile = Path.Combine(DataDir, "state.json");
            InkFile = Path.Combine(DataDir, "ink.png");
            FoldersFile = Path.Combine(DataDir, "folders.json");
            PinFile = Path.Combine(DataDir, "origin.txt");
            IndexFile = Path.Combine(DataDir, "index.json");
            BoardsDir = Path.Combine(DataDir, "boards");
            ConfigFile = Path.Combine(DataDir, "config.json");
            ImagesDir = Path.Combine(DataDir, "images");
            LogFile = Path.Combine(Root, "helper.log");
            Directory.CreateDirectory(MediaDir);
            Directory.CreateDirectory(BoardsDir);
            Directory.CreateDirectory(ImagesDir);
        }

        static string GetDocsDir()
        {
            string d = Env("CHALKBOARD_TEST_DOCS");
            if (d == null)
            {
                string docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
                if (string.IsNullOrEmpty(docs)) docs = Path.Combine(Env("USERPROFILE") ?? ".", "Documents");
                d = Path.Combine(docs, "Chalkboard");
            }
            Directory.CreateDirectory(d);
            return d;
        }

        public static void Log(string msg)
        {
            try
            {
                if (LogFile == null) return;
                var fi = new FileInfo(LogFile);
                if (fi.Exists && fi.Length > 512 * 1024) fi.Delete();
                File.AppendAllText(LogFile, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) + "  " + msg + "\r\n", Utf8);
            }
            catch { }
        }

        static DateTime DenyLast = DateTime.MinValue; static int DenyCount;
        static void DenyLog(string what)
        {
            DenyCount++;
            if ((DateTime.UtcNow - DenyLast).TotalSeconds < 5) return;
            string w = what.Length > 200 ? what.Substring(0, 200) + "…" : what;
            Log("Reddedildi (" + DenyCount + "): " + w);
            DenyLast = DateTime.UtcNow; DenyCount = 0;
        }

        static string Hex(byte[] b, int n) { var sb = new StringBuilder(); for (int i = 0; i < n; i++) sb.Append(b[i].ToString("x2")); return sb.ToString(); }
        static readonly RandomNumberGenerator Rng = RandomNumberGenerator.Create();
        static string NewId() { var b = new byte[8]; Rng.GetBytes(b); return Hex(b, 8); }
        static bool IsMatchI(string s, string re) { return s != null && Regex.IsMatch(s, re, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant); }

        // ---------- Diskte şifreleme (DPAPI) ----------
        static readonly byte[] EncMagic = { 0x43, 0x42, 0x45, 0x4E, 0x43, 0x31 };   // "CBENC1"
        static readonly byte[] EncEntropy = Encoding.UTF8.GetBytes("ChalkboardWallpaper/data/v5");
        public static string Enc = "none";

        static void InitEnc()
        {
            if (Env("CHALKBOARD_TEST_FAKE_DPAPI") != null) { Enc = "test"; return; }
            try
            {
                if (Environment.OSVersion.Platform != PlatformID.Win32NT) throw new PlatformNotSupportedException("DPAPI");
                var probe = ProtectedData.Protect(new byte[] { 1, 2, 3 }, EncEntropy, DataProtectionScope.CurrentUser);
                if (ProtectedData.Unprotect(probe, EncEntropy, DataProtectionScope.CurrentUser).Length == 3) Enc = "dpapi";
            }
            catch (Exception e) { Log("Şifreleme kullanılamıyor, dosyalar şifresiz saklanacak: " + e.Message); }
        }
        static byte[] Join(byte[] a, byte[] b) { var r = new byte[a.Length + b.Length]; Buffer.BlockCopy(a, 0, r, 0, a.Length); Buffer.BlockCopy(b, 0, r, a.Length, b.Length); return r; }
        static bool HasMagic(byte[] b) { if (b == null || b.Length < 6) return false; for (int i = 0; i < 6; i++) if (b[i] != EncMagic[i]) return false; return true; }
        static SymmetricAlgorithm TestAes() { var a = new AesManaged(); a.Key = SHA256.Create().ComputeHash(Encoding.UTF8.GetBytes("chalkboard-test-only")); return a; }
        static byte[] Protect(byte[] plain)
        {
            if (Enc == "dpapi") return Join(EncMagic, ProtectedData.Protect(plain, EncEntropy, DataProtectionScope.CurrentUser));
            if (Enc == "test")
            {
                using (var a = TestAes()) { a.GenerateIV(); var c = a.CreateEncryptor().TransformFinalBlock(plain, 0, plain.Length); return Join(EncMagic, Join(a.IV, c)); }
            }
            return plain;
        }
        static byte[] Unprotect(byte[] data)
        {
            if (!HasMagic(data)) return data;
            var body = new byte[data.Length - 6]; Buffer.BlockCopy(data, 6, body, 0, body.Length);
            if (Enc == "dpapi") return ProtectedData.Unprotect(body, EncEntropy, DataProtectionScope.CurrentUser);
            if (Enc == "test")
            {
                using (var a = TestAes()) { var iv = new byte[16]; Buffer.BlockCopy(body, 0, iv, 0, 16); a.IV = iv; return a.CreateDecryptor().TransformFinalBlock(body, 16, body.Length - 16); }
            }
            throw new CryptographicException("encrypted-but-no-key");
        }
        static byte[] ReadSecure(string path) { return File.Exists(path) ? Unprotect(File.ReadAllBytes(path)) : null; }
        static string ReadSecureText(string path) { var b = ReadSecure(path); return b == null ? null : Utf8.GetString(b); }
        static void WriteAtomic(string path, byte[] bytes)
        {
            string tmp = path + ".tmp";
            File.WriteAllBytes(tmp, bytes);
            if (File.Exists(path))
            {
                // Tek adımda değiştir: elektrik kesilse bile ya eski ya yeni dosya yerinde kalır
                try { File.Replace(tmp, path, path + ".bak", true); return; } catch (Exception) { }
                File.Copy(path, path + ".bak", true); File.Delete(path);
            }
            File.Move(tmp, path);
        }
        static void WriteSecure(string path, byte[] bytes) { WriteAtomic(path, Protect(bytes)); }

        // Yazma yarıda kalmışsa (dosya yok ama .bak var) son sağlam kopyayı geri koy
        static void RestoreInterrupted()
        {
            foreach (var dir in new[] { DataDir, BoardsDir })
                foreach (var b in Directory.GetFiles(dir, "*.bak"))
                {
                    string f = b.Substring(0, b.Length - 4);
                    if (!File.Exists(f)) { File.Copy(b, f); Log("Yarım kalan kayıt geri getirildi: " + Path.GetFileName(f)); }
                }
        }

        static void ProtectExistingFiles()
        {
            if (Enc == "none") return;
            var paths = new List<string>();
            try { paths.AddRange(Directory.GetFiles(BoardsDir)); } catch { }
            foreach (var p in new[] { IndexFile, StateFile, InkFile, FoldersFile }) { paths.Add(p); paths.Add(p + ".bak"); }
            int n = 0;
            foreach (var f in paths.Distinct())
            {
                if (!File.Exists(f) || f.EndsWith(".tmp", StringComparison.OrdinalIgnoreCase)) continue;
                var b = File.ReadAllBytes(f);
                if (HasMagic(b)) continue;
                if (f.EndsWith(".bak", StringComparison.OrdinalIgnoreCase)) { File.Delete(f); continue; }
                string tmp = f + ".tmp";
                File.WriteAllBytes(tmp, Protect(b)); File.Delete(f); File.Move(tmp, f);
                n++;
            }
            if (n > 0) Log(n + " dosya şifrelendi");
        }

        // ---------- Oturum anahtarı ----------
        static string SessionToken;
        static bool TestToken(string given)
        {
            if (string.IsNullOrEmpty(given) || given.Length != SessionToken.Length) return false;
            int diff = 0;
            for (int i = 0; i < SessionToken.Length; i++) diff |= given[i] ^ SessionToken[i];
            return diff == 0;
        }

        // ---------- Klasör/kısayol kayıtları ----------
        static List<Entry> GetFolders()
        {
            var r = new List<Entry>();
            try
            {
                if (!File.Exists(FoldersFile)) return r;
                var l = Json.Parse(ReadSecureText(FoldersFile));
                var list = l as List<object> ?? (l is Dictionary<string, object> ? new List<object> { l } : new List<object>());
                foreach (var o in list)
                {
                    var e = new Entry { id = Json.GetStr(o, "id"), name = Json.GetStr(o, "name"), path = Json.GetStr(o, "path"), kind = Json.GetStr(o, "kind") };
                    if (e.id != null && e.path != null) r.Add(e);
                }
            }
            catch { }
            return r;
        }
        static void SaveFolders(List<Entry> list)
        {
            var sb = new StringBuilder("[");
            for (int i = 0; i < list.Count; i++)
            {
                var e = list[i];
                if (i > 0) sb.Append(',');
                sb.Append("{\"id\":").Append(Json.Q(e.id)).Append(",\"name\":").Append(Json.Q(e.name)).Append(",\"path\":").Append(Json.Q(e.path))
                  .Append(",\"kind\":").Append(Json.Q(e.kind == "file" ? "file" : "dir")).Append('}');
            }
            sb.Append(']');
            WriteSecure(FoldersFile, Utf8.GetBytes(sb.ToString()));
        }

        static string GetImageType(byte[] b)
        {
            if (b == null || b.Length < 12) return null;
            if (b[0] == 0x47 && b[1] == 0x49 && b[2] == 0x46 && b[3] == 0x38) return "gif";
            if (b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47) return "png";
            if (b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "jpg";
            if (b[0] == 0x52 && b[1] == 0x49 && b[2] == 0x46 && b[3] == 0x46 && b[8] == 0x57 && b[9] == 0x45 && b[10] == 0x42 && b[11] == 0x50) return "webp";
            return null;
        }

        // ---------- Tahtalar, yedek, PNG ----------
        static string BoardFile(string id, string ext) { return Path.Combine(BoardsDir, id + "." + ext); }
        static string UniquePath(string dir, string b, string ext)
        {
            string p = Path.Combine(dir, b + "." + ext); int i = 2;
            while (File.Exists(p) || Directory.Exists(p)) { p = Path.Combine(dir, b + "-" + i + "." + ext); i++; }
            return p;
        }
        static string SafeName(string name)
        {
            string n = Regex.Replace(name ?? "", "[\\\\/:*?\"<>|\\x00-\\x1f\\x7f\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]", "");
            n = Regex.Replace(n, "\\.\\.+", ".").Trim().Trim('.');
            if (n.Length > 60) n = n.Substring(0, 60).Trim();
            if (n.Length == 0 || IsMatchI(n, "^(CON|PRN|AUX|NUL|COM\\d|LPT\\d)$")) n = "Chalkboard";
            return n;
        }
        static string Stamp() { return DateTime.Now.ToString("yyyy-MM-dd-HHmm", CultureInfo.InvariantCulture); }

        static IEnumerable<string> IndexBoardIds(object ix)
        {
            var boards = Json.Get(ix, "boards") as List<object>;
            if (boards == null) yield break;
            foreach (var b in boards)
            {
                var id = Json.Get(b, "id");
                var s = id == null ? "" : Convert.ToString(id, CultureInfo.InvariantCulture);
                if (Regex.IsMatch(s, "^[a-z0-9]{8,32}$")) yield return s;
            }
        }

        static void Prune(string dir, string pattern, int keep)
        {
            foreach (var f in new DirectoryInfo(dir).GetFiles(pattern).OrderByDescending(x => x.LastWriteTime).Skip(keep))
                try { f.Delete(); } catch { }
        }

        static string NewBackup(string kind)
        {
            if (!File.Exists(IndexFile)) return null;
            string indexText = ReadSecureText(IndexFile);
            if (indexText == null || !indexText.TrimStart().StartsWith("{")) return null;
            var ix = Json.Parse(indexText);
            string docs = GetDocsDir();
            string stamp = Stamp();
            string b = kind == "auto" ? "Chalkboard-auto-" + stamp : kind == "safety" ? "Chalkboard-before-restore-" + stamp : "Chalkboard-" + stamp;
            string path = UniquePath(docs, b, "chalkboard");
            var sb = new StringBuilder();
            sb.Append("{\"format\":\"chalkboard-backup\",\"version\":1,\"app\":\"helper-" + HelperVersion + "\",\"created\":\"" + DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture) + "\",\"index\":");
            sb.Append(indexText.Trim());
            sb.Append(",\"boards\":[");
            bool first = true;
            var ids = IndexBoardIds(ix).ToList();
            foreach (var id in ids)
            {
                string jf = BoardFile(id, "json");
                if (!File.Exists(jf)) continue;
                string st = (ReadSecureText(jf) ?? "").Trim();
                if (!st.StartsWith("{")) continue;
                string pf = BoardFile(id, "png");
                string ink = File.Exists(pf) ? Convert.ToBase64String(ReadSecure(pf)) : "";
                if (!first) sb.Append(',');
                first = false;
                sb.Append("{\"id\":\"" + id + "\",\"state\":" + st + ",\"ink\":\"" + ink + "\"}");
            }
            sb.Append(']');
            var imgs = new HashSet<string>();
            foreach (var id in ids)
            {
                string jf = BoardFile(id, "json");
                if (!File.Exists(jf)) continue;
                foreach (Match m in Regex.Matches(ReadSecureText(jf) ?? "", "\"src\"\\s*:\\s*\"([a-f0-9]{16})\"")) imgs.Add(m.Groups[1].Value);
            }
            sb.Append(",\"images\":{");
            first = true;
            foreach (var id in imgs)
            {
                var f = ImageFile(id); if (f == null) continue;
                if (!first) sb.Append(',');
                first = false;
                sb.Append("\"" + id + "\":\"" + Convert.ToBase64String(ReadSecure(f.FullName)) + "\"");
            }
            sb.Append("}}");
            string tmp = path + ".tmp";
            File.WriteAllText(tmp, sb.ToString(), Utf8);
            if (File.Exists(path)) File.Delete(path);
            File.Move(tmp, path);
            if (kind == "auto") Prune(docs, "Chalkboard-auto-*.chalkboard", 4);
            if (kind == "safety") Prune(docs, "Chalkboard-before-restore-*.chalkboard", 3);
            Log("Yedek alındı (" + kind + "): " + Path.GetFileName(path));
            return Path.GetFileName(path);
        }

        static bool AutoBackupOn()
        {
            try { if (File.Exists(ConfigFile)) return Json.Truthy(Json.Get(Json.Parse(File.ReadAllText(ConfigFile, Utf8)), "autoBackup")); } catch { }
            return false;
        }
        static double AutoDays = 7;
        static DateTime NextAutoCheck;
        static void AutoBackup()
        {
            if (!AutoBackupOn() || !File.Exists(IndexFile)) return;
            string docs = GetDocsDir();
            var last = new DirectoryInfo(docs).GetFiles("Chalkboard-auto-*.chalkboard").OrderByDescending(x => x.LastWriteTime).FirstOrDefault();
            if (last != null && (DateTime.Now - last.LastWriteTime).TotalDays < AutoDays) return;
            NewBackup("auto");
        }

        static void OptimizeFolders()
        {
            var files = new DirectoryInfo(BoardsDir).GetFiles("*.json");
            if (files.Length == 0) return;
            var used = new HashSet<string>();
            var all = files.Select(f => f.FullName).ToList();
            if (File.Exists(StateFile)) all.Add(StateFile);
            foreach (var f in all)
            {
                string txt = ""; try { txt = ReadSecureText(f) ?? ""; } catch { }
                foreach (Match m in Regex.Matches(txt, "\"(?:fid|lid)\"\\s*:\\s*\"([a-f0-9]{16})\"")) used.Add(m.Groups[1].Value);
            }
            var list = GetFolders();
            var keep = list.Where(e => used.Contains(e.id)).ToList();
            if (keep.Count != list.Count) { SaveFolders(keep); Log("Kullanılmayan " + (list.Count - keep.Count) + " klasör kaydı temizlendi"); }
        }

        static void OptimizeImages()
        {
            var used = new HashSet<string>();
            foreach (var f in new DirectoryInfo(BoardsDir).GetFiles("*.json"))
            {
                string txt = ""; try { txt = ReadSecureText(f.FullName) ?? ""; } catch { }
                foreach (Match m in Regex.Matches(txt, "\"src\"\\s*:\\s*\"([a-f0-9]{16})\"")) used.Add(m.Groups[1].Value);
            }
            int n = 0;
            foreach (var f in new DirectoryInfo(ImagesDir).GetFiles())
            {
                string id = Path.GetFileNameWithoutExtension(f.Name);
                if (!used.Contains(id) && (DateTime.Now - f.LastWriteTime).TotalDays > 3) { try { f.Delete(); n++; } catch { } }
            }
            if (n > 0) Log("Kullanılmayan " + n + " resim silindi");
        }
        static FileInfo ImageFile(string id)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-f0-9]{16}$")) return null;
            return new DirectoryInfo(ImagesDir).GetFiles(id + ".*").FirstOrDefault(f => IsMatchI(f.Extension, "^\\.(png|jpg)$"));
        }

        // ---------- Masaüstü ve kısayollar ----------
        static string PathId(string p) { return Hex(SHA256.Create().ComputeHash(Utf8.GetBytes(p.ToLowerInvariant())), 8); }
        static List<string> DesktopDirs()
        {
            var t = Env("CHALKBOARD_TEST_DESKTOP");
            if (t != null) return new List<string> { t };
            var d = new List<string>();
            foreach (var k in new[] { Environment.SpecialFolder.Desktop, Environment.SpecialFolder.CommonDesktopDirectory })
            {
                try { var p = Environment.GetFolderPath(k); if (!string.IsNullOrEmpty(p) && Directory.Exists(p) && !d.Contains(p)) d.Add(p); } catch { }
            }
            return d;
        }
        static List<DeskItem> DesktopItems()
        {
            var o = new List<DeskItem>();
            foreach (var dir in DesktopDirs())
            {
                FileSystemInfo[] entries;
                try { entries = new DirectoryInfo(dir).GetFileSystemInfos(); } catch { continue; }
                foreach (var e in entries)
                {
                    if (o.Count >= 400) break;
                    if (((int)e.Attributes & 6) != 0) continue;
                    if (string.Equals(e.Name, "desktop.ini", StringComparison.OrdinalIgnoreCase) || string.Equals(e.Name, "thumbs.db", StringComparison.OrdinalIgnoreCase) || e.Name.StartsWith("~$")) continue;
                    bool isDir = ((int)e.Attributes & 16) != 0;
                    string ext = isDir ? "" : e.Extension.TrimStart('.').ToLowerInvariant();
                    string kind = isDir ? "folder" : ext == "lnk" ? "link" : ext == "url" ? "url" : ext == "exe" ? "app" : "file";
                    string name = (kind == "link" || kind == "url") ? Path.GetFileNameWithoutExtension(e.Name) : e.Name;
                    o.Add(new DeskItem { id = PathId(e.FullName), name = name, kind = kind, ext = ext, m = e.LastWriteTimeUtc.Ticks.ToString(CultureInfo.InvariantCulture), path = e.FullName });
                }
            }
            return o.OrderBy(x => x.kind == "folder" ? 0 : 1).ThenBy(x => x.name, StringComparer.Create(CultureInfo.CurrentCulture, true)).ToList();
        }
        static string DesktopRev(List<DeskItem> items)
        {
            string t = string.Join("|", items.Select(x => x.id + ":" + x.m + ":" + x.name));
            return Hex(SHA256.Create().ComputeHash(Utf8.GetBytes(t)), 8);
        }
        // Yalnız Dosya Gezgini başlatılır; dosyayı Windows'un kendi ilişkilendirmesiyle o açar
        static void OpenWithExplorer(string target)
        {
            if (Env("CHALKBOARD_TEST_NOOPEN") != null) { Log("TEST açılacaktı: " + target); return; }
            var psi = new ProcessStartInfo(Path.Combine(Env("WINDIR") ?? "C:\\Windows", "explorer.exe"), "\"" + target + "\"") { UseShellExecute = false };
            using (Process.Start(psi)) { }
        }
        static Entry FindShortcut(string id)
        {
            if (!Regex.IsMatch(id ?? "", "^[a-f0-9]{16}$")) return null;
            return GetFolders().FirstOrDefault(e => e.id == id && e.kind == "file");
        }
        // Bağlantı: yalnız http/https, kullanıcı adı/şifre içermeyen, boşluksuz mutlak adres
        public static bool TestSafeUrl(string u)
        {
            if (string.IsNullOrEmpty(u) || u.Length > 7000 || !IsMatchI(u, "^https?://[^\\s\"<>`\\\\^{}|]+$")) return false;
            Uri uri;
            if (!Uri.TryCreate(u, UriKind.Absolute, out uri)) return false;
            if (uri.Scheme != "http" && uri.Scheme != "https") return false;
            if (!string.IsNullOrEmpty(uri.UserInfo)) return false;
            return true;
        }

        // ---------- Erişim denetimi ----------
        static string GetPin() { return File.Exists(PinFile) ? File.ReadAllText(PinFile, Utf8).Trim() : ""; }
        // Dönüş: ok | local | pair | deny
        static string TestAccess(string origin, string secSite)
        {
            if (string.IsNullOrEmpty(origin))
            {
                if (!string.IsNullOrEmpty(secSite) && secSite != "none") return "deny";
                return "local";
            }
            if (!IsMatchI(origin, "^https?://([a-z0-9-]+\\.)*localhost(:\\d+)?$")) return "deny";
            string pin = GetPin();
            if (pin.Length == 0)
            {
                File.WriteAllText(PinFile, origin, Utf8);
                Log("Duvar kâğıdıyla eşleşildi: " + origin);
                return "ok";
            }
            return pin == origin ? "ok" : "pair";
        }

        // ---------- Ana döngü ----------
        static byte[] PendingSnapshot; static string PendingExt; static DateTime PendingSince;
        static volatile bool Quit;
        static int Open;
        static readonly object Gate = new object();

        public static int RunServer()
        {
            InitPaths();
            bool created = true;
            Mutex mutex = null;
            try { mutex = new Mutex(true, "Local\\ChalkboardWallpaperHelper", out created); } catch { }
            if (!created) return 0;
            var tb = new byte[32]; Rng.GetBytes(tb); SessionToken = Hex(tb, 32);
            InitEnc();
            InitWinRT();
            if (Env("CHALKBOARD_TEST_AUTO_DAYS") != null) AutoDays = double.Parse(Env("CHALKBOARD_TEST_AUTO_DAYS"), CultureInfo.InvariantCulture);
            NextAutoCheck = DateTime.Now.AddSeconds(Env("CHALKBOARD_TEST_AUTO_FIRST_SEC") != null ? int.Parse(Env("CHALKBOARD_TEST_AUTO_FIRST_SEC"), CultureInfo.InvariantCulture) : 90);

            var listener = new TcpListener(IPAddress.Loopback, Port);
            if (Environment.OSVersion.Platform == PlatformID.Win32NT) listener.ExclusiveAddressUse = true;   // başka bir program aynı portu kapamasın
            try { listener.Start(); } catch (Exception e) { Log("Port " + Port + " açılamadı: " + e.Message); return 1; }
            Log("Başladı (sürüm " + HelperVersion + ", port " + Port + ", kilit ekranı: " + (LockReady ? "True" : "False") + ", dil: " + UiLang + ", şifreleme: " + Enc + ")");
            try { RestoreInterrupted(); } catch (Exception e) { Log("Geri getirme hatası: " + e.Message); }
            try { ProtectExistingFiles(); } catch (Exception e) { Log("Şifreleme hatası: " + e.Message); }
            try { OptimizeFolders(); } catch (Exception e) { Log("Klasör temizliği: " + e.Message); }
            try { OptimizeImages(); } catch (Exception e) { Log("Resim temizliği: " + e.Message); }

            // Zamanlı işler (kilit ekranı resmi, otomatik yedek) ayrı bir iş parçacığında, saniyede 4 kez bakılır
            var timer = new Thread(() =>
            {
                while (!Quit)
                {
                    Thread.Sleep(250);
                    try
                    {
                        lock (Gate)
                        {
                            if (PendingSnapshot != null && (DateTime.Now - PendingSince).TotalMilliseconds > 1500)
                            {
                                var snap = PendingSnapshot; var ext = PendingExt; PendingSnapshot = null;
                                try { SetLockScreenImage(snap, ext); } catch (Exception e) { Log("Kilit ekranı ayarlanamadı: " + Inner(e).Message); }
                            }
                            if (DateTime.Now >= NextAutoCheck)
                            {
                                NextAutoCheck = Env("CHALKBOARD_TEST_AUTO_FIRST_SEC") != null ? DateTime.Now.AddSeconds(2) : DateTime.Now.AddMinutes(15);
                                try { AutoBackup(); } catch (Exception e) { Log("Otomatik yedek alınamadı: " + e.Message); }
                            }
                        }
                    }
                    catch (Exception e) { Log("Zamanlayıcı hatası: " + e.Message); }
                }
            }) { IsBackground = true, Name = "timer" };
            timer.Start();

            // Her bağlantı ayrı iş parçacığında okunur: tarayıcının boşta açık tuttuğu bağlantılar diğer
            // istekleri bekletemez. İstekler yine de sırayla işlenir (Gate), dosyalar aynı anda yazılmaz.
            while (!Quit)
            {
                TcpClient client;
                try { client = listener.AcceptTcpClient(); }
                catch (Exception e) { if (Quit) break; Log("Bağlantı hatası: " + e.Message); Thread.Sleep(200); continue; }
                if (Interlocked.Increment(ref Open) > 64) { Interlocked.Decrement(ref Open); try { client.Close(); } catch { } continue; }   // aşırı bağlantıya sınır
                new Thread(() =>
                {
                    try { HandleClient(client); }
                    catch (Exception e) { Log("İstek hatası: " + e.Message); }
                    finally { try { client.Close(); } catch { } Interlocked.Decrement(ref Open); }
                    if (Quit) { try { listener.Stop(); } catch { } }
                }) { IsBackground = true }.Start();
            }
            try { listener.Stop(); } catch { }
            Log("Kapatıldı");
            GC.KeepAlive(mutex);
            return 0;
        }

        static Exception Inner(Exception e) { while (e is TargetInvocationException && e.InnerException != null) e = e.InnerException; if (e is AggregateException && e.InnerException != null) return Inner(e.InnerException); return e; }
    }
}
