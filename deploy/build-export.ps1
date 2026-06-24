# =============================================================================
# BUILD + EXPORT — dijalankan di LAPTOP (Windows + Docker Desktop)
#
# Build image di laptop (resource besar), export jadi 1 file .tar langsung ke
# share NAS. NAS tinggal load + up (nol kompilasi → tidak hang).
#
# Pakai:
#   cd C:\Workspace\BogorCCTV\chatbot-whatsapp
#   .\deploy\build-export.ps1
#
# Prasyarat:
#   - Docker Desktop running, target platform linux/amd64 (default Win/Intel = NAS x86_64).
#   - .env di laptop sudah berisi nilai PRODUCTION yang benar.
#   - Drive Z: ter-mount ke /volume1/DEV_Environment/chatbot-whatsapp di NAS (SMB).
# =============================================================================

$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Compose     = Join-Path $ProjectRoot 'docker-compose.prod.yml'
$ImageDir    = 'Z:\chatbot-whatsapp\deploy\images'
$AppTar      = Join-Path $ImageDir 'wabot-app.tar'
$PgTar       = Join-Path $ImageDir 'postgres-16-alpine.tar'

Write-Host "==> Build image app di laptop (linux/amd64)..." -ForegroundColor Cyan
docker compose -f $Compose build app
if ($LASTEXITCODE -ne 0) { throw "Build gagal — perbaiki dulu sebelum export." }

Write-Host "==> Pastikan folder image di NAS ada..." -ForegroundColor Cyan
if (-not (Test-Path $ImageDir)) { New-Item -ItemType Directory -Force -Path $ImageDir | Out-Null }

Write-Host "==> Export image app ke $AppTar ..." -ForegroundColor Cyan
docker save wabot-app:latest -o $AppTar
if ($LASTEXITCODE -ne 0) { throw "docker save gagal." }

# Postgres image statis — export SEKALI saja. Build berikutnya skip,
# jadi yang ditransfer ke NAS cuma image app.
if (-not (Test-Path $PgTar)) {
  Write-Host "==> Export postgres:16-alpine ke $PgTar (sekali saja)..." -ForegroundColor Cyan
  docker save postgres:16-alpine -o $PgTar
  if ($LASTEXITCODE -ne 0) { throw "docker save postgres gagal." }
} else {
  Write-Host "==> postgres tar sudah ada di NAS, skip." -ForegroundColor DarkGray
}

$sizeMB = [math]::Round((Get-Item $AppTar).Length / 1MB, 1)
Write-Host "==> Selesai. Image app tersimpan: $AppTar ($sizeMB MB)" -ForegroundColor Green
Write-Host ""
Write-Host "Langkah berikutnya — di NAS (ssh):" -ForegroundColor Yellow
Write-Host "  cd /volume1/DEV_Environment/chatbot-whatsapp && sudo ./deploy/deploy.sh"
