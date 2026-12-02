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
using System.Runtime.InteropServices;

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

function Wait-Op($op, [Type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if (-not $task.Wait(3000)) { throw 'Windows media did not answer in time.' }
  $task.Result
}

$script:manager = $null
$script:thumb = $null

function Get-Media {
  if (-not $script:manager) {
    $script:manager = Wait-Op ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  }
  $s = $script:manager.GetCurrentSession()
  if (-not $s) { $script:thumb = $null; return $null }
  $p = Wait-Op ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  $script:thumb = $p.Thumbnail
  @{
    title   = $p.Title
    artist  = $p.Artist
    album   = $p.AlbumTitle
    app     = $s.SourceAppUserModelId
    playing = ($s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing')
    hasArt  = [bool]$p.Thumbnail
  }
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
  }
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
