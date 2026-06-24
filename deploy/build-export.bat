@echo off
REM ============================================================================
REM BUILD + EXPORT - dijalankan di LAPTOP (Windows + Docker Desktop)
REM
REM Build image app di laptop, export jadi 1 file .tar langsung ke share NAS.
REM NAS tinggal load + up (nol kompilasi).
REM
REM Pakai: double-click file ini, atau:
REM   cd C:\Workspace\BogorCCTV\chatbot-whatsapp
REM   deploy\build-export.bat
REM
REM Prasyarat:
REM   - Docker Desktop running (target linux/amd64 = NAS x86_64).
REM   - .env di laptop berisi nilai PRODUCTION yang benar.
REM   - Drive Z: ter-mount ke /volume1/DEV_Environment/chatbot-whatsapp (SMB).
REM ============================================================================
setlocal

REM Folder root project = parent dari folder script (deploy\)
set "PROJECT_ROOT=%~dp0.."
set "COMPOSE=%PROJECT_ROOT%\docker-compose.prod.yml"
REM Root project di NAS (via SMB). Ubah kalau drive/letak share beda.
set "NAS_ROOT=Z:\chatbot-whatsapp"
set "IMAGE_DIR=%NAS_ROOT%\deploy\images"
set "APP_TAR=%IMAGE_DIR%\wabot-app.tar"
set "PG_TAR=%IMAGE_DIR%\postgres-16-alpine.tar"

echo ==^> Build image app di laptop (linux/amd64)...
docker compose -f "%COMPOSE%" build app
if errorlevel 1 (
  echo BUILD GAGAL - perbaiki dulu sebelum export.
  pause
  exit /b 1
)

echo ==^> Pastikan folder image di NAS ada...
if not exist "%IMAGE_DIR%" mkdir "%IMAGE_DIR%"

echo ==^> Export image app ke %APP_TAR% ...
docker save wabot-app:latest -o "%APP_TAR%"
if errorlevel 1 (
  echo docker save GAGAL.
  pause
  exit /b 1
)

REM Postgres image statis (tak pernah berubah) — export SEKALI saja.
REM Build berikutnya skip ini, jadi yang ditransfer ke NAS cuma image app.
if not exist "%PG_TAR%" (
  echo ==^> Export postgres:16-alpine ke %PG_TAR% (sekali saja) ...
  docker save postgres:16-alpine -o "%PG_TAR%"
  if errorlevel 1 (
    echo docker save postgres GAGAL.
    pause
    exit /b 1
  )
) else (
  echo ==^> postgres tar sudah ada di NAS, skip.
)

echo.
echo ==^> Salin compose + script + .env ke NAS (via %NAS_ROOT%)...
if not exist "%NAS_ROOT%\deploy" mkdir "%NAS_ROOT%\deploy"
copy /Y "%COMPOSE%" "%NAS_ROOT%\docker-compose.prod.yml" >nul
copy /Y "%PROJECT_ROOT%\deploy\deploy.sh" "%NAS_ROOT%\deploy\deploy.sh" >nul
if exist "%PROJECT_ROOT%\.env" (
  copy /Y "%PROJECT_ROOT%\.env" "%NAS_ROOT%\.env" >nul
  echo     .env production ikut disalin.
) else (
  echo     PERINGATAN: .env tidak ada - salin manual ke %NAS_ROOT%\.env
)

echo.
echo ==^> Selesai. Image app: %APP_TAR%
echo.
echo Langkah berikutnya - di NAS (ssh):
echo   cd /volume1/DEV_Environment/chatbot-whatsapp ^&^& sudo bash deploy/deploy.sh
echo.
pause
endlocal
