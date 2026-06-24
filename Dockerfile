# Node 22 (Baileys v7 butuh >=20).
#
# Multi-stage: artefak di-compile di stage `builder` (devDeps lengkap), runtime
# hanya bawa production deps + artefak. Memangkas image dari ~2.2GB sehingga
# `docker save` + transfer ke NAS jauh lebih cepat.
#
# Catatan: app ini BUKAN Next standalone. Server custom (server.ts) di-bundle
# esbuild ke .server-dist/server.mjs dengan node_modules EXTERNAL, jadi runtime
# tetap butuh production node_modules. prisma/tsx/cross-env sudah dipindah ke
# dependencies (dipakai container saat start: migrate → seed → start).

# ---------- Stage 1: builder (devDeps lengkap untuk compile) ----------
FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Install deps (cache layer). prisma/ disalin DULU karena postinstall
# `prisma generate` butuh schema saat npm ci.
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci

# Copy sisa source + build Next + bundle custom server (esbuild).
COPY . .
RUN npm run build

# ---------- Stage 2: production deps only ----------
FROM node:22-alpine AS prod-deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
COPY prisma ./prisma
# Hanya production deps (sudah termasuk prisma CLI, tsx, cross-env, dan
# @prisma/client hasil postinstall `prisma generate`). Bersihkan npm cache
# supaya tidak ikut menggemukkan layer.
RUN npm ci --omit=dev && npm cache clean --force

# ---------- Stage 3: runtime ----------
FROM node:22-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Production node_modules.
COPY --from=prod-deps /app/node_modules ./node_modules
# Artefak build.
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/.server-dist ./.server-dist
COPY --from=builder /app/public ./public
# Dibutuhkan saat runtime:
#   - next.config.ts + package.json: next start
#   - prisma/: migrate deploy + db seed (schema + migrations)
#   - src/ + tsconfig.json: seed (tsx prisma/seed.ts → import ../src/lib/auth)
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/src ./src

EXPOSE 8080

# Migrate + seed admin (idempotent) lalu start custom server.
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed && npm run start"]
