# Starts the local GPT-SoVITS server for Dr. Bonez's voice and warms it up with one line.
#   powershell -File dr-bonez/scripts/start-voice.ps1 [-GptSovits C:\path\to\GPT-SoVITS] [-Port 9880]
# Leave this window open while you play. The app falls back to the browser voice when it is closed.
param(
  [string]$GptSovits = "$env:USERPROFILE\Downloads\GPT-SoVITS",
  [int]$Port = 9880,
  [string]$Config = "GPT_SoVITS/configs/tts_infer.yaml"
)
$ErrorActionPreference = "Stop"
$ref = Join-Path $PSScriptRoot "..\objects\dr-bonez\voice\ref.wav" | Resolve-Path
$refText = (Get-Content (Join-Path $PSScriptRoot "..\objects\dr-bonez\voice\ref.txt") -Raw).Trim()
$py = @("$GptSovits\.venv\Scripts\python.exe", "$env:USERPROFILE\miniconda3\envs\gptsovits\python.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $py) { throw "No Python found for GPT-SoVITS in $GptSovits\.venv or the 'gptsovits' conda env." }

$env:PYTHONUTF8 = "1"
$env:KMP_DUPLICATE_LIB_OK = "TRUE"
Write-Host "Starting GPT-SoVITS on http://127.0.0.1:$Port ..."
$server = Start-Process -FilePath $py -ArgumentList @("api_v2.py", "-a", "127.0.0.1", "-p", "$Port", "-c", $Config) -WorkingDirectory $GptSovits -NoNewWindow -PassThru

# wait for the port, then synthesize one line so the first real reply is not the slow one
$body = @{ text = "Boo! Hehehe, welcome to my haunted classroom."; text_lang = "en"; ref_audio_path = "$ref"; prompt_text = $refText; prompt_lang = "en"; media_type = "wav" } | ConvertTo-Json
for ($i = 0; $i -lt 120; $i++) {
  Start-Sleep -Seconds 2
  if ($server.HasExited) { throw "GPT-SoVITS exited (code $($server.ExitCode))." }
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/tts" -Method Post -ContentType "application/json" -Body $body -UseBasicParsing -TimeoutSec 120
    Write-Host "Voice ready ($([math]::Round($r.RawContentLength / 1024)) KB warm-up clip). Keep this window open."
    break
  } catch [System.Net.WebException] {
    if ($_.Exception.Response) { throw "GPT-SoVITS answered with an error: $($_.ErrorDetails.Message)" }
  }
}
Wait-Process -Id $server.Id
