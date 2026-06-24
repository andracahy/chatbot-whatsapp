#!/bin/bash
# =============================================================================
# DEPLOY — dijalankan di NAS Synology (192.168.1.11)
#
# NAS TIDAK build apa pun. Hanya load image hasil build laptop, lalu up.
# Beban CPU/RAM/disk minimal → tidak ada hang/crash saat deploy.
#
# Pakai:
#   ssh <user>@192.168.1.11
#   cd /volume1/DEV_Environment/chatbot-whatsapp
#   sudo ./deploy/deploy.sh
#
# Prasyarat pertama kali:
#   - File .env PRODUCTION sudah ada di project root NAS (JANGAN commit, salin manual).
#   - deploy/images/wabot-images.tar sudah ada (hasil build-export.ps1 di laptop).
# =============================================================================

set -euo pipefail

PROJECT_ROOT="/volume1/DEV_Environment/chatbot-whatsapp"
COMPOSE="$PROJECT_ROOT/docker-compose.prod.yml"
IMAGE_DIR="$PROJECT_ROOT/deploy/images"
APP_TAR="$IMAGE_DIR/wabot-app.tar"
PG_TAR="$IMAGE_DIR/postgres-16-alpine.tar"

# Synology: Container Manager baru pakai `docker compose` (v2), lama `docker-compose` (v1).
if docker compose version >/dev/null 2>&1; then
  DC="docker compose"
else
  DC="docker-compose"
fi

cd "$PROJECT_ROOT"

if [ ! -f "$PROJECT_ROOT/.env" ]; then
  echo "ERROR: $PROJECT_ROOT/.env tidak ada. Salin .env production ke NAS dulu." >&2
  exit 1
fi
if [ ! -f "$APP_TAR" ]; then
  echo "ERROR: $APP_TAR tidak ada. Jalankan deploy/build-export.bat di laptop dulu." >&2
  exit 1
fi

echo "==> Load image app dari $APP_TAR ..."
docker load -i "$APP_TAR"

# Postgres image statis — di-export sekali oleh build-export.bat. Load kalau
# tarnya ada dan image belum pernah di-load (idempotent: docker load aman diulang).
if [ -f "$PG_TAR" ]; then
  echo "==> Load image postgres dari $PG_TAR ..."
  docker load -i "$PG_TAR"
elif ! docker image inspect postgres:16-alpine >/dev/null 2>&1; then
  echo "ERROR: postgres:16-alpine belum ada dan $PG_TAR tidak ditemukan." >&2
  echo "       Jalankan build-export.bat sekali lagi untuk meng-export postgres tar." >&2
  exit 1
fi

echo "==> Up container (tanpa --build → NAS pakai image yang di-load)..."
$DC -f "$COMPOSE" up -d

echo "==> Bersihkan image lama tak terpakai (hemat disk)..."
docker image prune -f

echo "==> Status:"
$DC -f "$COMPOSE" ps

echo ""
echo "==> Selesai. Akses: http://192.168.1.11:2501"
echo "    Log:  $DC -f $COMPOSE logs -f --tail=50 app"
