# Avanzo - icona nella tray di Windows: sull'icona la % della sessione 5h, clic = popup con il riepilogo.
# Legge /api del server locale (porta 8766); niente dipendenze. Avvio: avvia-tray.bat
param([int]$Port = 8766, [switch]$Mostra) # -Mostra: apre subito il popup (prove)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$null = [Windows.Forms.Application]::EnableVisualStyles()
$mutex = New-Object Threading.Mutex($false, 'Local\AvanzoTray')
if (-not $mutex.WaitOne(0)) { exit } # una sola istanza

$url = "http://127.0.0.1:$Port"
$script:d = $null
function Ora($s) { ([DateTimeOffset]::Parse($s)).LocalDateTime.ToString('ddd HH:mm', [Globalization.CultureInfo]::CurrentCulture) }
function Colore($p) { if ($p -ge 90) { [Drawing.Color]::FromArgb(239, 68, 68) } elseif ($p -ge 70) { [Drawing.Color]::FromArgb(245, 158, 11) } else { [Drawing.Color]::FromArgb(34, 197, 94) } }
function Fmt($n) { if ($n -ge 1e6) { '{0:N1} M' -f ($n / 1e6) } elseif ($n -ge 1e3) { '{0:N0} k' -f ($n / 1e3) } else { "$n" } }

function Icona($txt, $col) {
  $bmp = New-Object Drawing.Bitmap 32, 32
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.FillEllipse((New-Object Drawing.SolidBrush $col), 0, 0, 31, 31)
  $f = New-Object Drawing.Font 'Segoe UI', $(if ($txt.Length -gt 2) { 11 } else { 15 }), ([Drawing.FontStyle]::Bold), 'Pixel'
  $sf = New-Object Drawing.StringFormat; $sf.Alignment = 'Center'; $sf.LineAlignment = 'Center'
  $g.DrawString($txt, $f, [Drawing.Brushes]::White, (New-Object Drawing.RectangleF 0, 1, 32, 32), $sf)
  $h = $bmp.GetHicon(); $ico = [Drawing.Icon]::FromHandle($h).Clone(); $g.Dispose(); $bmp.Dispose(); $ico
}

$ni = New-Object Windows.Forms.NotifyIcon
$ni.Visible = $true
$menu = New-Object Windows.Forms.ContextMenuStrip
$null = $menu.Items.Add('Apri dashboard', $null, { Start-Process $url })
# Avvio al login: voce per-utente in HKCU\...\Run (niente admin), la spunta rispecchia il registro.
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$auto = $menu.Items.Add('Avvia con Windows')
$auto.Checked = $null -ne (Get-ItemProperty $run -Name Avanzo -ErrorAction SilentlyContinue)
$auto.Add_Click({
  if ($this.Checked) { Remove-ItemProperty $run -Name Avanzo }
  else { Set-ItemProperty $run -Name Avanzo -Value ('powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}" -Port {1}' -f $PSCommandPath, $Port) }
  $this.Checked = -not $this.Checked
})
$null = $menu.Items.Add('Esci', $null, { $ni.Visible = $false; [Windows.Forms.Application]::Exit() })
$ni.ContextMenuStrip = $menu

# Server spento: lo avvia la tray. Se la porta e' gia' occupata il nuovo processo esce da solo.
function AvviaServer {
  $cli = Join-Path $PSScriptRoot '..\dist\cli.js'
  try { Start-Process node -ArgumentList "`"$cli`" serve --detach --no-browser --port $Port" -WindowStyle Hidden } catch {} # Node assente: resta '?'
}

function Aggiorna {
  try { $script:d = Invoke-RestMethod "$url/api" -TimeoutSec 5 } catch { $script:d = $null; AvviaServer }
  $s = if ($d) { $d.sessione } else { $null }; $w = if ($d) { $d.settimana } else { $null }
  $old = $ni.Icon
  if ($s) { $ni.Icon = Icona ([string][int]$s.pct) (Colore $s.pct) } else { $ni.Icon = Icona '?' ([Drawing.Color]::Gray) }
  if ($old) { $old.Dispose() }
  $t = if (-not $d) { 'Avanzo: server spento' } else { 'Sessione {0}% - Settimana {1}%' -f $(if ($s) { [int]$s.pct } else { '-' }), $(if ($w) { [int]$w.pct } else { '-' }) }
  $ni.Text = $t
}

$script:fonts = New-Object Drawing.Text.PrivateFontCollection
$baloo = Join-Path $PSScriptRoot '..\brand\font\Baloo2-Bold.ttf'
if (Test-Path $baloo) { $fonts.AddFontFile($baloo) }
function Ms($s) { ([DateTimeOffset]::Parse($s)).ToUnixTimeMilliseconds() }

function Tondo($x, $y, $w, $h, $r) {
  $p = New-Object Drawing.Drawing2D.GraphicsPath; $k = 2 * $r
  $p.AddArc($x, $y, $k, $k, 180, 90); $p.AddArc($x + $w - $k, $y, $k, $k, 270, 90)
  $p.AddArc($x + $w - $k, $y + $h - $k, $k, $k, 0, 90); $p.AddArc($x, $y + $h - $k, $k, $k, 90, 90); $p.CloseFigure(); $p
}

# Marchio (stessa geometria di brand/icone/avanzo-favicon.svg, viewBox 64) disegnato a $px pixel.
function PaintLogo($g, $px) {
  $g.SmoothingMode = 'AntiAlias'; $g.ScaleTransform($px / 64, $px / 64)
  $p = New-Object Drawing.Drawing2D.GraphicsPath
  $p.AddBezier(2, 21, 2, 12.5, 7, 8, 14.5, 8); $p.AddBezier(14.5, 8, 22.5, 8, 25.5, 17, 34.5, 17)
  $p.AddBezier(34.5, 17, 41.5, 17, 43.5, 12.5, 50, 12.5); $p.AddBezier(50, 12.5, 57, 12.5, 62, 17, 62, 24)
  $p.AddLine(62, 24, 62, 45); $p.AddArc(36, 32, 26, 26, 0, 90); $p.AddArc(2, 32, 26, 26, 90, 90); $p.CloseFigure()
  $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(255, 106, 31))), $p)
  $ink = [Drawing.Color]::FromArgb(18, 18, 20)
  $pen = New-Object Drawing.Pen $ink, 7.5; $pen.StartCap = 'Round'; $pen.EndCap = 'Round'; $pen.LineJoin = 'Round'
  $g.DrawLines($pen, [Drawing.PointF[]]@((New-Object Drawing.PointF 16, 25.5), (New-Object Drawing.PointF 29, 36.5), (New-Object Drawing.PointF 16, 47.5)))
  $g.FillPath((New-Object Drawing.SolidBrush $ink), (Tondo 35 43.75 18 7.5 3.75))
}

# Barra a pallini (tacche arrotondate ~16px come in dashboard) + lineetta verticale dove saresti a orologio.
function PaintBarra($g, $w, $pct, $col, $at) {
  $g.SmoothingMode = 'AntiAlias'
  $n = [Math]::Max(8, [int][Math]::Round($w / 16)); $sw = $w / $n; $fw = $w * [Math]::Min($pct, 100) / 100
  $grey = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(63, 63, 70)); $on = New-Object Drawing.SolidBrush $col
  for ($i = 0; $i -lt $n; $i++) {
    $x = $i * $sw; $path = Tondo $x 3 ($sw * 0.8) 8 3
    $g.FillPath($grey, $path)
    if ($fw -gt $x) { $g.SetClip($path); $g.FillRectangle($on, $x, 0, [Math]::Min($fw - $x, $sw), 14); $g.ResetClip() }
  }
  if ($null -ne $at) {
    $x = $w * [Math]::Max(0, [Math]::Min(100, $at)) / 100
    $g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(24, 24, 27))), $x - 2, 0, 4, 14)
    $g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(212, 212, 216))), $x - 1, 0, 2, 14)
  }
}

# Grafico del ritmo di consumo di oggi (punti/ora) contro il budget orario, come in dashboard.
function PaintRitmo($g, $w, $h, $c) {
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'ClearTypeGridFit'
  $dim = [Drawing.Color]::FromArgb(161, 161, 170); $f = New-Object Drawing.Font 'Segoe UI', 7.5
  $pts = $c.pts
  if ($pts.Count -lt 2) { $g.DrawString('nessun dato oggi', $f, (New-Object Drawing.SolidBrush $dim), 4, 30); return }
  $top = 4; $ph = $h - 18; $span = [double]($c.x1 - $c.x0)
  $fx = { param($t) ($t - $c.x0) / $span * $w }
  $ymax = [Math]::Max($c.budget * 1.6, ($pts | ForEach-Object { $_[1] } | Measure-Object -Maximum).Maximum * 1.15)
  $fy = { param($v) $top + $ph * (1 - $v / $ymax) }
  foreach ($b in $c.bands) { $x = & $fx $b[0]; $g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(14, 255, 255, 255))), [single]$x, 0, [single]((& $fx $b[1]) - $x), [single]($ph + $top)) }
  # asse ore (ogni 2 ore)
  $d0 = [DateTimeOffset]::FromUnixTimeMilliseconds($c.x0).LocalDateTime.Date
  for ($hh = 0; $hh -le 48; $hh += 2) {
    $t = [DateTimeOffset]$d0.AddHours($hh); $tm = $t.ToUnixTimeMilliseconds()
    if ($tm -le $c.x0 -or $tm -ge $c.x1) { continue }
    $g.DrawString($t.ToString('HH:mm'), $f, (New-Object Drawing.SolidBrush $dim), [single]((& $fx $tm) - 14), [single]($top + $ph + 2))
  }
  $poly = New-Object 'Collections.Generic.List[Drawing.PointF]'
  foreach ($p in $pts) { $poly.Add((New-Object Drawing.PointF ([single](& $fx $p[0])), ([single](& $fy $p[1])))) }
  $base = $top + $ph; $area = New-Object 'Collections.Generic.List[Drawing.PointF]'; $area.AddRange($poly)
  $area.Add((New-Object Drawing.PointF $poly[$poly.Count - 1].X, $base)); $area.Add((New-Object Drawing.PointF $poly[0].X, $base))
  $yb = [single](& $fy $c.budget)
  $orange = [Drawing.Color]::FromArgb(255, 106, 31); $amber = [Drawing.Color]::FromArgb(245, 158, 11)
  foreach ($zona in @(@(0, $yb, $amber), @($yb, $h, $orange))) { # sopra il budget in ambra, sotto in arancio
    $g.SetClip((New-Object Drawing.RectangleF 0, $zona[0], $w, ($zona[1] - $zona[0])))
    $g.FillPolygon((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(60, $zona[2]))), $area.ToArray())
    $g.DrawLines((New-Object Drawing.Pen $zona[2], 1.8), $poly.ToArray()); $g.ResetClip()
  }
  $pen = New-Object Drawing.Pen $dim, 1; $pen.DashStyle = 'Dash'; $g.DrawLine($pen, 0, $yb, $w, $yb)
  $g.DrawString(('budget {0:N1}' -f $c.budget), $f, (New-Object Drawing.SolidBrush $dim), [single]($w - 60), [single]($yb - 14))
  $l = $poly[$poly.Count - 1]; $g.FillEllipse((New-Object Drawing.SolidBrush ([Drawing.Color]::White)), $l.X - 3, $l.Y - 3, 6, 6)
}

function Popup {
  $bg = [Drawing.Color]::FromArgb(24, 24, 27); $fg = [Drawing.Color]::FromArgb(244, 244, 245); $dim = [Drawing.Color]::FromArgb(161, 161, 170)
  $f = New-Object Windows.Forms.Form
  $f.FormBorderStyle = 'None'; $f.StartPosition = 'Manual'; $f.ShowInTaskbar = $false; $f.TopMost = $true
  $f.BackColor = $bg; $f.ForeColor = $fg; $f.Font = New-Object Drawing.Font 'Segoe UI', 9
  $f.Add_Deactivate({ $this.Close() })
  $f.Add_Paint({ $_.Graphics.DrawRectangle((New-Object Drawing.Pen ([Drawing.Color]::FromArgb(63, 63, 70))), 0, 0, $this.Width - 1, $this.Height - 1) })
  $script:y = 12
  $riga = {
    param($txt, $col, $size, $style, $hh)
    $l = New-Object Windows.Forms.Label
    $l.Text = $txt; $l.ForeColor = $col; $l.AutoSize = $false; $l.Location = New-Object Drawing.Point 16, $script:y; $l.Size = New-Object Drawing.Size 288, $hh
    $l.Font = New-Object Drawing.Font 'Segoe UI', $size, ([Drawing.FontStyle]$style)
    $f.Controls.Add($l)
  }
  $custom = { # pannello disegnato a mano: i dati stanno in Tag, il gestore non vede le variabili locali
    param($h, $tag, $paint, $wd = 288)
    $p = New-Object Windows.Forms.Panel
    $p.Location = New-Object Drawing.Point 16, $script:y; $p.Size = New-Object Drawing.Size $wd, $h; $p.Tag = $tag
    $p.GetType().GetProperty('DoubleBuffered', [Reflection.BindingFlags]'NonPublic,Instance').SetValue($p, $true)
    $p.Add_Paint($paint); $f.Controls.Add($p)
  }
  # intestazione: marchio + nome
  & $custom 28 $null { PaintLogo $_.Graphics 26 } 28
  $nome = New-Object Windows.Forms.Label
  $nome.Text = 'Avanzo'; $nome.ForeColor = $fg; $nome.AutoSize = $false; $nome.Location = New-Object Drawing.Point 48, 9; $nome.Size = New-Object Drawing.Size 200, 32
  $nome.Font = if ($fonts.Families.Count) { New-Object Drawing.Font $fonts.Families[0], 15 } else { New-Object Drawing.Font 'Segoe UI', 14, ([Drawing.FontStyle]::Bold) }
  $f.Controls.Add($nome); $script:y += 40

  if (-not $d) {
    & $riga 'Server Avanzo non raggiungibile.' $fg 10 'Bold' 22; $script:y += 26
    & $riga 'Avvio in corso, riprova tra poco.' $dim 9 'Regular' 20; $script:y += 28
  } else {
    foreach ($x in @(@('Sessione 5 ore', $d.sessione, 'al_reset', 18e6), @('Settimana', $d.settimana, 'previsto_al_reset', 6048e5))) {
      $m = $x[1]; if (-not $m) { continue }
      & $riga $x[0] $dim 9 'Regular' 18; $script:y += 18
      & $riga ('{0}%' -f [int]$m.pct) (Colore $m.pct) 20 'Bold' 36; $script:y += 38
      $at = 100 - ((Ms $m.reset) - [DateTimeOffset]::Now.ToUnixTimeMilliseconds()) / $x[3] * 100
      & $custom 14 @{ pct = $m.pct; col = (Colore $m.pct); at = $at } { PaintBarra $_.Graphics $this.Width $this.Tag.pct $this.Tag.col $this.Tag.at }; $script:y += 18
      $prev = [int]$m.($x[2]); $fine = if ($m.esaurito_il) { 'finisce ' + (Ora $m.esaurito_il) } else { "previsto $prev% al reset" }
      & $riga ("reset {0}  -  {1}" -f (Ora $m.reset), $fine) $dim 8.5 'Regular' 18; $script:y += 28
    }
    # ritmo di consumo di oggi
    $w = $d.settimana
    if ($w -and $w.consumo) {
      $m0 = ([DateTimeOffset][DateTime]::Today).ToUnixTimeMilliseconds(); $now = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
      $fasce = @($d.config.fasce | ForEach-Object { $a = $_[0] -split ':'; $b = $_[1] -split ':'; , @(($m0 + ([int]$a[0] * 60 + [int]$a[1]) * 60000), ($m0 + ([int]$b[0] * 60 + [int]$b[1]) * 60000)) })
      $pts = @($w.consumo | ForEach-Object { , @((Ms $_[0]), [double]$_[1]) } | Where-Object { $_[0] -ge $m0 })
      $primo = $pts | Where-Object { $_[1] -gt 0 } | Select-Object -First 1
      $x0 = [Math]::Min($(if ($primo) { $primo[0] } else { $now }), $fasce[0][0]) - 1800000; $x1 = [Math]::Max($now, $fasce[-1][1]) + 1800000
      $cur = if ($pts.Count) { $pts[-1][1] } else { 0 }
      & $riga ('Ritmo di consumo oggi - ora {0:N1} pt/h' -f $cur) $dim 9 'Regular' 18; $script:y += 20
      & $custom 92 @{ pts = $pts; budget = [double]$w.budget_ora; x0 = $x0; x1 = $x1; bands = $fasce } { PaintRitmo $_.Graphics $this.Width $this.Height $this.Tag }; $script:y += 98
    }
    if ($d.token.oggi) { & $riga ('Token oggi: ' + (Fmt $d.token.oggi.totale) + '   settimana: ' + (Fmt $d.token.settimana.totale)) $dim 8.5 'Regular' 18; $script:y += 24 }
  }
  $b = New-Object Windows.Forms.Button
  $b.Text = 'Apri dashboard'; $b.FlatStyle = 'Flat'; $b.FlatAppearance.BorderColor = [Drawing.Color]::FromArgb(63, 63, 70)
  $b.Location = New-Object Drawing.Point 16, $script:y; $b.Size = New-Object Drawing.Size 288, 28
  $b.Add_Click({ Start-Process $url; $this.FindForm().Close() })
  $f.Controls.Add($b)
  $f.Size = New-Object Drawing.Size 320, ($script:y + 44)
  $wa = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  $f.Location = New-Object Drawing.Point ($wa.Right - 332), ($wa.Bottom - $f.Height - 12)
  $f.Show(); $f.Activate()
}

$ni.Add_MouseClick({ if ($_.Button -eq 'Left') { Aggiorna; Popup } })
$timer = New-Object Windows.Forms.Timer
$timer.Interval = 30000
$timer.Add_Tick({ Aggiorna })
$timer.Start()
Aggiorna
if ($Mostra) { Popup }
[Windows.Forms.Application]::Run()
