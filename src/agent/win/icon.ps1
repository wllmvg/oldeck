# oldeck: prints Windows' own icon for $env:OLDECK_ICON (an app, a folder, a protocol or Settings) as a base64 PNG.
# Windows PowerShell 5.1 compiles the C# below with the C# 5 compiler.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class OldeckIcon {
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItemImageFactory { [PreserveSig] int GetImage(Size size, int flags, out IntPtr bitmap); }

  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr bindCtx, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);

  [DllImport("gdi32.dll")]
  static extern bool DeleteObject(IntPtr handle);

  public static string Png(string path, int size) {
    IShellItemImageFactory item;
    SHCreateItemFromParsingName(path, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out item);
    IntPtr h;
    int hr = item.GetImage(new Size(size, size), 0x4 /* SIIGBF_ICONONLY */, out h);
    if (hr != 0) Marshal.ThrowExceptionForHR(hr);
    try {
      using (Bitmap raw = Image.FromHbitmap(h)) {
        // FromHbitmap drops the alpha channel; the same bits read as premultiplied ARGB keep it
        BitmapData d = raw.LockBits(new Rectangle(0, 0, raw.Width, raw.Height), ImageLockMode.ReadOnly, raw.PixelFormat);
        try {
          using (Bitmap argb = new Bitmap(d.Width, d.Height, d.Stride, PixelFormat.Format32bppPArgb, d.Scan0))
          using (MemoryStream ms = new MemoryStream()) {
            argb.Save(ms, ImageFormat.Png);
            return Convert.ToBase64String(ms.ToArray());
          }
        } finally { raw.UnlockBits(d); }
      }
    } finally { DeleteObject(h); }
  }
}
'@

function Resolve-Target([string]$t) {
  if ($t -match '^ms-settings:') { return 'shell:AppsFolder\windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel' }
  if ($t -match '^shell:' -or $t -match '^[a-zA-Z]:\\') { return $t }
  if ($t -match '^([a-zA-Z][a-zA-Z0-9+.-]+):') {
    # a protocol (steam://, discord:): the app registered to open it
    $key = 'Registry::HKEY_CLASSES_ROOT\' + $Matches[1] + '\shell\open\command'
    $cmd = [string](Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue).'(default)'
    if ($cmd -match '^\s*"([^"]+)"') { return $Matches[1] }
    if ($cmd -match '^\s*(\S+\.exe)') { return $Matches[1] }
    return $null
  }
  $app = Get-Command $t -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($app) { return $app.Source }
  $key = 'Registry::HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\' + $t + '.exe'
  $path = [string](Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue).'(default)'
  if ($path) { return $path.Trim('"') }
  return $null
}

$path = Resolve-Target $env:OLDECK_ICON
if (-not $path) { exit 1 }
[Console]::Out.Write([OldeckIcon]::Png([Environment]::ExpandEnvironmentVariables($path), 128))
