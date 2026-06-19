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
TAR="$PROJECT_ROOT/deploy/images/wabot-images.tar"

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
if [ ! -f "$TAR" ]; then
  echo "ERROR: $TAR tidak ada. Jalankan deploy/build-export.ps1 di laptop dulu." >&2
  exit 1
fi

echo "==> Load image dari $TAR ..."
docker load -i "$TAR"

echo "==> Up container (tanpa --build → NAS pakai image yang di-load)..."
$DC -f "$COMPOSE" up -d

echo "==> Bersihkan image lama tak terpakai (hemat disk)..."
docker image prune -f

echo "==> Status:"
$DC -f "$COMPOSE" ps

echo ""
echo "==> Selesai. Akses: http://192.168.1.11:2501"
echo "    Log:  $DC -f $COMPOSE logs -f --tail=50 app"
