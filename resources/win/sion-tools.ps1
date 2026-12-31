# Herramientas de Windows para S.I.O.N. (sin instalar nada: todo viene con Windows 10/11).
# Entrada: variable de entorno SION_ARGS (JSON con "op"). Salida: JSON en una línea.
#   pdf      → texto de un PDF (cada página se dibuja y se lee con el OCR de Windows, sin Internet)
#   ocr      → texto de una imagen
#   radio    → encender/apagar wifi o bluetooth
#   brillo   → brillo de la pantalla del portátil (WMI)
#   bateria  → % y si está cargando
$ErrorActionPreference = 'Stop'
$a = $env:SION_ARGS | ConvertFrom-Json
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$ext = [System.WindowsRuntimeSystemExtensions].GetMethods()
$asTaskOp = ($ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$asTaskAct = ($ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Wait-Op($op, [Type]$t) { $task = $asTaskOp.MakeGenericMethod($t).Invoke($null, @($op)); [void]$task.Wait(-1); $task.Result }
function Wait-Act($op) { $task = $asTaskAct.Invoke($null, @($op)); [void]$task.Wait(-1) }
function Out-Json($o) { $o | ConvertTo-Json -Compress -Depth 4 }

function Get-Ocr() {
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
  $e = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if ($null -eq $e) { throw 'El lector de texto de Windows (OCR) no está disponible en este idioma.' }
  $e
}
function Read-Bitmap($stream) {
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
  $dec = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  Wait-Op ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
}
function Get-File([string]$p) {
  $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
  Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($p)) ([Windows.Storage.StorageFile])
}

switch ($a.op) {
  'pdf' {
    $null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
    $pdf = Wait-Op ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync((Get-File $a.path))) ([Windows.Data.Pdf.PdfDocument])
    $ocr = Get-Ocr
    $n = [Math]::Min([int]$pdf.PageCount, [int]$a.max)
    $pages = @()
    for ($i = 0; $i -lt $n; $i++) {
      $page = $pdf.GetPage($i)
      $st = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
      $opt = New-Object Windows.Data.Pdf.PdfPageRenderOptions
      $opt.DestinationWidth = 1700
      Wait-Act ($page.RenderToStreamAsync($st, $opt))
      $res = Wait-Op ($ocr.RecognizeAsync((Read-Bitmap $st))) ([Windows.Media.Ocr.OcrResult])
      $pages += (($res.Lines | ForEach-Object { $_.Text }) -join "`n")
      $page.Dispose()
    }
    Out-Json @{ ok = $true; pages = [int]$pdf.PageCount; read = $n; text = ($pages -join "`n`n") }
  }
  'ocr' {
    $st = Wait-Op ((Get-File $a.path).OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    $res = Wait-Op ((Get-Ocr).RecognizeAsync((Read-Bitmap $st))) ([Windows.Media.Ocr.OcrResult])
    Out-Json @{ ok = $true; text = (($res.Lines | ForEach-Object { $_.Text }) -join "`n") }
  }
  'radio' {
    $null = [Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime]
    $acc = Wait-Op ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])
    if ($acc -ne 'Allowed') { Out-Json @{ ok = $false; error = "Windows no deja cambiarlo ($acc)." }; break }
    $all = Wait-Op ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
    $r = $all | Where-Object { $_.Kind -eq $a.kind } | Select-Object -First 1
    if ($null -eq $r) { Out-Json @{ ok = $false; error = 'no-hay' }; break }
    $st = Wait-Op ($r.SetStateAsync($a.state)) ([Windows.Devices.Radios.RadioAccessStatus])
    Out-Json @{ ok = ($st -eq 'Allowed'); error = "$st" }
  }
  'brillo' {
    $m = Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue
    if ($null -eq $m) { Out-Json @{ ok = $false; error = 'no-hay' }; break }
    $m | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{ Timeout = 0; Brightness = [byte]$a.value } | Out-Null
    Out-Json @{ ok = $true }
  }
  'bateria' {
    $b = Get-CimInstance Win32_Battery | Select-Object -First 1
    if ($null -eq $b) { Out-Json @{ ok = $false; error = 'no-hay' }; break }
    Out-Json @{ ok = $true; pct = [int]$b.EstimatedChargeRemaining; charging = ($b.BatteryStatus -eq 2 -or $b.BatteryStatus -ge 6) }
  }
}
