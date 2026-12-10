# oldeck Windows helper: one long-lived process the agent talks to over stdin/stdout, one JSON object per line.
# Request:  {"id":1,"cmd":"keys","vks":[17,67]}
# Response: {"id":1,"ok":true,"result":...}  or  {"id":1,"ok":false,"error":"..."}
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

# Windows PowerShell 5.1 compiles this with the C# 5 compiler: no string interpolation, no out var.
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32;

namespace Oldeck {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}

  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int EnumAudioEndpoints();
    [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
  }

  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
  }

  [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    int RegisterControlChangeNotify();
    int UnregisterControlChangeNotify();
    int GetChannelCount();
    int SetMasterVolumeLevel();
    [PreserveSig] int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
    int GetMasterVolumeLevel();
    [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
    int SetChannelVolumeLevel();
    int SetChannelVolumeLevelScalar();
    int GetChannelVolumeLevel();
    int GetChannelVolumeLevelScalar();
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }

  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    int GetAudioSessionControl();
    int GetSimpleAudioVolume();
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e);
  }

  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator {
    [PreserveSig] int GetCount(out int n);
    [PreserveSig] int GetSession(int i, out IAudioSessionControl2 s);
  }

  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    [PreserveSig] int GetState(out int state);
    [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    int SetDisplayName();
    int GetIconPath();
    int SetIconPath();
    int GetGroupingParam();
    int SetGroupingParam();
    int RegisterAudioSessionNotification();
    int UnregisterAudioSessionNotification();
    int GetSessionIdentifier();
    int GetSessionInstanceIdentifier();
    [PreserveSig] int GetProcessId(out uint pid);
    [PreserveSig] int IsSystemSoundsSession();
  }

  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float level, ref Guid ctx);
    [PreserveSig] int GetMasterVolume(out float level);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }

  public class Session {
    public uint Pid;
    public string Name;
    public float Volume;
    public bool Mute;
    public bool System;
  }

  public static class Audio {
    static Guid ctx = Guid.Empty;

    static void Check(int hr) { if (hr < 0) Marshal.ThrowExceptionForHR(hr); }

    static IMMDevice Device() {
      IMMDeviceEnumerator en = (IMMDeviceEnumerator)new MMDeviceEnumerator();
      IMMDevice d;
      Check(en.GetDefaultAudioEndpoint(0, 1, out d)); // render, multimedia
      return d;
    }

    static T Activate<T>(string iid) {
      Guid g = new Guid(iid);
      object o;
      Check(Device().Activate(ref g, 23, IntPtr.Zero, out o));
      return (T)o;
    }

    static IAudioEndpointVolume Endpoint() { return Activate<IAudioEndpointVolume>("5CDF2C82-841E-4546-9722-0CF74078229A"); }

    public static float GetMaster() { float v; Check(Endpoint().GetMasterVolumeLevelScalar(out v)); return v; }
    public static bool GetMasterMute() { bool m; Check(Endpoint().GetMute(out m)); return m; }
    public static void SetMaster(float v) { Check(Endpoint().SetMasterVolumeLevelScalar(Math.Max(0f, Math.Min(1f, v)), ref ctx)); }
    public static void SetMasterMute(bool m) { Check(Endpoint().SetMute(m, ref ctx)); }

    static List<IAudioSessionControl2> Raw() {
      IAudioSessionManager2 mgr = Activate<IAudioSessionManager2>("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
      IAudioSessionEnumerator e;
      Check(mgr.GetSessionEnumerator(out e));
      int n;
      Check(e.GetCount(out n));
      List<IAudioSessionControl2> list = new List<IAudioSessionControl2>();
      for (int i = 0; i < n; i++) {
        IAudioSessionControl2 c;
        Check(e.GetSession(i, out c));
        int state;
        c.GetState(out state);
        if (state != 2) list.Add(c); // 2 = expired
      }
      return list;
    }

    static string NameOf(uint pid, IAudioSessionControl2 c) {
      try {
        Process p = Process.GetProcessById((int)pid);
        string desc = null;
        try { desc = p.MainModule.FileVersionInfo.FileDescription; } catch {}
        return string.IsNullOrEmpty(desc) ? p.ProcessName : desc;
      } catch {
        string name;
        c.GetDisplayName(out name);
        return string.IsNullOrEmpty(name) ? ("PID " + pid) : name;
      }
    }

    public static List<Session> Sessions() {
      Dictionary<uint, Session> byPid = new Dictionary<uint, Session>();
      foreach (IAudioSessionControl2 c in Raw()) {
        uint pid;
        c.GetProcessId(out pid);
        if (byPid.ContainsKey(pid)) continue;
        ISimpleAudioVolume v = (ISimpleAudioVolume)c;
        Session s = new Session();
        s.Pid = pid;
        s.System = c.IsSystemSoundsSession() == 0;
        s.Name = s.System ? "" : NameOf(pid, c);
        v.GetMasterVolume(out s.Volume);
        v.GetMute(out s.Mute);
        byPid[pid] = s;
      }
      return new List<Session>(byPid.Values);
    }

    public static void SetSession(uint pid, float volume, int mute) {
      bool found = false;
      foreach (IAudioSessionControl2 c in Raw()) {
        uint p;
        c.GetProcessId(out p);
        if (p != pid) continue;
        found = true;
        ISimpleAudioVolume v = (ISimpleAudioVolume)c;
        if (volume >= 0) Check(v.SetMasterVolume(Math.Min(1f, volume), ref ctx));
        if (mute >= 0) Check(v.SetMute(mute == 1, ref ctx));
      }
      if (!found) throw new Exception("That app is no longer playing audio.");
    }
  }

  public static class Input {
    [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }

    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);

    const uint EXTENDED = 0x1, UP = 0x2, UNICODE = 0x4;
    // keys Windows only tells apart from the numpad ones by the extended flag
    static readonly HashSet<int> Extended = new HashSet<int> { 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2C, 0x2D, 0x2E, 0x5B, 0x5C, 0x5D, 0x6F, 0x90, 0xA3, 0xA5 };

    static INPUT Key(int vk, int scan, uint flags) {
      INPUT i = new INPUT();
      i.type = 1;
      i.u.ki.wVk = (ushort)vk;
      i.u.ki.wScan = (ushort)scan;
      i.u.ki.dwFlags = flags | (Extended.Contains(vk) ? EXTENDED : 0);
      return i;
    }

    static void Send(List<INPUT> list) {
      INPUT[] arr = list.ToArray();
      if (SendInput((uint)arr.Length, arr, Marshal.SizeOf(typeof(INPUT))) != arr.Length)
        throw new Exception("Windows refused the key presses.");
    }

    public static void Combo(int[] vks) {
      List<INPUT> l = new List<INPUT>();
      foreach (int v in vks) l.Add(Key(v, 0, 0));
      for (int i = vks.Length - 1; i >= 0; i--) l.Add(Key(vks[i], 0, UP));
      Send(l);
    }

    public static void Text(string s) {
      List<INPUT> l = new List<INPUT>();
      foreach (char c in s) {
        if (c == '\r') continue;
        if (c == '\n') { l.Add(Key(0x0D, 0, 0)); l.Add(Key(0x0D, 0, UP)); continue; }
        l.Add(Key(0, c, UNICODE));
        l.Add(Key(0, c, UNICODE | UP));
      }
      Send(l);
    }
  }

  // Windows and focus: the app in front, sending a shortcut to a call app, locking the session.
  public static class Win {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern bool LockWorkStation();

    static string ProcName(uint pid) {
      try { return Process.GetProcessById((int)pid).ProcessName; } catch { return null; }
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int max);
    // the desktop and the taskbar belong to explorer too, but they are not a File Explorer window
    static readonly HashSet<string> Shell = new HashSet<string> { "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd" };

    /// <summary>Process name of the window in front ("Code", "chrome"), or null (also for the desktop and taskbar).</summary>
    public static string Foreground() {
      IntPtr h = GetForegroundWindow();
      StringBuilder cls = new StringBuilder(64);
      GetClassName(h, cls, 64);
      if (Shell.Contains(cls.ToString())) return null;
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      return pid == 0 ? null : ProcName(pid);
    }

    static void Activate(IntPtr h) {
      if (IsIconic(h)) ShowWindow(h, 9);
      uint pid;
      uint front = GetWindowThreadProcessId(GetForegroundWindow(), out pid);
      uint me = GetCurrentThreadId();
      // Windows only lets the process that owns the input take focus; joining its input queue makes us count
      bool attached = front != me && AttachThreadInput(me, front, true);
      SetForegroundWindow(h);
      if (attached) AttachThreadInput(me, front, false);
    }

    static IntPtr Find(string[] procs, string prefer, bool strict) {
      IntPtr best = IntPtr.Zero, any = IntPtr.Zero;
      Regex re = new Regex(prefer, RegexOptions.IgnoreCase);
      HashSet<string> names = new HashSet<string>(procs, StringComparer.OrdinalIgnoreCase);
      EnumWindows(delegate (IntPtr h, IntPtr l) {
        if (!IsWindowVisible(h)) return true;
        StringBuilder sb = new StringBuilder(512);
        if (GetWindowText(h, sb, 512) == 0) return true;
        uint pid;
        GetWindowThreadProcessId(h, out pid);
        string name = ProcName(pid);
        if (name == null || !names.Contains(name)) return true;
        if (re.IsMatch(sb.ToString())) { best = h; return false; }
        if (any == IntPtr.Zero) any = h;
        return true;
      }, IntPtr.Zero);
      return best != IntPtr.Zero ? best : strict ? IntPtr.Zero : any;
    }

    /// <summary>The process name and title of the topmost window of one of procs (the browser you used last), or null.</summary>
    public static string[] Top(string[] procs) {
      IntPtr h = Find(procs, "", false);
      if (h == IntPtr.Zero) return null;
      StringBuilder sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      return new string[] { ProcName(pid), sb.ToString() };
    }

    /// <summary>Every visible titled window of procs, front first, as [handle, process name].</summary>
    public static List<object[]> All(string[] procs) {
      List<object[]> found = new List<object[]>();
      HashSet<string> names = new HashSet<string>(procs, StringComparer.OrdinalIgnoreCase);
      EnumWindows(delegate (IntPtr h, IntPtr l) {
        if (!IsWindowVisible(h) || GetWindowTextLength(h) == 0) return true;
        uint pid;
        GetWindowThreadProcessId(h, out pid);
        string name = ProcName(pid);
        if (name != null && names.Contains(name)) found.Add(new object[] { h.ToInt64(), name });
        return true;
      }, IntPtr.Zero);
      return found;
    }

    public static void Show(long h) { Activate(new IntPtr(h)); }

    /// <summary>Brings a window of one of procs forward (titles matching prefer first; only those when strict), presses the keys, then gives focus back. False when there is no such window.</summary>
    public static bool SendTo(string[] procs, string prefer, bool strict, int[] vks) {
      IntPtr h = Find(procs, prefer, strict);
      if (h == IntPtr.Zero) return false;
      IntPtr prev = GetForegroundWindow();
      Activate(h);
      Thread.Sleep(150);
      Input.Combo(vks);
      Thread.Sleep(150);
      if (prev != IntPtr.Zero && prev != h) Activate(prev);
      return true;
    }

    public static void Lock() {
      if (!LockWorkStation()) throw new Exception("Windows did not lock the session.");
    }
  }

  // The data behind Windows' own microphone and camera indicators.
  public static class Privacy {
    const string ROOT = @"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\";

    /// <summary>Registry key names of the apps using a capability ("microphone") right now.</summary>
    public static string[] InUse(string capability) {
      List<string> list = new List<string>();
      using (RegistryKey k = Registry.CurrentUser.OpenSubKey(ROOT + capability)) {
        if (k == null) return list.ToArray();
        Scan(k, list);
        using (RegistryKey np = k.OpenSubKey("NonPackaged")) { if (np != null) Scan(np, list); }
      }
      return list.ToArray();
    }

    static void Scan(RegistryKey k, List<string> list) {
      foreach (string name in k.GetSubKeyNames()) {
        if (name == "NonPackaged") continue;
        using (RegistryKey s = k.OpenSubKey(name)) {
          if (s == null) continue;
          object start = s.GetValue("LastUsedTimeStart"), stop = s.GetValue("LastUsedTimeStop");
          // a session that started and has not stopped yet
          if (start is long && (long)start > 0 && stop is long && (long)stop == 0) list.Add(name);
        }
      }
    }
  }

  // Raw counters; the agent turns two readings into CPU % and network speed.
  public static class Sys {
    [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
    [DllImport("kernel32.dll")] static extern ulong GetTickCount64();
    [StructLayout(LayoutKind.Sequential)] class MEMORYSTATUSEX {
      public uint dwLength = (uint)Marshal.SizeOf(typeof(MEMORYSTATUSEX));
      public uint dwMemoryLoad;
      public ulong ullTotalPhys, ullAvailPhys, ullTotalPageFile, ullAvailPageFile, ullTotalVirtual, ullAvailVirtual, ullAvailExtendedVirtual;
    }
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx([In, Out] MEMORYSTATUSEX m);

    /// <summary>[idle, kernel, user (100 ns, kernel includes idle), RAM total, RAM free, uptime ms, bytes received, bytes sent]</summary>
    public static long[] Read() {
      long idle, kernel, user;
      GetSystemTimes(out idle, out kernel, out user);
      MEMORYSTATUSEX m = new MEMORYSTATUSEX();
      GlobalMemoryStatusEx(m);
      long rx = 0, tx = 0;
      foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces()) {
        if (n.OperationalStatus != OperationalStatus.Up) continue;
        if (n.NetworkInterfaceType == NetworkInterfaceType.Loopback || n.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
        IPInterfaceStatistics st = n.GetIPStatistics();
        rx += st.BytesReceived;
        tx += st.BytesSent;
      }
      return new long[] { idle, kernel, user, (long)m.ullTotalPhys, (long)m.ullAvailPhys, (long)GetTickCount64(), rx, tx };
    }
  }

  /// <summary>Pings the router and an internet host on a thread of its own, so a lost reply never holds up other commands.</summary>
  public static class Pinger {
    public const int EveryMs = 2000;
    const int TimeoutMs = 1000;
    static readonly object Gate = new object();
    static List<long[]> samples = new List<long[]>();
    static string router = "";
    static string internet = "";
    static Thread thread;

    /// <summary>The IPv4 default gateway of the first connected adapter, or "".</summary>
    static string Gateway() {
      foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces()) {
        if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
        foreach (GatewayIPAddressInformation g in n.GetIPProperties().GatewayAddresses)
          if (g.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && !g.Address.ToString().Equals("0.0.0.0")) return g.Address.ToString();
      }
      return "";
    }

    static long Once(Ping p, string host) {
      if (host.Length == 0) return -2; // nothing to ping
      try {
        PingReply r = p.Send(host, TimeoutMs);
        return r.Status == IPStatus.Success ? r.RoundtripTime : -1;
      } catch { return -1; }
    }

    public static void Start(string target) {
      lock (Gate) { internet = target; }
      if (thread != null) return;
      thread = new Thread(delegate () {
        Ping p = new Ping();
        int round = 0;
        while (true) {
          long started = Environment.TickCount;
          if (round++ % 15 == 0) { string g = Gateway(); lock (Gate) { router = g; } } // the network can change: look again every 30 s
          string r, i;
          lock (Gate) { r = router; i = internet; }
          long[] s = new long[] { Environment.TickCount, Once(p, r), Once(p, i) };
          lock (Gate) { samples.Add(s); if (samples.Count > 200) samples.RemoveAt(0); }
          int rest = EveryMs - (int)(Environment.TickCount - started);
          if (rest > 0) Thread.Sleep(rest);
        }
      });
      thread.IsBackground = true;
      thread.Start();
    }

    /// <summary>The router address and the samples since the last call: [tick, router ms, internet ms], -1 for a lost reply.</summary>
    public static object[] Take() {
      lock (Gate) {
        List<long[]> out_ = samples;
        samples = new List<long[]>();
        return new object[] { router, out_ };
      }
    }
  }

  public static class Disks {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateFile(string name, uint access, uint share, IntPtr sec, uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(IntPtr h, uint code, IntPtr inBuf, uint inSize, byte[] outBuf, uint outSize, out uint returned, IntPtr overlapped);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] static extern ulong GetTickCount64();
    [StructLayout(LayoutKind.Sequential)] struct SHQUERYRBINFO { public int cbSize; public long i64Size; public long i64NumItems; }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHQueryRecycleBin(string root, ref SHQUERYRBINFO info);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHEmptyRecycleBin(IntPtr hwnd, string root, uint flags);
    const uint IOCTL_DISK_PERFORMANCE = 0x70020;

    public class Drive { public string Name; public string Label; public bool Removable; public long Total; public long Free; public long Read; public long Written; }

    /// <summary>Bytes read and written on a volume since boot, or null when Windows won't say.</summary>
    static long[] Io(char letter) {
      // access 0: asking for statistics needs no read rights on the volume
      IntPtr h = CreateFile("\\\\.\\" + letter + ":", 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
      if (h == new IntPtr(-1)) return null;
      try {
        byte[] buf = new byte[88]; // DISK_PERFORMANCE
        uint n;
        if (!DeviceIoControl(h, IOCTL_DISK_PERFORMANCE, IntPtr.Zero, 0, buf, (uint)buf.Length, out n, IntPtr.Zero)) return null;
        return new long[] { BitConverter.ToInt64(buf, 0), BitConverter.ToInt64(buf, 8) };
      } finally { CloseHandle(h); }
    }

    public static List<Drive> Read() {
      List<Drive> list = new List<Drive>();
      foreach (System.IO.DriveInfo d in System.IO.DriveInfo.GetDrives()) {
        if (d.DriveType != System.IO.DriveType.Fixed && d.DriveType != System.IO.DriveType.Removable) continue;
        try {
          if (!d.IsReady) continue;
          long[] io = Io(d.Name[0]);
          list.Add(new Drive { Name = d.Name.Substring(0, 2), Label = d.VolumeLabel, Removable = d.DriveType == System.IO.DriveType.Removable,
            Total = d.TotalSize, Free = d.AvailableFreeSpace, Read = io == null ? -1 : io[0], Written = io == null ? -1 : io[1] });
        } catch { }
      }
      return list;
    }

    public static long Now() { return (long)GetTickCount64(); }

    /// <summary>[bytes, items] in the Recycle Bin of every drive.</summary>
    public static long[] Bin() {
      SHQUERYRBINFO i = new SHQUERYRBINFO();
      i.cbSize = Marshal.SizeOf(typeof(SHQUERYRBINFO));
      return SHQueryRecycleBin(null, ref i) == 0 ? new long[] { i.i64Size, i.i64NumItems } : new long[] { 0, 0 };
    }

    public static void EmptyBin() {
      // no confirmation, progress or sound on the PC: the phone already asked
      int hr = SHEmptyRecycleBin(IntPtr.Zero, null, 7);
      if (hr != 0 && hr != unchecked((int)0x8000FFFF)) throw new Exception("Could not empty the Recycle Bin (" + hr + ")"); // E_UNEXPECTED: it was already empty
    }
  }
}
'@

# --- Now Playing, through Windows' media session API (WinRT) ---
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() |
  Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } |
  Select-Object -First 1

function Wait-Op($op, [Type]$type, [int]$ms = 3000) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if (-not $task.Wait($ms)) { throw 'Windows media did not answer in time.' }
  $task.Result
}

$script:manager = $null
$script:thumb = $null
$script:lastMedia = $null

function Get-Media {
  if (-not $script:manager) {
    $script:manager = Wait-Op ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  }
  $s = $script:manager.GetCurrentSession()
  if (-not $s) { $script:thumb = $null; $script:lastMedia = $null; return $null }
  # the helper answers one command at a time: a music app slow to reply must not hold up the rest, so keep the last song meanwhile
  try { $p = Wait-Op ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]) 800 }
  catch { return $script:lastMedia }
  $script:thumb = $p.Thumbnail
  $script:lastMedia = @{
    title   = $p.Title
    artist  = $p.Artist
    album   = $p.AlbumTitle
    app     = $s.SourceAppUserModelId
    playing = ($s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing')
    hasArt  = [bool]$p.Thumbnail
  }
  $script:lastMedia
}

function Get-Art {
  if (-not $script:thumb) { return $null }
  $stream = Wait-Op ($script:thumb.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
  # PowerShell can't hand a WinRT COM object to a typed parameter, nor read its properties;
  # reflection lets .NET do the interface cast, and the format is sniffed from the bytes instead of ContentType
  $reader = [Windows.Storage.Streams.DataReader].GetConstructor([Type[]]@([Windows.Storage.Streams.IInputStream])).Invoke(@($stream))
  $loaded = Wait-Op ($reader.LoadAsync(8MB)) ([uint32]) # stops at the end of the stream
  if ($loaded -eq 0) { $reader.Dispose(); return $null }
  $bytes = New-Object byte[] $loaded
  $reader.ReadBytes($bytes)
  $reader.Dispose()
  $type = if ($bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50) { 'image/png' } else { 'image/jpeg' }
  @{ type = $type; data = [Convert]::ToBase64String($bytes) }
}

function Get-State {
  $media = $null
  try { $media = Get-Media } catch { $script:manager = $null } # media trouble must not hide the audio state
  @{
    master   = @{ volume = [Oldeck.Audio]::GetMaster(); mute = [Oldeck.Audio]::GetMasterMute() }
    sessions = @([Oldeck.Audio]::Sessions() | ForEach-Object { @{ pid = $_.Pid; name = $_.Name; volume = $_.Volume; mute = $_.Mute; system = $_.System } })
    media    = $media
    sys      = [Oldeck.Sys]::Read()
    fg       = [Oldeck.Win]::Foreground()
    browser  = [Oldeck.Win]::Top([string[]]$req.browsers)
    code     = [Oldeck.Win]::Top([string[]]@('Code'))
    mic      = @([Oldeck.Privacy]::InUse('microphone'))
  }
}

# Browser tabs through UI Automation: the tab strip is a Tab control, its tabs are TabItems
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$script:UIA = [Windows.Automation.AutomationElement]
$script:stripCond = New-Object Windows.Automation.PropertyCondition ($UIA::ControlTypeProperty), ([Windows.Automation.ControlType]::Tab)
$script:tabCond = New-Object Windows.Automation.PropertyCondition ($UIA::ControlTypeProperty), ([Windows.Automation.ControlType]::TabItem)
$script:buttonCond = New-Object Windows.Automation.PropertyCondition ($UIA::ControlTypeProperty), ([Windows.Automation.ControlType]::Button)
$script:walker = [Windows.Automation.TreeWalker]::ControlViewWalker

# the browser's own tab strip: a web page can have tab lists too (role="tablist"), and those sit inside its Document
function Find-Strip($root) {
  foreach ($t in $root.FindAll([Windows.Automation.TreeScope]::Descendants, $stripCond)) {
    $inPage = $false
    $e = $walker.GetParent($t)
    while ($null -ne $e -and -not $inPage) {
      $inPage = $e.Current.ControlType -eq [Windows.Automation.ControlType]::Document
      $e = $walker.GetParent($e)
    }
    if (-not $inPage) { return $t }
  }
  $null
}

# each tab of every window of these browsers, front window first: @{ el; win; tab = @{ id; title; active; app } }
function Find-Tabs([string[]]$procs) {
  $n = 0
  foreach ($w in [Oldeck.Win]::All($procs)) {
    $root = $UIA::FromHandle([IntPtr][long]$w[0])
    $strip = Find-Strip $root
    if ($null -eq $strip) { continue }
    $n++
    foreach ($t in $strip.FindAll([Windows.Automation.TreeScope]::Descendants, $tabCond)) {
      $sel = $null
      $active = $t.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$sel) -and $sel.Current.IsSelected
      # a tab's name can carry what Chrome says about it (memory, audio); the window title of the shown one is clean
      $window = if ($active) { $root.Current.Name } else { '' }
      @{ el = $t; win = [long]$w[0]; tab = @{ id = ($t.GetRuntimeId() -join '.'); name = $t.Current.Name; window = $window; active = $active; app = $w[1]; win = $n } }
    }
  }
}

function Set-Tab([string[]]$procs, [string]$id, [string]$op) {
  $found = Find-Tabs $procs | Where-Object { $_.tab.id -eq $id } | Select-Object -First 1
  if ($null -eq $found) { return $false }
  if ($op -eq 'close') {
    $close = $found.el.FindFirst([Windows.Automation.TreeScope]::Descendants, $buttonCond)
    if ($null -eq $close) { return $false }
    $close.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
  } else {
    $found.el.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    [Oldeck.Win]::Show($found.win) # you picked it to look at it
  }
  $true
}

function Write-Reply($obj) {
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject $obj -Compress -Depth 6))
  [Console]::Out.Flush()
}

Write-Reply @{ id = 0; ok = $true; result = 'ready' }

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $id = $null
  try {
    $req = ConvertFrom-Json $line.TrimStart([char]0xFEFF)
    $id = $req.id
    $result = $null
    switch ($req.cmd) {
      'keys'    { [Oldeck.Input]::Combo([int[]]$req.vks) }
      'text'    { [Oldeck.Input]::Text([string]$req.text) }
      'state'   { $result = Get-State }
      'art'     { $result = Get-Art }
      'lock'    { [Oldeck.Win]::Lock() }
      'disks'   {
        $result = @{
          at     = [Oldeck.Disks]::Now()
          drives = @([Oldeck.Disks]::Read() | ForEach-Object { @{ name = $_.Name; label = $_.Label; removable = $_.Removable; total = $_.Total; free = $_.Free; read = $_.Read; written = $_.Written } })
          bin    = [Oldeck.Disks]::Bin()
        }
      }
      'emptybin' { [Oldeck.Disks]::EmptyBin() }
      'tabs'    { $result = @(Find-Tabs ([string[]]$req.procs) | ForEach-Object { $_.tab }) }
      'tab'     { $result = Set-Tab ([string[]]$req.procs) ([string]$req.tab) ([string]$req.op) }
      'pings'   {
        [Oldeck.Pinger]::Start([string]$req.host)
        $taken = [Oldeck.Pinger]::Take()
        $result = @{ router = $taken[0]; samples = @($taken[1] | ForEach-Object { , @($_[1], $_[2]) }) }
      }
      'sendto'  { $result = [Oldeck.Win]::SendTo([string[]]$req.procs, [string]$req.prefer, [bool]$req.strict, [int[]]$req.vks) }
      'master'  {
        if ($null -ne $req.volume) { [Oldeck.Audio]::SetMaster([float]$req.volume) }
        if ($null -ne $req.mute) { [Oldeck.Audio]::SetMasterMute([bool]$req.mute) }
      }
      'session' {
        $vol = if ($null -ne $req.volume) { [float]$req.volume } else { -1 }
        $mute = if ($null -eq $req.mute) { -1 } elseif ($req.mute) { 1 } else { 0 }
        [Oldeck.Audio]::SetSession([uint32]$req.pid, $vol, $mute)
      }
      default   { throw "Unknown command: $($req.cmd)" }
    }
    Write-Reply @{ id = $id; ok = $true; result = $result }
  } catch {
    Write-Reply @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
}
