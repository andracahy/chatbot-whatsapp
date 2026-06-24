#!/bin/sh
# Ekspor koleksi Mongo produksi (read-only) → JSON untuk migrasi ke Postgres.
# Jalankan di NAS. Butuh sudo (Synology). Output ke ./dump/ (folder skrip ini).
#
#   sh dump-mongo.sh
#
# Filter: chatlogs hanya 7 hari terakhir; accesscontrols hanya BLACKLIST.

set -e

MONGO_CT=chatbot-mongo-prod
DB=chatbot
USER=admin
PASS='ChatbotProd2024!'
DOCKER=/usr/local/bin/docker
OUT="$(cd "$(dirname "$0")" && pwd)/dump"
mkdir -p "$OUT"

# Cutoff 7 hari (ms epoch) untuk filter timestamp chatlogs.
CUTOFF_MS=$(( ($(date +%s) - 7*24*3600) * 1000 ))
echo "Cutoff chatlogs: ${CUTOFF_MS}ms (7 hari terakhir)"

dump() { # nama_koleksi  file  [query]
  echo "  ekspor $1 ..."
  if [ -n "$3" ]; then
    $DOCKER exec "$MONGO_CT" mongoexport -u "$USER" -p "$PASS" --authenticationDatabase admin \
      -d "$DB" -c "$1" --jsonArray --query "$3" 2>/dev/null > "$OUT/$2"
  else
    $DOCKER exec "$MONGO_CT" mongoexport -u "$USER" -p "$PASS" --authenticationDatabase admin \
      -d "$DB" -c "$1" --jsonArray 2>/dev/null > "$OUT/$2"
  fi
  echo "    -> $OUT/$2 ($(grep -o '_id' "$OUT/$2" | wc -l) dok)"
}

dump bots            bots.json
dump conversations   conversations.json
dump chatlogs        chatlogs.json        "{\"timestamp\":{\"\$gte\":{\"\$date\":{\"\$numberLong\":\"${CUTOFF_MS}\"}}}}"
dump accesscontrols  accesscontrols.json  "{\"listType\":\"BLACKLIST\"}"
dump slaexclusions   slaexclusions.json

echo "Selesai. File di: $OUT"
