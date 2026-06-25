# Deploy Guide — chatbot-whatsapp (Production Synology)

## Prinsip

**Build di laptop, jalankan di NAS.** NAS Synology tidak meng-compile apa pun saat
deploy (build berat → OOM → NAS hang). Laptop build image → `docker save` → SMB →
NAS `docker load` → `up -d` (nol kompilasi).

```
[Laptop]  build image ──save──►  Z:\chatbot-whatsapp\deploy\images\wabot-images.tar
                                        │ (= folder NAS via SMB)
[NAS]     docker load ───────────────── ┘ ──►  up -d  (nol build)
```

- **NAS**: Synology `192.168.1.11`, Intel x86_64 → image `linux/amd64` (default Docker Desktop Win/Intel).
- **Akses app**: `http://192.168.1.11:1501` (1501 dipakai project lama).
- **DB**: Postgres jalan di container (volume `pgdata`, internal — tidak expose ke host).

---

## Pertama kali (setup NAS)

1. Buat folder project di NAS: `/volume1/DEV_Environment/chatbot-whatsapp`
   (mount juga ke SMB sebagai drive `Z:\chatbot-whatsapp` di laptop).
2. Salin file ke NAS: `docker-compose.prod.yml`, folder `deploy/`, dan **`.env` PRODUCTION**.
   `.env` JANGAN di-commit — salin manual (SMB/scp). Pastikan `ENCRYPTION_SECRET`,
   `CRM_*`, `SMARTJMP_*`, kredensial DB MySQL eksternal terisi nilai production.
3. `chmod +x deploy/deploy.sh` di NAS.

---

## Deploy rutin

### 1. Di laptop

```powershell
cd C:\Workspace\BogorCCTV\chatbot-whatsapp
git pull
.\deploy\build-export.ps1      # build image + export ke Z:\chatbot-whatsapp\deploy\images
```

### 2. Di NAS

```bash
ssh <user>@192.168.1.11
cd /volume1/DEV_Environment/chatbot-whatsapp
git pull                       # sinkron compose & script (BUKAN untuk build)
sudo ./deploy/deploy.sh        # load image + up -d + prune
```

Container start otomatis menjalankan `prisma migrate deploy` + `db seed` (admin) lalu
`npm run start`. Postgres tidak disentuh datanya (volume persist).

---

## Verifikasi & troubleshooting

```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f --tail=50 app
```

- **Healthcheck** app: `GET /login` (start_period 90s untuk migrate+seed).
- **Port bentrok**: ubah `APP_PORT` di `.env` (default 1501).
- **Rollback**: image lama masih ada di laptop — re-tag, `docker save`, load di NAS.
  (Pertimbangkan tag versi `:vN` daripada `:latest` untuk rollback cepat.)

---

## Catatan env (prod vs staging)

- **Production** (`.env`): dipakai `docker-compose.prod.yml` & `docker-compose.yml`.
  `.env.local` TIDAK ada di NAS → otomatis murni production.
- **Staging** (`.env.local`): hanya lokal/dev. Lihat `docker-compose.dev.yml`
  (`--profile app` untuk full-stack staging) — JANGAN salin `.env.local` ke NAS.
- `env-init.ts` memuat `.env.local` lalu `.env` (first-wins). Di image, file env
  di-exclude `.dockerignore` → env murni di-inject Docker via `env_file`/`environment`.
