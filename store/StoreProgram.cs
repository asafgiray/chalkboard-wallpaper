// Microsoft Store sürümünün giriş noktası. Yardımcının kendisi app/ klasöründeki kodla aynıdır; burada yalnız
// Store paketine özgü üç şey vardır:
//   1) Tahtalar paketin kendi veri klasöründe durur (paketli programın AppData'ya yazdığını Windows zaten oraya
//      yönlendirir; kilit ekranı gibi Windows parçaları gerçek yolu ister).
//   2) GitHub sürümünden geçenlerin tahtaları ilk açılışta bir kez kopyalanır (eski klasöre dokunulmaz).
//   3) Başlat menüsünden açılınca küçük bir rehber penceresi çıkar. Windows açılırken pencere çıkmaz.
// Paket başka programın dosyasına yazmaz; duvar kâğıdını Lively'ye kullanıcı kendisi sürükler.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;

namespace Chalkboard
{
    static partial class Helper
    {
        // Paketin gerçek veri klasörü (…\Packages\<paket>\LocalState); paket dışında çalışıyorsa null
        static string PackageData()
        {
            try
            {
                var t = WT("Windows.Storage.ApplicationData", "Windows.Storage", "Windows.Foundation", "Windows");
                var cur = t.GetProperty("Current").GetValue(null, null);
                return (string)P(P(cur, "LocalFolder"), "Path");
            }
            catch { return null; }
        }

        // Windows oturum açılışında mı başlatıldı? (ActivationKind.StartupTask = 1020)
        static bool StartedByWindows()
        {
            try
            {
                var t = WT("Windows.ApplicationModel.AppInstance", "Windows.ApplicationModel", "Windows.Foundation", "Windows");
                var args = S(t, "GetActivatedEventArgs");
                return args != null && Convert.ToInt32(P(args, "Kind")) == 1020;
            }
            catch { return false; }
        }

        internal static volatile string StoreState = "starting";      // starting | old | running | failed
        internal static bool Paired { get { try { return PinFile != null && GetPin().Length > 0; } catch { return false; } } }
        internal static string DocsDir() { return GetDocsDir(); }

        // ---- Tahtayı Lively'ye yeniden ekleme ----
        // Lively sayfa adresini duvar kâğıdının klasöründen üretir: yeniden eklenen kopya başka bir adresle gelir ve
        // yardımcı onu reddeder. Kullanıcı pencereden dosyayı istediğinde eski eşleşme 15 dakika boyunca bırakılır;
        // eski kopya hâlâ açıksa kendini yeniden yazar, kapanınca ilk bağlanan yeni kopya eşleşir.
        static volatile string releasing; static DateTime releaseUntil; static Thread releaser;
        internal static void ReleasePairing()
        {
            lock (Gate) { releasing = PinFile == null ? "" : GetPin(); releaseUntil = DateTime.UtcNow.AddMinutes(15); }
            if (string.IsNullOrEmpty(releasing) || releaser != null && releaser.IsAlive) return;
            // Pencere hemen kapatılsa da sürsün diye ayrı iş parçacığı (pencere, yardımcıdan ayrı bir süreçte olabilir)
            releaser = new Thread(() => { while (!Quit && releasing != null) { ReleaseTick(); Thread.Sleep(500); } }) { IsBackground = false };
            releaser.Start();
        }
        static void ReleaseTick()
        {
            try
            {
                lock (Gate)
                {
                    string pin = GetPin();
                    if (DateTime.UtcNow > releaseUntil || (pin.Length > 0 && pin != releasing)) { releasing = null; return; }
                    if (pin.Length > 0) File.Delete(PinFile);
                }
            }
            catch (IOException) { }                                   // o anda okunuyor: biraz sonra yine denenir
        }

        // Kullanıcıya en son verilen duvar kâğıdı paketteki ile aynı mı? (Store güncellemesi Lively'deki kopyayı değiştirmez)
        internal static string PackagedZip { get { return Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "ChalkboardWallpaper.zip"); } }
        static string GivenFile { get { return Path.Combine(Root, "wallpaper-given.txt"); } }
        static string ZipHash() { using (var h = System.Security.Cryptography.SHA256.Create()) return Hex(h.ComputeHash(File.ReadAllBytes(PackagedZip)), 32); }
        internal static void RememberGiven() { try { if (Root != null) File.WriteAllText(GivenFile, ZipHash()); } catch { } }
        internal static bool WallpaperOutdated()
        {
            try { return Root != null && File.Exists(GivenFile) && File.ReadAllText(GivenFile).Trim() != ZipHash(); } catch { return false; }
        }

        static bool PortBusy()
        {
            try { using (var c = new TcpClient()) { var r = c.BeginConnect("127.0.0.1", Port, null, null); return r.AsyncWaitHandle.WaitOne(500) && c.Connected; } }
            catch { return false; }
        }
        static bool HelperRunning()
        {
            Mutex m;
            if (!Mutex.TryOpenExisting("Local\\ChalkboardWallpaperHelper", out m)) return false;
            m.Dispose(); return true;
        }
        static bool OldVersionInstalled()
        {
            try
            {
                using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\ChalkboardWallpaper")) return k != null;
            }
            catch { return false; }
        }

        // GitHub sürümünün tahtalarını bir kez kopyalar. Yarıda kalırsa bir sonraki açılışta baştan yapılır.
        static void MigrateOnce(string oldRoot, string newRoot)
        {
            string from = Path.Combine(oldRoot, "data"), to = Path.Combine(newRoot, "data"), tmp = Path.Combine(newRoot, "data.new");
            if (Directory.Exists(to) || !Directory.Exists(from)) return;
            if (Directory.Exists(tmp)) Directory.Delete(tmp, true);
            CopyTree(from, tmp);
            string pin = Path.Combine(tmp, "origin.txt");              // Lively'ye yeniden eklenen tahta yeniden eşleşir
            if (File.Exists(pin)) File.Delete(pin);
            Directory.Move(tmp, to);
        }
        static void CopyTree(string from, string to)
        {
            Directory.CreateDirectory(to);
            foreach (var f in Directory.GetFiles(from)) File.Copy(f, Path.Combine(to, Path.GetFileName(f)), true);
            foreach (var d in Directory.GetDirectories(from)) CopyTree(d, Path.Combine(to, Path.GetFileName(d)));
        }

        internal static int StoreMain()
        {
            string oldRoot = Path.Combine(LocalAppData(), "ChalkboardWallpaper");
            string pkg = PackageData();
            if (pkg != null) Environment.SetEnvironmentVariable("LOCALAPPDATA", pkg);      // yalnız bu süreç: InitPaths buradan okur
            string newRoot = Path.Combine(LocalAppData(), "ChalkboardWallpaper");

            Thread ui = null;
            if (!StartedByWindows())
            {
                ui = new Thread(() => { Application.EnableVisualStyles(); Application.Run(new GuideWindow()); });
                ui.SetApartmentState(ApartmentState.STA); ui.IsBackground = false;
                ui.Start();
            }

            // GitHub sürümü çalışırken ikisi aynı anda açılamaz: kaldırılması beklenir (pencere bunu söyler)
            while (OldVersionInstalled() && PortBusy())
            {
                StoreState = "old";
                if (ui == null || !ui.IsAlive) return 0;
                Thread.Sleep(1000);
            }
            StoreState = "starting";
            if (!string.Equals(oldRoot, newRoot, StringComparison.OrdinalIgnoreCase)) MigrateOnce(oldRoot, newRoot);

            // Yardımcı zaten arka planda çalışıyorsa bu açılış yalnız pencere içindir (RunServer hemen döner)
            InitPaths();
            StoreState = "running";
            int code = RunServer();
            StoreState = HelperRunning() ? "running" : "failed";
            return code;
        }
    }

    static class StoreProgram
    {
        static int Main(string[] args)
        {
            AppDomain.CurrentDomain.UnhandledException += (s, e) => Crash(e.ExceptionObject as Exception);
            try { Helper.InitLang(); return Helper.StoreMain(); }
            catch (Exception e) { Crash(e); Helper.StoreState = "failed"; return 1; }
        }
        static void Crash(Exception e)
        {
            try
            {
                string dir = Path.Combine(Helper.LocalAppData(), "ChalkboardWallpaper");
                Directory.CreateDirectory(dir);
                File.AppendAllText(Path.Combine(dir, "helper-crash.log"), DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "\r\n" + e + "\r\n\r\n");
            }
            catch { }
        }
    }

    class GuideWindow : Form
    {
        readonly Label status = new Label();
        readonly FlowLayoutPanel body = new FlowLayoutPanel();
        readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
        readonly List<Control> steps = new List<Control>();
        readonly List<Control> oldNote = new List<Control>();
        const int W = 500;

        static string L(string tr, string en) { return Helper.L(tr, en); }

        public GuideWindow()
        {
            SuspendLayout();
            AutoScaleDimensions = new SizeF(96, 96);
            AutoScaleMode = AutoScaleMode.Dpi;
            Font = new Font("Segoe UI", 9.75f);
            Text = "Chalkboard Wallpaper";
            BackColor = Color.White;
            FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoSize = true; AutoSizeMode = AutoSizeMode.GrowAndShrink;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            body.FlowDirection = FlowDirection.TopDown; body.WrapContents = false;
            body.AutoSize = true; body.AutoSizeMode = AutoSizeMode.GrowAndShrink;
            body.Padding = new Padding(20, 16, 20, 16);
            Controls.Add(body);

            status.Font = new Font("Segoe UI Semibold", 12f); status.AutoSize = true; status.MaximumSize = new Size(W, 0);
            status.Margin = new Padding(0, 0, 0, 12);
            body.Controls.Add(status);

            oldNote.Add(Para(L("Bilgisayarda GitHub'dan kurulan sürüm var. İkisi birlikte çalışamaz: önce onu kaldırın. Tahtalarınız silinmez, buraya kendiliğinden taşınır.",
                               "The version installed from GitHub is still here. They cannot run together, so remove that one first. Your boards are kept and copied here automatically.")));
            oldNote.Add(Btn(L("Uygulamalar listesini aç", "Open the apps list"), () => Open("ms-settings:appsfeatures")));

            steps.Add(Head(L("1. Lively Wallpaper", "1. Lively Wallpaper")));
            steps.Add(Para(L("Tahta, ücretsiz Lively Wallpaper programının içinde çalışır. Kurulu değilse Store'dan kurun ve bir kez açın.",
                             "The board runs inside the free Lively Wallpaper app. If you don't have it, install it from the Store and open it once.")));
            steps.Add(Btn(L("Lively'yi Store'da göster", "Show Lively in the Store"), () => Open("ms-windows-store://pdp/?productid=9NTM2QC6QWS7")));
            steps.Add(Head(L("2. Tahtayı Lively'ye ekleyin", "2. Add the board to Lively")));
            steps.Add(Para(L("Aşağıdaki düğme dosyayı gösterir. Dosyayı açık olan Lively penceresine sürükleyip bırakın, sonra Kütüphane'de Chalkboard'a tıklayın.",
                             "The button below shows the file. Drag it onto the open Lively window, then click Chalkboard in the Library.")));
            steps.Add(Btn(L("Duvar kâğıdı dosyasını göster", "Show the wallpaper file"), ShowFile));
            steps.Add(Head(L("3. Klavyeyi açın", "3. Turn on the keyboard")));
            steps.Add(Para(L("Notlara yazabilmek için Lively'de Ayarlar > Duvar Kâğıdı > Giriş bölümünden Klavye'yi seçin.",
                             "To type in notes, open Settings > Wallpaper > Input in Lively and choose Keyboard.")));

            var foot = Para(L("Pencereyi kapatabilirsiniz; yardımcı arka planda çalışır. Uygulamayı kaldırırsanız tahtalar da silinir, önce tahtanın menüsünden yedek alın.",
                              "You can close this window; the helper keeps running. Removing the app also deletes your boards, so save a backup from the board's menu first."));
            foot.ForeColor = Color.FromArgb(80, 80, 80); foot.Margin = new Padding(0, 14, 0, 0); steps.Add(foot);

            timer.Interval = 1000; timer.Tick += (s, e) => Update2(); timer.Start();
            Update2();
            ResumeLayout(true);
        }

        Label Head(string t) { var l = new Label { Text = t, AutoSize = true, Font = new Font("Segoe UI Semibold", 10.5f), Margin = new Padding(0, 10, 0, 2) }; body.Controls.Add(l); return l; }
        Label Para(string t) { var l = new Label { Text = t, AutoSize = true, MaximumSize = new Size(W, 0), Margin = new Padding(0, 0, 0, 6) }; body.Controls.Add(l); return l; }
        Button Btn(string t, Action a)
        {
            var b = new Button { Text = t, AutoSize = true, Padding = new Padding(8, 3, 8, 3), Margin = new Padding(0, 0, 0, 4), UseVisualStyleBackColor = true };
            b.Click += (s, e) => { try { a(); } catch (Exception x) { MessageBox.Show(this, x.Message, Text); } };
            body.Controls.Add(b); return b;
        }

        string last; bool outdated, checkedZip;
        void Update2()
        {
            string st = Helper.StoreState;
            if (st == "running" && !checkedZip) { checkedZip = true; outdated = Helper.WallpaperOutdated(); }
            string key = st + Helper.Paired + outdated;
            if (key == last) return;
            last = key;
            bool old = st == "old";
            foreach (var c in oldNote) c.Visible = old;
            foreach (var c in steps) c.Visible = !old;
            if (old) Set(L("Önce eski sürümü kaldırın", "Remove the old version first"), Color.FromArgb(160, 80, 0));
            else if (st == "failed") Set(L("Yardımcı başlatılamadı. Bilgisayarı yeniden başlatıp tekrar deneyin.", "The helper could not start. Restart the computer and try again."), Color.FromArgb(180, 30, 30));
            else if (outdated) Set(L("Duvar kâğıdının yeni sürümü var. 2. adımı yineleyin, sonra eski kopyayı Lively'den silin.", "There is a new version of the wallpaper. Repeat step 2, then delete the old copy in Lively."), Color.FromArgb(160, 80, 0));
            else if (Helper.Paired) Set(L("Tahta bağlı, her şey hazır", "The board is connected and ready"), Color.FromArgb(20, 120, 60));
            else Set(L("Üç adımda hazır", "Ready in three steps"), Color.Black);
        }
        void Set(string t, Color c) { status.Text = t; status.ForeColor = c; }

        static void Open(string target)
        {
            var psi = new ProcessStartInfo(Path.Combine(Environment.GetEnvironmentVariable("WINDIR") ?? "C:\\Windows", "explorer.exe"), "\"" + target + "\"") { UseShellExecute = false };
            using (Process.Start(psi)) { }
        }
        // Dosya, paketin içinden (salt okunur, gizli klasör) kullanıcının Belgeler\Chalkboard klasörüne konur
        void ShowFile()
        {
            string dir = Helper.DocsDir();
            File.Copy(Helper.PackagedZip, Path.Combine(dir, "ChalkboardWallpaper.zip"), true);
            Helper.RememberGiven(); outdated = false; Helper.ReleasePairing(); Update2();
            Open(dir);
        }
    }
}
