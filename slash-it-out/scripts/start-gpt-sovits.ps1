param(
  [string]$BindHost = "127.0.0.1",
  [int]$Port = 9880
)
$ErrorActionPreference = "Stop"
$gsvRoot = "C:\Users\User\Downloads\GPT-SoVITS"
$py = Join-Path $gsvRoot ".venv\Scripts\python.exe"
$cfg = Join-Path $PSScriptRoot "tts_infer_v2.yaml"
if (!(Test-Path $py)) { throw "GPT-SoVITS venv not found at $py" }
$env:PYTHONUTF8 = "1"
Push-Location $gsvRoot
try {
  & $py api_v2.py -a $BindHost -p $Port -c $cfg
} finally {
  Pop-Location
}
