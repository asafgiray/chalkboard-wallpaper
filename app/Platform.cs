// Windows'a özgü parçalar: kilit ekranı ve simgeler (WinRT), seçme pencereleri (Windows Forms).
// WinRT türleri derleme anında değil, çalışırken adla bulunur: başka sistemlerde de derlenir ve
// bu özellikler yoksa yardımcı yine çalışır (yalnız o özellik kapalı kalır).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Threading;
using System.Threading.Tasks;

namespace Chalkboard
{
    static partial class Helper
    {
        public static bool LockReady, ThumbReady, DrawingReady;
        static MethodInfo AsTaskOp, AsTaskAction;
        static Type TFile, TLock, TFolder, TMode, TOpts, TThumb, TDec, TEnc, TSoft, TFmt, TAlpha, TMem, TReader;

        static Type WT(string type, params string[] asms)
        {
            foreach (var a in asms) { try { var t = Type.GetType(type + ", " + a + ", ContentType=WindowsRuntime"); if (t != null) return t; } catch { } }
            return null;
        }

        static void InitWinRT()
        {
            if (Environment.OSVersion.Platform != PlatformID.Win32NT) { Log("Kilit ekranı devre dışı: Windows değil"); return; }
            try
            {
                var rt = Assembly.Load("System.Runtime.WindowsRuntime, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089");
                var ext = rt.GetType("System.WindowsRuntimeSystemExtensions", true);
                AsTaskOp = ext.GetMethods().First(m => m.Name == "AsTask" && m.GetParameters().Length == 1 && m.GetParameters()[0].ParameterType.Name == "IAsyncOperation`1");
                AsTaskAction = ext.GetMethods().First(m => m.Name == "AsTask" && m.GetParameters().Length == 1 && !m.IsGenericMethod && m.GetParameters()[0].ParameterType.Name == "IAsyncAction");
                TFile = WT("Windows.Storage.StorageFile", "Windows.Storage", "Windows.Foundation", "Windows");
                TLock = WT("Windows.System.UserProfile.LockScreen", "Windows.System.UserProfile", "Windows.Foundation", "Windows");
                if (TFile == null || TLock == null) throw new TypeLoadException("WinRT");
                LockReady = true;
            }
            catch (Exception e) { Log("Kilit ekranı devre dışı: " + Inner(e).Message); }

            if (LockReady && Env("CHALKBOARD_TEST_NO_THUMBS") == null)
            {
                try
                {
                    string[] st = { "Windows.Storage", "Windows.Foundation", "Windows" }, gr = { "Windows.Graphics", "Windows.Graphics.Imaging", "Windows.Foundation", "Windows" },
                             ss = { "Windows.Storage.Streams", "Windows.Storage", "Windows.Foundation", "Windows" };
                    TFolder = WT("Windows.Storage.StorageFolder", st);
                    TMode = WT("Windows.Storage.FileProperties.ThumbnailMode", st);
                    TOpts = WT("Windows.Storage.FileProperties.ThumbnailOptions", st);
                    TThumb = WT("Windows.Storage.FileProperties.StorageItemThumbnail", st);
                    TDec = WT("Windows.Graphics.Imaging.BitmapDecoder", gr);
                    TEnc = WT("Windows.Graphics.Imaging.BitmapEncoder", gr);
                    TSoft = WT("Windows.Graphics.Imaging.SoftwareBitmap", gr);
                    TFmt = WT("Windows.Graphics.Imaging.BitmapPixelFormat", gr);
                    TAlpha = WT("Windows.Graphics.Imaging.BitmapAlphaMode", gr);
                    TMem = WT("Windows.Storage.Streams.InMemoryRandomAccessStream", ss);
                    TReader = WT("Windows.Storage.Streams.DataReader", ss);
                    ThumbReady = TFolder != null && TMode != null && TOpts != null && TThumb != null && TDec != null && TEnc != null && TSoft != null && TFmt != null && TAlpha != null && TMem != null && TReader != null;
                }
                catch (Exception e) { Log("Simge (WinRT) kullanılamıyor: " + Inner(e).Message); }
            }
            if (Env("CHALKBOARD_TEST_NO_THUMBS") == null) { try { DrawingReady = ProbeDrawing(); } catch { } }
        }

        // ---- WinRT yansıma yardımcıları ----
        static object Op(object op, Type resultType)
        {
            var task = (Task)AsTaskOp.MakeGenericMethod(resultType).Invoke(null, new[] { op });
            task.Wait();
            return task.GetType().GetProperty("Result").GetValue(task, null);
        }
        static void Act(object action) { ((Task)AsTaskAction.Invoke(null, new[] { action })).Wait(); }
        static MethodInfo Find(Type t, string name, int argc, bool isStatic)
        {
            var flags = BindingFlags.Public | (isStatic ? BindingFlags.Static : BindingFlags.Instance);
            var m = t.GetMethods(flags).FirstOrDefault(x => x.Name == name && x.GetParameters().Length == argc);
            if (m != null || isStatic) return m;
            foreach (var i in t.GetInterfaces()) { m = i.GetMethods().FirstOrDefault(x => x.Name == name && x.GetParameters().Length == argc); if (m != null) return m; }
            return null;
        }
        static object S(Type t, string name, params object[] a) { return Find(t, name, a.Length, true).Invoke(null, a); }
        static object I(object o, string name, params object[] a) { return Find(o.GetType(), name, a.Length, false).Invoke(o, a); }
        static object P(object o, string name)
        {
            var p = o.GetType().GetProperty(name);
            if (p == null) foreach (var i in o.GetType().GetInterfaces()) { p = i.GetProperty(name); if (p != null) break; }
            return p.GetValue(o, null);
        }

        static bool Flip;
        static void SetLockScreenImage(byte[] bytes, string ext)
        {
            if (!LockReady) return;
            // Windows aynı dosya adını önbellekten okuyabildiği için iki ad arasında dönüşümlü yazılır
            Flip = !Flip;
            string name = Flip ? "lockscreen_a." + ext : "lockscreen_b." + ext;
            string path = Path.Combine(DataDir, name);
            File.WriteAllBytes(path, bytes);
            var file = Op(S(TFile, "GetFileFromPathAsync", path), TFile);
            Act(S(TLock, "SetImageFileAsync", file));
            Log("Kilit ekranı güncellendi (" + name + ", " + Math.Round(bytes.Length / 1024.0) + " KB)");
        }

        static byte[] ThumbPng(string path, bool isDir)
        {
            object item = isDir ? Op(S(TFolder, "GetFolderFromPathAsync", path), TFolder) : Op(S(TFile, "GetFileFromPathAsync", path), TFile);
            var thumb = Op(I(item, "GetThumbnailAsync", Enum.Parse(TMode, "SingleItem"), 96u, Enum.Parse(TOpts, "ResizeThumbnail")), TThumb);
            if (thumb == null) return null;
            try
            {
                var dec = Op(S(TDec, "CreateAsync", thumb), TDec);
                var sb = Op(I(dec, "GetSoftwareBitmapAsync", Enum.Parse(TFmt, "Bgra8"), Enum.Parse(TAlpha, "Premultiplied")), TSoft);
                var mem = Activator.CreateInstance(TMem);
                var enc = Op(S(TEnc, "CreateAsync", TEnc.GetProperty("PngEncoderId").GetValue(null, null), mem), TEnc);
                I(enc, "SetSoftwareBitmap", sb);
                Act(I(enc, "FlushAsync"));
                ulong size = Convert.ToUInt64(P(mem, "Size"));
                if (size < 8 || size > 2 * 1024 * 1024) return null;
                var reader = Activator.CreateInstance(TReader, I(mem, "GetInputStreamAt", 0UL));
                Op(I(reader, "LoadAsync", (uint)size), typeof(uint));
                var bytes = new byte[size];
                I(reader, "ReadBytes", new object[] { bytes });
                return bytes;
            }
            finally { var d = thumb as IDisposable; if (d != null) try { d.Dispose(); } catch { } }
        }

        // System.Drawing yalnız Windows'ta (ayrı yöntemlerde: başka sistemlerde yüklenmeye çalışılmaz)
        [MethodImpl(MethodImplOptions.NoInlining)]
        static bool ProbeDrawing()
        {
            if (Environment.OSVersion.Platform != PlatformID.Win32NT) return false;
            return typeof(System.Drawing.Icon) != null;
        }
        [MethodImpl(MethodImplOptions.NoInlining)]
        static byte[] DrawingIcon(string path)
        {
            using (var ico = System.Drawing.Icon.ExtractAssociatedIcon(path))
            {
                if (ico == null) return null;
                using (var bmp = ico.ToBitmap())
                using (var ms = new MemoryStream()) { bmp.Save(ms, System.Drawing.Imaging.ImageFormat.Png); return ms.ToArray(); }
            }
        }

        static readonly Dictionary<string, byte[]> IconCache = new Dictionary<string, byte[]>();
        static byte[] IconPng(string path)
        {
            if (Env("CHALKBOARD_TEST_ICON") != null) return File.ReadAllBytes(Env("CHALKBOARD_TEST_ICON"));
            bool isDir = Directory.Exists(path);
            if (!isDir && !File.Exists(path)) return null;
            long stamp = isDir ? Directory.GetLastWriteTimeUtc(path).Ticks : File.GetLastWriteTimeUtc(path).Ticks;
            string key = path + "|" + stamp;
            byte[] bytes;
            if (IconCache.TryGetValue(key, out bytes)) return bytes;
            bytes = null;
            if (ThumbReady) { try { bytes = ThumbPng(path, isDir); } catch { bytes = null; } }
            if (bytes == null && DrawingReady && !isDir) { try { bytes = DrawingIcon(path); } catch { bytes = null; } }
            if (bytes != null)
            {
                if (IconCache.Count > 400) IconCache.Clear();
                IconCache[key] = bytes;
            }
            return bytes;
        }

        // Windows'un kendi seçme pencereleri (testte ortam değişkeniyle yerine yol verilebilir)
        static string ShowPicker(string kind)
        {
            var map = new Dictionary<string, string> { { "folder", "CHALKBOARD_TEST_PICK_FOLDER" }, { "media", "CHALKBOARD_TEST_PICK_MEDIA" }, { "backup", "CHALKBOARD_TEST_PICK_BACKUP" },
                                                        { "file", "CHALKBOARD_TEST_PICK_FILE" }, { "image", "CHALKBOARD_TEST_PICK_IMAGE" } };
            string t;
            if (map.TryGetValue(kind, out t) && Env(t) != null)
            {
                int ms; if (int.TryParse(Env("CHALKBOARD_TEST_PICK_DELAY") ?? "", out ms)) Thread.Sleep(ms);
                return Env(t);
            }
            // Windows'un seçme pencereleri tek daireli (STA) iş parçacığı ister
            string result = null; Exception err = null;
            var th = new Thread(() => { try { result = FormsPicker(kind); } catch (Exception e) { err = e; } });
            th.SetApartmentState(ApartmentState.STA); th.IsBackground = true;
            th.Start(); th.Join();
            if (err != null) throw err;
            return result;
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        static string FormsPicker(string kind)
        {
            using (var owner = new System.Windows.Forms.Form())
            {
                owner.TopMost = true; owner.ShowInTaskbar = false; owner.FormBorderStyle = System.Windows.Forms.FormBorderStyle.None; owner.Opacity = 0;
                owner.StartPosition = System.Windows.Forms.FormStartPosition.CenterScreen; owner.Size = new System.Drawing.Size(1, 1);
                owner.Show(); owner.Activate();
                var OK = System.Windows.Forms.DialogResult.OK;
                if (kind == "folder")
                {
                    using (var d = new System.Windows.Forms.FolderBrowserDialog())
                    {
                        d.Description = L("Tahtaya eklenecek klasörü seç", "Choose a folder to add to the board");
                        d.ShowNewFolderButton = true;
                        return d.ShowDialog(owner) == OK ? d.SelectedPath : null;
                    }
                }
                using (var f = new System.Windows.Forms.OpenFileDialog())
                {
                    f.Multiselect = false;
                    if (kind == "backup")
                    {
                        f.Title = L("Geri yüklenecek Chalkboard yedeğini seç", "Choose a Chalkboard backup to restore");
                        f.Filter = L("Chalkboard yedeği (*.chalkboard)|*.chalkboard|JSON (*.json)|*.json", "Chalkboard backup (*.chalkboard)|*.chalkboard|JSON (*.json)|*.json");
                        f.InitialDirectory = GetDocsDir();
                    }
                    else if (kind == "file")
                    {
                        f.Title = L("Tahtaya eklenecek dosya ya da uygulamayı seç", "Choose a file or app to add to the board");
                        f.Filter = L("Tüm dosyalar (*.*)|*.*", "All files (*.*)|*.*");
                        f.DereferenceLinks = false;          // kısayolun (.lnk) kendisi eklensin
                    }
                    else if (kind == "image")
                    {
                        f.Title = L("Tahtaya eklenecek resmi seç", "Choose a picture to add to the board");
                        f.Filter = L("Resim (*.png;*.jpg;*.jpeg;*.webp;*.gif)|*.png;*.jpg;*.jpeg;*.webp;*.gif", "Picture (*.png;*.jpg;*.jpeg;*.webp;*.gif)|*.png;*.jpg;*.jpeg;*.webp;*.gif");
                    }
                    else
                    {
                        f.Title = L("Duvar kâğıdı için hareketli resim seç", "Choose an animated image for the wallpaper");
                        f.Filter = L("Hareketli resim (*.gif;*.webp;*.png)|*.gif;*.webp;*.png", "Animated image (*.gif;*.webp;*.png)|*.gif;*.webp;*.png");
                    }
                    return f.ShowDialog(owner) == OK ? f.FileName : null;
                }
            }
        }
    }
}
