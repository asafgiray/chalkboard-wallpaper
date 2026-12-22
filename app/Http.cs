// HTTP isteklerini karşılayan bölüm (protokol 4.1 ile birebir aynı: eski duvar kâğıtları da bağlanır)
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;

namespace Chalkboard
{
    static partial class Helper
    {
        static readonly Dictionary<int, string> StatusText = new Dictionary<int, string> {
            { 200, "OK" }, { 204, "No Content" }, { 400, "Bad Request" }, { 401, "Unauthorized" }, { 403, "Forbidden" }, { 404, "Not Found" }, { 413, "Too Large" } };
        const string JsonType = "application/json; charset=utf-8";

        class Ctx
        {
            public NetworkStream S; public string Cors = ""; public string Picked;   // seçme penceresinde seçilen yol
            public void Send(int code, byte[] body, string type = JsonType)
            {
                if (body == null) body = new byte[0];
                string head = "HTTP/1.1 " + code + " " + StatusText[code] + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.Length + "\r\n" +
                              Cors + "Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n";
                var hb = Encoding.ASCII.GetBytes(head);
                S.Write(hb, 0, hb.Length);
                if (body.Length > 0) S.Write(body, 0, body.Length);
                S.Flush();
            }
            public void J(int code, string json) { Send(code, Utf8.GetBytes(json)); }
        }

        static int BodyLimit(string route)
        {
            const int MB = 1024 * 1024;
            switch (route)
            {
                case "POST /ink": return 120 * MB;
                case "POST /snapshot": return 40 * MB;
                case "POST /state": return 8 * MB;
                case "POST /board/*/ink": return 120 * MB;
                case "POST /board/*": return 8 * MB;
                case "POST /index": return 1 * MB;
                case "POST /export/png": return 80 * MB;
                case "POST /image/*": return 12 * MB;
                default: return 8 * 1024;
            }
        }

        static string BodyId(byte[] body)
        {
            try { var v = Json.Get(Json.Parse(Utf8.GetString(body)), "id"); return v as string; } catch { return null; }
        }

        static int IndexOfCrlf2(byte[] buf, int len)
        {
            for (int i = 0; i + 3 < len; i++) if (buf[i] == 13 && buf[i + 1] == 10 && buf[i + 2] == 13 && buf[i + 3] == 10) return i;
            return -1;
        }

        static void HandleClient(TcpClient client)
        {
            // Başlıklar en geç 1,5 sn içinde tamamlanmalı: yarım bırakılan bağlantılar (slowloris) yardımcıyı kilitleyemez
            client.ReceiveTimeout = 1500; client.SendTimeout = 15000;
            var stream = client.GetStream();
            var c = new Ctx { S = stream };
            var buf = new byte[65536];
            var ms = new MemoryStream();
            int headerEnd = -1;
            var deadline = DateTime.UtcNow.AddMilliseconds(1500);
            while (headerEnd < 0)
            {
                if (DateTime.UtcNow > deadline) return;
                int n;
                try { n = stream.Read(buf, 0, buf.Length); } catch (IOException) { return; }
                if (n <= 0) return;
                ms.Write(buf, 0, n);
                headerEnd = IndexOfCrlf2(ms.GetBuffer(), Math.Min((int)ms.Length, 32768));
                if (headerEnd < 0 && ms.Length > 32768) return;
            }
            client.ReceiveTimeout = 10000;
            var lines = Encoding.ASCII.GetString(ms.GetBuffer(), 0, headerEnd).Split(new[] { "\r\n" }, StringSplitOptions.None);
            var parts = lines[0].Split(' ');
            if (parts.Length < 2) return;
            string method = parts[0];
            var pq = parts[1].Split(new[] { '?' }, 2);
            string path = pq[0], query = pq.Length > 1 ? pq[1] : "";
            var hdr = new Dictionary<string, string>();
            for (int k = 1; k < lines.Length; k++)
            {
                int i = lines[k].IndexOf(':');
                if (i > 0) hdr[lines[k].Substring(0, i).Trim().ToLowerInvariant()] = lines[k].Substring(i + 1).Trim();
            }
            Func<string, string> H = name => { string v; return hdr.TryGetValue(name, out v) ? v : ""; };

            // 1) Host: yalnız bu bilgisayarın adresi (DNS rebinding'e karşı)
            string hostHdr = H("host");
            if (hostHdr != "127.0.0.1:" + Port && hostHdr != "localhost:" + Port) { c.J(403, "{\"error\":\"host\"}"); return; }
            // 2) Kaynak (Origin) ve eşleşme
            string origin = H("origin");
            string access;
            lock (Gate) access = TestAccess(origin, H("sec-fetch-site"));
            if (access == "deny") { DenyLog(origin + " " + method + " " + path); c.J(403, "{\"error\":\"origin\"}"); return; }
            if (origin.Length > 0)
                c.Cors = "Access-Control-Allow-Origin: " + origin + "\r\nVary: Origin\r\nAccess-Control-Allow-Methods: GET, POST\r\n" +
                         "Access-Control-Allow-Headers: Content-Type, X-Chalkboard-Token\r\nAccess-Control-Allow-Private-Network: true\r\n";
            if (access == "pair") { c.J(403, "{\"error\":\"pair\"}"); return; }
            if (method == "OPTIONS") { c.Send(204, null); return; }

            // 3) Gövde (yola göre sınır)
            string route = method + " " + path;
            if (method == "GET" && path.StartsWith("/media/", StringComparison.OrdinalIgnoreCase)) route = "GET /media/*";
            string boardId = null, itemId = null;
            var icm = Regex.Match(path, "^/(desktop|shortcut)/icon/([a-f0-9]{16})$");
            if (icm.Success) { route = method + " /" + icm.Groups[1].Value + "/icon/*"; itemId = icm.Groups[2].Value; }
            var imm = Regex.Match(path, "^/image/([a-f0-9]{16})$");
            if (imm.Success) { route = method + " /image/*"; itemId = imm.Groups[1].Value; }
            var bm = Regex.Match(path, "^/board/([a-z0-9]{8,32})(/ink|/delete)?$");
            if (bm.Success) { boardId = bm.Groups[1].Value; route = method + " /board/*" + bm.Groups[2].Value; }
            else if (path.StartsWith("/board/", StringComparison.OrdinalIgnoreCase)) { c.J(400, "{\"error\":\"id\"}"); return; }
            // 3b) Oturum anahtarı: /ping, /pair ve /quit dışında zorunlu (gövde okunmadan önce)
            if (route != "GET /ping" && route != "POST /pair" && route != "POST /quit")
            {
                if (!TestToken(H("x-chalkboard-token"))) { c.J(401, "{\"error\":\"token\"}"); return; }
            }
            long contentLength = 0;
            if (H("content-length").Length > 0) contentLength = long.Parse(H("content-length"), NumberStyles.Integer, CultureInfo.InvariantCulture);
            if (contentLength < 0 || contentLength > BodyLimit(route)) { c.J(413, "{\"error\":\"size\"}"); return; }
            var body = new byte[contentLength];
            if (contentLength > 0)
            {
                int bodyStart = headerEnd + 4;
                int copy = (int)Math.Min(ms.Length - bodyStart, contentLength);
                if (copy > 0) Buffer.BlockCopy(ms.GetBuffer(), bodyStart, body, 0, copy);
                int got = Math.Max(0, copy);
                while (got < contentLength)
                {
                    int n = stream.Read(body, got, (int)contentLength - got);
                    if (n <= 0) return;
                    got += n;
                }
            }
            // Seçme penceresi (klasör, dosya, resim, yedek) kilidin DIŞINDA açılır: kullanıcı seçim yaparken
            // kayıt, yoklama ve kilit ekranı durmaz. Aynı anda tek pencere.
            string pick = PickKind(route);
            if (pick != null)
            {
                if (System.Threading.Interlocked.CompareExchange(ref Picking, 1, 0) != 0) { c.J(200, "{\"error\":\"busy\"}"); return; }
                try { c.Picked = ShowPicker(pick); } finally { Picking = 0; }
            }
            lock (Gate) Route(c, route, method, path, query, access, boardId, itemId, body);
        }

        static int Picking;
        static string PickKind(string route)
        {
            switch (route)
            {
                case "POST /folders/pick": return "folder";
                case "POST /shortcut/pick": return "file";
                case "POST /image/pick": return "image";
                case "POST /media/pick": return "media";
                case "POST /backup/pick": return "backup";
                default: return null;
            }
        }

        static void Route(Ctx c, string route, string method, string path, string query, string access, string boardId, string itemId, byte[] body)
        {
            switch (route)
            {
                case "GET /ping":
                    {
                        string icons = ThumbReady ? "winrt" : DrawingReady ? "drawing" : "none";
                        c.J(200, "{\"ok\":true,\"version\":" + HelperVersion + ",\"lockscreen\":" + Json.B(LockReady) + ",\"lang\":\"" + UiLang + "\",\"enc\":\"" + Enc + "\",\"icons\":\"" + icons + "\",\"impl\":\"exe\"}");
                        return;
                    }
                case "POST /pair":
                    if (access != "ok") { c.J(403, "{\"error\":\"origin\"}"); return; }
                    c.J(200, "{\"token\":\"" + SessionToken + "\"}"); return;
                case "GET /state":
                    if (File.Exists(StateFile)) c.Send(200, ReadSecure(StateFile)); else c.J(404, "{}"); return;
                case "POST /state":
                    if (body.Length < 2 || body[0] != 0x7B) { c.J(400, "{\"ok\":false}"); return; }
                    WriteSecure(StateFile, body); c.J(200, "{\"ok\":true}"); return;
                case "GET /ink":
                    if (File.Exists(InkFile)) c.Send(200, ReadSecure(InkFile), "image/png"); else c.J(404, "{}"); return;
                case "POST /ink":
                    if (GetImageType(body) != "png") { c.J(400, "{\"ok\":false}"); return; }
                    WriteSecure(InkFile, body); c.J(200, "{\"ok\":true}"); return;
                case "POST /snapshot":
                    {
                        string ext = GetImageType(body);
                        if (ext == "jpg" || ext == "png") { PendingSnapshot = body; PendingExt = ext; PendingSince = DateTime.Now; c.J(200, "{\"ok\":true}"); }
                        else c.J(400, "{\"ok\":false}");
                        return;
                    }
                case "GET /index":
                    if (File.Exists(IndexFile)) c.Send(200, ReadSecure(IndexFile)); else c.J(404, "{}"); return;
                case "POST /index":
                    if (body.Length < 2 || body[0] != 0x7B) { c.J(400, "{\"ok\":false}"); return; }
                    WriteSecure(IndexFile, body); c.J(200, "{\"ok\":true}"); return;
                case "GET /board/*":
                    {
                        var f = BoardFile(boardId, "json");
                        if (File.Exists(f)) c.Send(200, ReadSecure(f)); else c.J(404, "{}"); return;
                    }
                case "POST /board/*":
                    if (body.Length < 2 || body[0] != 0x7B) { c.J(400, "{\"ok\":false}"); return; }
                    WriteSecure(BoardFile(boardId, "json"), body); c.J(200, "{\"ok\":true}"); return;
                case "GET /board/*/ink":
                    {
                        var f = BoardFile(boardId, "png");
                        if (File.Exists(f)) c.Send(200, ReadSecure(f), "image/png"); else c.J(404, "{}"); return;
                    }
                case "POST /board/*/ink":
                    if (GetImageType(body) != "png") { c.J(400, "{\"ok\":false}"); return; }
                    WriteSecure(BoardFile(boardId, "png"), body); c.J(200, "{\"ok\":true}"); return;
                case "POST /board/*/delete":
                    foreach (var ext in new[] { "json", "png", "json.bak", "png.bak" }) { try { File.Delete(BoardFile(boardId, ext)); } catch { } }
                    c.J(200, "{\"ok\":true}"); return;
                case "POST /backup/create":
                    {
                        string kind = "manual";
                        try { if (Json.GetStr(Json.Parse(Utf8.GetString(body)), "tag") == "before-restore") kind = "safety"; } catch { }
                        string name = NewBackup(kind);
                        c.J(200, name != null ? "{\"name\":" + Json.Q(name) + "}" : "{\"error\":\"empty\"}");
                        return;
                    }
                case "GET /backup/list":
                    {
                        var all = new DirectoryInfo(GetDocsDir()).GetFiles("Chalkboard-*.chalkboard");
                        var man = all.Where(f => !f.Name.StartsWith("Chalkboard-auto-", StringComparison.OrdinalIgnoreCase) && !f.Name.StartsWith("Chalkboard-before-restore-", StringComparison.OrdinalIgnoreCase))
                                     .OrderByDescending(f => f.LastWriteTime).FirstOrDefault();
                        var aut = all.Where(f => f.Name.StartsWith("Chalkboard-auto-", StringComparison.OrdinalIgnoreCase)).OrderByDescending(f => f.LastWriteTime).FirstOrDefault();
                        Func<FileInfo, string> T = f => f == null ? "null" : Json.Q(f.LastWriteTime.ToUniversalTime().ToString("o", CultureInfo.InvariantCulture));
                        c.J(200, "{\"count\":" + all.Length + ",\"last\":" + T(man) + ",\"lastAuto\":" + T(aut) + ",\"auto\":" + Json.B(AutoBackupOn()) + "}");
                        return;
                    }
                case "POST /backup/config":
                    {
                        bool auto = false;
                        try { auto = Json.Truthy(Json.Get(Json.Parse(Utf8.GetString(body)), "auto")); } catch { }
                        WriteAtomic(ConfigFile, Utf8.GetBytes("{\"autoBackup\":" + Json.B(auto) + "}"));
                        c.J(200, "{\"ok\":true}"); return;
                    }
                case "POST /backup/pick":
                    {
                        string p = c.Picked;
                        if (p == null) { c.J(200, "{\"cancel\":true}"); return; }
                        var fi = new FileInfo(p);
                        if (!fi.Exists) { c.J(200, "{\"error\":\"missing\"}"); return; }
                        if (fi.Length > 300L * 1024 * 1024) { c.J(200, "{\"error\":\"size\"}"); return; }
                        if (!IsMatchI(fi.Extension, "^\\.(chalkboard|json)$")) { c.J(200, "{\"error\":\"type\"}"); return; }
                        var bytes = File.ReadAllBytes(p);
                        string head = Utf8.GetString(bytes, 0, Math.Min(400, bytes.Length));
                        if (!IsMatchI(head, "^\\s*\\{\\s*\"format\"\\s*:\\s*\"chalkboard-backup\"")) { c.J(200, "{\"error\":\"type\"}"); return; }
                        Log("Yedek dosyası okundu: " + fi.Name);
                        c.Send(200, bytes); return;
                    }
                case "POST /export/png":
                    {
                        if (GetImageType(body) != "png") { c.J(400, "{\"ok\":false}"); return; }
                        string nm = "Chalkboard";
                        var qm = Regex.Match(query, "(^|&)name=([^&]*)");
                        if (qm.Success) { try { nm = Uri.UnescapeDataString(qm.Groups[2].Value.Replace('+', ' ')); } catch { } }
                        string o = UniquePath(GetDocsDir(), SafeName(nm) + "-" + Stamp(), "png");
                        File.WriteAllBytes(o, body);
                        Log("PNG kaydedildi: " + Path.GetFileName(o));
                        c.J(200, "{\"name\":" + Json.Q(Path.GetFileName(o)) + "}"); return;
                    }
                case "POST /docs/open":
                    OpenWithExplorer(GetDocsDir()); c.J(200, "{\"ok\":true}"); return;
                case "GET /folders":
                    c.J(200, "[" + string.Join(",", GetFolders().Select(e => "{\"id\":" + Json.Q(e.id) + ",\"name\":" + Json.Q(e.name) + ",\"exists\":" + Json.B(Directory.Exists(e.path)) + "}")) + "]");
                    return;
                case "POST /folders/pick":
                    {
                        string p = c.Picked;
                        if (p == null) { c.J(200, "{\"cancel\":true}"); return; }
                        if (!Directory.Exists(p)) { c.J(200, "{\"error\":\"missing\"}"); return; }
                        var list = GetFolders();
                        var hit = list.FirstOrDefault(e => string.Equals(e.path, p, StringComparison.OrdinalIgnoreCase));
                        if (hit == null)
                        {
                            string name = Path.GetFileName(p.TrimEnd('\\', '/')); if (string.IsNullOrEmpty(name)) name = p;
                            hit = new Entry { id = NewId(), name = name, path = p, kind = "dir" };
                            list.Add(hit);
                            if (list.Count > 200) list = list.Skip(list.Count - 200).ToList();
                            SaveFolders(list);
                            Log("Klasör eklendi: " + p);
                        }
                        c.J(200, "{\"id\":" + Json.Q(hit.id) + ",\"name\":" + Json.Q(hit.name) + "}"); return;
                    }
                case "POST /folders/open":
                    {
                        string id = BodyId(body);
                        if (!Regex.IsMatch(id ?? "", "^[a-f0-9]{16}$")) { c.J(400, "{\"ok\":false}"); return; }
                        var f = GetFolders().FirstOrDefault(e => e.id == id);
                        if (f == null || !Directory.Exists(f.path)) { c.J(404, "{\"ok\":false}"); return; }
                        OpenWithExplorer(f.path);
                        c.J(200, "{\"ok\":true}"); return;
                    }
                case "POST /folders/remove":
                    {
                        string id = BodyId(body);
                        if (!Regex.IsMatch(id ?? "", "^[a-f0-9]{16}$")) { c.J(400, "{\"ok\":false}"); return; }
                        SaveFolders(GetFolders().Where(e => e.id != id).ToList());
                        c.J(200, "{\"ok\":true}"); return;
                    }
                case "POST /media/pick":
                    {
                        string p = c.Picked;
                        if (p == null) { c.J(200, "{\"cancel\":true}"); return; }
                        var fi = new FileInfo(p);
                        if (!fi.Exists) { c.J(200, "{\"error\":\"missing\"}"); return; }
                        if (fi.Length > 15L * 1024 * 1024) { c.J(200, "{\"error\":\"size\"}"); return; }
                        var bytes = File.ReadAllBytes(p);
                        string ext = GetImageType(bytes);
                        if (ext != "gif" && ext != "png" && ext != "webp") { c.J(200, "{\"error\":\"type\"}"); return; }
                        string id = NewId();
                        File.WriteAllBytes(Path.Combine(MediaDir, id + "." + ext), bytes);
                        Prune(MediaDir, "*", 10);
                        c.J(200, "{\"id\":\"" + id + "\"}"); return;
                    }
                case "GET /media/*":
                    {
                        string id = path.Substring(7);
                        if (!Regex.IsMatch(id, "^[a-f0-9]{16}$")) { c.J(400, "{}"); return; }
                        var file = new DirectoryInfo(MediaDir).GetFiles(id + ".*").FirstOrDefault();
                        if (file == null) { c.J(404, "{}"); return; }
                        string ext = file.Extension.ToLowerInvariant();
                        string mime = ext == ".gif" ? "image/gif" : ext == ".png" ? "image/png" : ext == ".webp" ? "image/webp" : null;
                        if (mime == null) { c.J(404, "{}"); return; }
                        c.Send(200, File.ReadAllBytes(file.FullName), mime); return;
                    }
                case "GET /desktop":
                    {
                        var items = DesktopItems();
                        string rev = DesktopRev(items);
                        var qr = Regex.Match(query, "(^|&)rev=([a-f0-9]{16})");
                        if (qr.Success && qr.Groups[2].Value == rev) { c.J(200, "{\"rev\":\"" + rev + "\",\"same\":true}"); return; }
                        c.J(200, "{\"rev\":\"" + rev + "\",\"items\":[" + string.Join(",", items.Select(x =>
                            "{\"id\":" + Json.Q(x.id) + ",\"name\":" + Json.Q(x.name) + ",\"kind\":" + Json.Q(x.kind) + ",\"ext\":" + Json.Q(x.ext) + ",\"m\":" + Json.Q(x.m) + "}")) + "]}");
                        return;
                    }
                case "POST /desktop/open":
                    {
                        string id = BodyId(body);
                        if (!Regex.IsMatch(id ?? "", "^[a-f0-9]{16}$")) { c.J(400, "{\"ok\":false}"); return; }
                        var hit = DesktopItems().FirstOrDefault(x => x.id == id);
                        if (hit == null) { c.J(404, "{\"ok\":false}"); return; }
                        OpenWithExplorer(hit.path);
                        Log("Masaüstünden açıldı: " + hit.name);
                        c.J(200, "{\"ok\":true}"); return;
                    }
                case "GET /desktop/icon/*":
                    {
                        var hit = DesktopItems().FirstOrDefault(x => x.id == itemId);
                        var png = hit != null ? IconPng(hit.path) : null;
                        if (png != null && GetImageType(png) == "png") c.Send(200, png, "image/png"); else c.J(404, "{}");
                        return;
                    }
                case "POST /shortcut/pick":
                    {
                        string p = c.Picked;
                        if (p == null) { c.J(200, "{\"cancel\":true}"); return; }
                        if (!File.Exists(p)) { c.J(200, "{\"error\":\"missing\"}"); return; }
                        var list = GetFolders();
                        var hit = list.FirstOrDefault(e => string.Equals(e.path, p, StringComparison.OrdinalIgnoreCase) && e.kind == "file");
                        if (hit == null)
                        {
                            hit = new Entry { id = NewId(), name = Path.GetFileName(p), path = p, kind = "file" };
                            list.Add(hit);
                            if (list.Count > 300) list = list.Skip(list.Count - 300).ToList();
                            SaveFolders(list);
                            Log("Kısayol eklendi: " + p);
                        }
                        string ext = Path.GetExtension(p).TrimStart('.').ToLowerInvariant();
                        string kind = ext == "lnk" ? "link" : ext == "url" ? "url" : ext == "exe" ? "app" : "file";
                        string nm = kind == "file" ? Path.GetFileName(p) : Path.GetFileNameWithoutExtension(p);
                        c.J(200, "{\"id\":" + Json.Q(hit.id) + ",\"name\":" + Json.Q(nm) + ",\"kind\":" + Json.Q(kind) + ",\"ext\":" + Json.Q(ext) + "}"); return;
                    }
                case "POST /shortcut/open":
                    {
                        var f = FindShortcut(BodyId(body));
                        if (f == null || !File.Exists(f.path)) { c.J(404, "{\"ok\":false}"); return; }
                        OpenWithExplorer(f.path);
                        c.J(200, "{\"ok\":true}"); return;
                    }
                case "GET /shortcut/icon/*":
                    {
                        var f = FindShortcut(itemId);
                        var png = f != null ? IconPng(f.path) : null;
                        if (png != null && GetImageType(png) == "png") c.Send(200, png, "image/png"); else c.J(404, "{}");
                        return;
                    }
                case "POST /link/open":
                    {
                        string u = null;
                        try { u = Json.Get(Json.Parse(Utf8.GetString(body)), "url") as string; } catch { }
                        if (!TestSafeUrl(u)) { c.J(400, "{\"ok\":false}"); return; }
                        OpenWithExplorer(u);
                        c.J(200, "{\"ok\":true}"); return;
                    }
                case "POST /image/pick":
                    {
                        string p = c.Picked;
                        if (p == null) { c.J(200, "{\"cancel\":true}"); return; }
                        var fi = new FileInfo(p);
                        if (!fi.Exists) { c.J(200, "{\"error\":\"missing\"}"); return; }
                        if (fi.Length > 25L * 1024 * 1024) { c.J(200, "{\"error\":\"size\"}"); return; }
                        var bytes = File.ReadAllBytes(p);
                        string t = GetImageType(bytes);
                        if (t == null) { c.J(200, "{\"error\":\"type\"}"); return; }
                        c.Send(200, bytes, "image/" + (t == "jpg" ? "jpeg" : t)); return;
                    }
                case "POST /image/*":
                    {
                        string t = GetImageType(body);
                        if (t != "png" && t != "jpg") { c.J(400, "{\"ok\":false}"); return; }
                        foreach (var f in new DirectoryInfo(ImagesDir).GetFiles(itemId + ".*")) { try { f.Delete(); } catch { } }
                        WriteSecure(Path.Combine(ImagesDir, itemId + "." + t), body);
                        c.J(200, "{\"ok\":true}"); return;
                    }
                case "GET /image/*":
                    {
                        var f = ImageFile(itemId);
                        if (f == null) { c.J(404, "{}"); return; }
                        c.Send(200, ReadSecure(f.FullName), f.Extension.ToLowerInvariant() == ".png" ? "image/png" : "image/jpeg"); return;
                    }
                case "POST /quit":
                    // Yalnız yerel araçlar (kurulum/kaldırma) kapatabilir
                    if (access != "local") { c.J(403, "{\"error\":\"origin\"}"); return; }
                    c.J(200, "{\"ok\":true}");
                    Quit = true; return;
                default:
                    c.J(404, "{\"ok\":false}"); return;
            }
        }
    }
}
