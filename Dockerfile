# Node 22 (Baileys v7 butuh >=20). Single-stage: kita jalankan via tsx (server.ts)
# sehingga butuh tsx/prisma/cross-env (devDeps) di runtime.
FROM node:22-alpine

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Install deps (cache layer)
COPY package*.json ./
RUN npm ci

# Copy source & generate prisma client + build Next
COPY . .
RUN npx prisma generate && npm run build

EXPOSE 8080

# Migrate + seed admin (idempotent) lalu start custom server.
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed && npm run start"]
