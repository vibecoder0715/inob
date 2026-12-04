param(
  [string]$BindHost = "127.0.0.1",
  [int]$Port = 9880,
  [switch]$IncludeViper,
  [int]$ViperPort = 9881,
  [string]$GsvRoot = "C:\Users\User\Downloads\GPT-SoVITS"
)
$ErrorActionPreference = "Stop"

$py = Join-Path $GsvRoot ".venv\Scripts\python.exe"
if (!(Test-Path $py)) {
  $py = "C:\Users\User\miniconda3\envs\gptsovits\python.exe"
}
if (!(Test-Path $py)) { throw "GPT-SoVITS Python not found in $GsvRoot\.venv or miniconda3\envs\gptsovits" }

$lavarsCfg = Join-Path $GsvRoot "voices\lavars\tts_infer.yaml"
$cfg = if (Test-Path $lavarsCfg) { "voices/lavars/tts_infer.yaml" } else { Join-Path $PSScriptRoot "tts_infer_v2.yaml" }

$ffmpegDir = "C:\Users\User\Downloads\HuTaoo\models\ffmpeg\ffmpeg-master-latest-win64-gpl-shared\bin"
if (Test-Path $ffmpegDir) {
  $env:PATH = "$ffmpegDir;$env:PATH"
}
$env:PYTHONUTF8 = "1"
$env:KMP_DUPLICATE_LIB_OK = "TRUE"
$env:HF_HUB_DISABLE_SYMLINKS_WARNING = "1"
$env:PYTHONPATH = "$GsvRoot;$GsvRoot\GPT_SoVITS"

$viperProc = $null
Push-Location $GsvRoot
try {
  $viperCfg = Join-Path $GsvRoot "voices\viper\tts_infer.yaml"
  if ($IncludeViper -and (Test-Path $viperCfg)) {
    Write-Host "[GPT-SoVITS] Launching optional Viper voice server on ${BindHost}:${ViperPort}..."
    $viperProc = Start-Process -FilePath $py -ArgumentList @("api_v2.py", "-a", $BindHost, "-p", "$ViperPort", "-c", "voices/viper/tts_infer.yaml") -WorkingDirectory $GsvRoot -PassThru -WindowStyle Hidden
  }
  Write-Host "[GPT-SoVITS] Starting primary Lavars/legends voice server on ${BindHost}:${Port} ($cfg)..."
  & $py api_v2.py -a $BindHost -p $Port -c $cfg
} finally {
  if ($null -ne $viperProc -and !$viperProc.HasExited) {
    Stop-Process -Id $viperProc.Id -Force -ErrorAction SilentlyContinue
  }
  Pop-Location
}
