# oldeck's icon in the notification area: shows it is running, where, and opens the QR page.
param([int]$Owner, [string]$Tip, [string]$Pair, [string]$Edit, [string]$OpenQr, [string]$OpenEdit, [string]$Quit)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

# the app icon's four squares: cyan, orange, purple, grey
$bmp = New-Object System.Drawing.Bitmap 32, 32
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
foreach ($s in @(@(1, 1, '#22d3ee'), @(17, 1, '#f5a742'), @(1, 17, '#6c5ce7'), @(17, 17, '#5a5866'))) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $x = $s[0]; $y = $s[1]; $d = 7
  $p.AddArc($x, $y, $d, $d, 180, 90); $p.AddArc($x + 14 - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + 14 - $d, $y + 14 - $d, $d, $d, 0, 90); $p.AddArc($x, $y + 14 - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($s[2]))), $p)
}

$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
$tray.Text = $Tip.Substring(0, [Math]::Min(63, $Tip.Length)) # Windows refuses a longer tooltip
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$head = $menu.Items.Add($Tip); $head.Enabled = $false
$menu.Items.Add($OpenQr).add_Click({ Start-Process $Pair }) | Out-Null
$menu.Items.Add($OpenEdit).add_Click({ Start-Process $Edit }) | Out-Null
$menu.Items.Add('-') | Out-Null
$menu.Items.Add($Quit).add_Click({ Stop-Process -Id $Owner -Force -ErrorAction SilentlyContinue }) | Out-Null
$tray.ContextMenuStrip = $menu
$tray.add_MouseClick({ if ($_.Button -eq 'Left') { Start-Process $Pair } })
$tray.Visible = $true

# leaves with the agent, however it ended
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 2000
$timer.add_Tick({ if (-not (Get-Process -Id $Owner -ErrorAction SilentlyContinue)) { [System.Windows.Forms.Application]::Exit() } })
$timer.Start()
try { [System.Windows.Forms.Application]::Run() } finally { $tray.Visible = $false; $tray.Dispose() }
