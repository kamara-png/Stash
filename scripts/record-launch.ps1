<#
  Records a Stash launch: every process created while it starts (with parent
  PID resolved fast enough to catch short-lived console tools like netsh/reg),
  and every top-level window that appears/disappears (so a flashing terminal
  window is captured with its owning PID, class and title).

  Usage:
    .\scripts\record-launch.ps1                  # launch installed Stash, record 25s
    .\scripts\record-launch.ps1 -Seconds 60      # record longer (e.g. to open the Wi-Fi menu)
    .\scripts\record-launch.ps1 -ExePath C:\path\to\stash.exe

  Output: a timestamped folder under %TEMP% with events.jsonl + summary.txt.
  Notes: Stash is single-instance - if it is already running, quit it first
  (tray icon -> Quit), otherwise the launch just focuses the existing window
  and nothing new is recorded.
#>
param(
  [string]$ExePath = (Join-Path $env:LOCALAPPDATA "Stash\stash.exe"),
  [int]$Seconds = 25,
  [string]$OutDir = "",
  [switch]$NoLaunch
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $ExePath)) { throw "App not found: $ExePath" }
$running = Get-Process -Name stash -ErrorAction SilentlyContinue
if ($running -and -not $NoLaunch) {
  throw "Stash is already running (PID $($running.Id -join ',')). Quit it from the tray first - it is single-instance, so a second launch only focuses the existing window. Or use -NoLaunch to record the running instance while you use it."
}
if (-not $running -and $NoLaunch) { throw "Stash is not running; -NoLaunch has nothing to attach to." }

if (-not $OutDir) {
  $OutDir = Join-Path $env:TEMP ("stash-launch-record-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$jsonl = Join-Path $OutDir "events.jsonl"
$summaryPath = Join-Path $OutDir "summary.txt"
New-Item -ItemType File -Force -Path $jsonl | Out-Null

Add-Type @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class ProcInfo {
  [StructLayout(LayoutKind.Sequential)]
  struct PBI { public IntPtr Reserved1; public IntPtr PebBaseAddress; public IntPtr R2a; public IntPtr R2b; public IntPtr UniquePid; public IntPtr InheritedFromPid; }
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int cls, ref PBI pbi, int len, out int retLen);

  public static int ParentPid(Process p) {
    try {
      var pbi = new PBI(); int ret;
      if (NtQueryInformationProcess(p.Handle, 0, ref pbi, Marshal.SizeOf(pbi), out ret) == 0)
        return pbi.InheritedFromPid.ToInt32();
    } catch { }
    return -1;
  }

  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);

  public static List<string[]> VisibleWindows() {
    var rows = new List<string[]>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      var cls = new StringBuilder(256); GetClassName(h, cls, 256);
      var ttl = new StringBuilder(512); GetWindowText(h, ttl, 512);
      rows.Add(new string[]{ h.ToInt64().ToString(), pid.ToString(), cls.ToString(), ttl.ToString() });
      return true;
    }, IntPtr.Zero);
    return rows;
  }
}
"@

$sw = [System.Diagnostics.Stopwatch]::StartNew()
function Log([hashtable]$row) {
  $row.t = [math]::Round($sw.Elapsed.TotalSeconds, 3)
  $row.iso = (Get-Date).ToString("o")
  ($row | ConvertTo-Json -Compress) | Add-Content -Path $jsonl -Encoding UTF8
}

$seenPid = @{}
foreach ($p in [System.Diagnostics.Process]::GetProcesses()) { $seenPid[$p.Id] = $true; $p.Dispose() }
$seenWin = @{}
foreach ($w in [ProcInfo]::VisibleWindows()) {
  $seenWin[$w[0]] = @{ pid = [int]$w[1]; class = $w[2]; title = $w[3]; first = -1; last = -1; baseline = $true }
}
$events = New-Object System.Collections.ArrayList

Write-Host "Recording dir : $OutDir"
if ($NoLaunch) {
  $stash = $running | Select-Object -First 1
  Log @{ kind = "attach"; pid = $stash.Id; exe = $ExePath }
  Write-Host "Attaching to  : Stash PID $($stash.Id) (already running)"
} else {
  Write-Host "Launching     : $ExePath"
  $stash = Start-Process -FilePath $ExePath -PassThru
  Log @{ kind = "launch"; pid = $stash.Id; exe = $ExePath }
}
Write-Host "Stash PID     : $($stash.Id)  (recording for $Seconds seconds - interact with the app now if needed)"

$deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
while ([DateTime]::UtcNow -lt $deadline) {
  $nowPids = @{}
  foreach ($p in [System.Diagnostics.Process]::GetProcesses()) {
    $nowPids[$p.Id] = $true
    if (-not $seenPid.ContainsKey($p.Id)) {
      $seenPid[$p.Id] = $true
      $parent = [ProcInfo]::ParentPid($p)
      $cmd = $null; $exe = $null
      # CIM lookups are slow (~50ms); only spend one on processes we care about
      # (console tools, or direct children of Stash) so the poll loop stays fast
      # enough to catch short-lived tools like reg.exe (~50ms lifetime).
      $interesting = $p.ProcessName -in @("cmd","conhost","powershell","pwsh","netsh","reg","OpenConsole","WindowsTerminal","wt","route","regedit","rundll32") -or $parent -eq $stash.Id
      if ($interesting) {
        try {
          $known = $p.MainModule.FileName
          if ($known) { $exe = $known }
        } catch { }
        try {
          $cim = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.Id)" -ErrorAction SilentlyContinue
          if ($cim) { $cmd = $cim.CommandLine; $exe = $cim.ExecutablePath }
        } catch { }
      }
      $row = @{ kind = "process_start"; pid = $p.Id; name = $p.ProcessName; parentPid = $parent; exe = $exe; cmd = $cmd }
      Log $row; [void]$events.Add($row)
      if ($p.ProcessName -in @("cmd","conhost","powershell","pwsh","netsh","reg","OpenConsole","WindowsTerminal","wt")) {
        Write-Host ("  [{0,6}s] START {1} pid={2} parent={3} cmd={4}" -f [math]::Round($sw.Elapsed.TotalSeconds,2), $p.ProcessName, $p.Id, $parent, $cmd)
      }
    }
    $p.Dispose()
  }
  foreach ($w in [ProcInfo]::VisibleWindows()) {
    $hwnd = $w[0]
    if (-not $seenWin.ContainsKey($hwnd)) {
      $seenWin[$hwnd] = @{ pid = [int]$w[1]; class = $w[2]; title = $w[3]; first = $sw.Elapsed.TotalSeconds; last = $sw.Elapsed.TotalSeconds }
      $row = @{ kind = "window_show"; hwnd = $hwnd; pid = [int]$w[1]; class = $w[2]; title = $w[3] }
      Log $row; [void]$events.Add($row)
      if ($w[2] -match "Console|Cascadia|Terminal") {
        Write-Host ("  [{0,6}s] WINDOW {1} pid={2} title='{3}'" -f [math]::Round($sw.Elapsed.TotalSeconds,2), $w[2], $w[1], $w[3])
      }
    } else { $seenWin[$hwnd].last = $sw.Elapsed.TotalSeconds }
  }
  Start-Sleep -Milliseconds 10
}

# Summarise: console-looking processes whose ancestry reaches the Stash PID,
# and console windows seen during the recording.
$byPid = @{}
foreach ($e in $events) { if ($e.kind -eq "process_start") { $byPid[[int]$e.pid] = $e } }
function Ancestry($pid_) {
  $chain = @(); $cur = $pid_; $guard = 0
  while ($cur -gt 0 -and $byPid.ContainsKey($cur) -and $guard -lt 20) {
    $e = $byPid[$cur]; $chain += "$($e.name)($cur)"
    $cur = [int]$e.parentPid; $guard++
    if ($cur -eq $stash.Id) { $chain += "stash($cur)"; break }
  }
  $chain -join " <- "
}

$lines = @("Stash launch record", "Exe: $ExePath  PID: $($stash.Id)", "Recorded: $((Get-Date).ToString('o'))  for $Seconds seconds, out: $OutDir", "")
$lines += "== Console-ish processes started during launch =="
$hits = $events | Where-Object { $_.kind -eq "process_start" -and $_.name -in @("cmd","conhost","powershell","pwsh","netsh","reg","OpenConsole","WindowsTerminal","wt","bash","wsl") }
if (-not $hits) { $lines += "(none)" }
foreach ($h in $hits) { $lines += ("t={0}s {1} pid={2} parent={3} cmd={4} ancestry: {5}" -f $h.t, $h.name, $h.pid, $h.parentPid, $h.cmd, (Ancestry $h.pid)) }
$lines += ""
$lines += "== All processes started during launch =="
foreach ($e in ($events | Where-Object kind -eq "process_start")) { $lines += ("t={0}s {1} pid={2} parent={3}" -f $e.t, $e.name, $e.pid, $e.parentPid) }
$lines += ""
$lines += "== Console windows shown during launch =="
$any = $false
foreach ($k in $seenWin.Keys) {
  $w = $seenWin[$k]
  if (-not $w.baseline -and $w.class -match "Console|Cascadia|Terminal") {
    $any = $true
    $owner = if ($byPid.ContainsKey($w.pid)) { $byPid[$w.pid].name } else { "?" }
    $lines += ("hwnd={0} pid={1} ({2}) class={3} title='{4}' visible {5}s..{6}s ({7}s)" -f $k, $w.pid, $owner, $w.class, $w.title, [math]::Round($w.first,2), [math]::Round($w.last,2), [math]::Round($w.last - $w.first,2))
  }
}
if (-not $any) { $lines += "(none)" }
$lines -join "`n" | Set-Content -Path $summaryPath -Encoding UTF8
Write-Host "`nDone. Summary: $summaryPath"
Get-Content $summaryPath
