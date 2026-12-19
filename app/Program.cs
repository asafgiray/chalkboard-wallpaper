// Chalkboard Wallpaper Helper - giriş noktası
//   (bağımsız değişken yok)   yardımcı programı çalıştırır (penceresiz, arka planda)
//   --quit | --find-lively | --configure | --remove-wallpaper   kurulumun kullandığı adımlar (Setup.cs)
using System;
using System.Reflection;

[assembly: AssemblyTitle("Chalkboard Wallpaper Helper")]
[assembly: AssemblyDescription("Saves Chalkboard Wallpaper boards, backups and lock screen image. Listens on 127.0.0.1 only.")]
[assembly: AssemblyCompany("asafgiray")]
[assembly: AssemblyProduct("Chalkboard Wallpaper")]
[assembly: AssemblyCopyright("MIT License - github.com/asafgiray/chalkboard-wallpaper")]
[assembly: AssemblyVersion("4.2.0.0")]
[assembly: AssemblyFileVersion("4.2.0.0")]
[assembly: AssemblyInformationalVersion("4.2.0")]

namespace Chalkboard
{
    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            // Beklenmeyen bir hata olursa iz bıraksın: %LOCALAPPDATA%\ChalkboardWallpaper\helper-crash.log
            AppDomain.CurrentDomain.UnhandledException += (s, e) => Crash(e.ExceptionObject as Exception);
            try
            {
                Helper.InitLang();
                if (args.Length > 0) return Setup.Main2(args);
                return Helper.RunServer();
            }
            catch (Exception e) { Crash(e); return 1; }
        }

        static void Crash(Exception e)
        {
            try
            {
                string dir = System.IO.Path.Combine(Helper.LocalAppData(), "ChalkboardWallpaper");
                System.IO.Directory.CreateDirectory(dir);
                System.IO.File.AppendAllText(System.IO.Path.Combine(dir, "helper-crash.log"),
                    DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + Environment.OSVersion + "  .NET " + Environment.Version + "\r\n" + e + "\r\n\r\n");
            }
            catch { }
        }
    }
}
