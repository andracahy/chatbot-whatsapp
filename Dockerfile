# Node 22 (Baileys v7 butuh >=20). Single-stage: kita jalankan via tsx (server.ts)
# sehingga butuh tsx/prisma/cross-env (devDeps) di runtime.
FROM node:22-alpine

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Install deps (cache layer). prisma/ disalin DULU karena package.json punya
# postinstall `prisma generate` yang butuh schema saat `npm ci`.
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci

# Copy sisa source + build Next (prisma client sudah ter-generate via postinstall).
COPY . .
RUN npm run build

EXPOSE 8080

# Migrate + seed admin (idempotent) lalu start custom server.
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed && npm run start"]
