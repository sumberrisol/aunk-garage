# Deploy AUNK GARAGE — VPS Docker (aunkgarage.id)

> **Catatan:** File ini hanya persiapan lokal. Belum ada aksi ke GitHub maupun VPS produksi.

## Arsitektur

Aplikasi ini **bukan web statis murni**: selain `dist/` (Vite/React SPA), ada `server.ts` (Express) yang menyediakan:

- `GET /api/turnstile/config` — mengambil `siteKey` aktif untuk widget Turnstile
- `POST /api/turnstile/verify` — verifikasi token Turnstile sebelum booking dibuat
- SPA fallback (`app.get('*')` → `dist/index.html`) sehingga refresh rute tidak 404

Karena itu deploy dilakukan dengan container Node yang menjalankan `server.js` + `dist/`, bukan sekadar upload folder statis.

## Persiapan di VPS (139.190.101.208)

1. Pastikan Docker + Docker Compose terpasang, dan reverse proxy (Nginx / Nginx Proxy Manager) sudah mengarahkan `aunkgarage.id` & `www.aunkgarage.id` ke `127.0.0.1:${HOST_PORT}` (default `3000`), dengan HTTPS aktif.
2. Salin source (tanpa `readme.txt`) / clone dari repo GitHub ke VPS.
3. Buat file `.env` di root proyek (**jangan di-commit**):

```env
TURNSTILE_SITE_KEY=...
TURNSTILE_SECRET_KEY=...
VITE_TURNSTILE_SITE_KEY=...
VITE_GOOGLE_MAPS_API_KEY=...
HOST_PORT=3000
```

4. Jalankan:

```bash
docker compose up -d --build
docker logs -f aunk-garage
```

5. Cek cepat:

```bash
curl -I http://127.0.0.1:3000/
curl http://127.0.0.1:3000/api/turnstile/config
```

> `VITE_*` bersifat **build-time**: kalau nilainya berubah, jalankan ulang `docker compose up -d --build`.
> `TURNSTILE_*` bersifat **runtime**: cukup `docker compose up -d` setelah mengubah `.env`.

## Checklist Wajib Sesuai `readme.txt` (domain aunkgarage.id)

- **Firebase Authentication** → Firebase Console → Authentication → Settings → Authorized domains: tambahkan `aunkgarage.id` dan `www.aunkgarage.id` (kalau tidak, login gagal).
- **Firebase Firestore** → pastikan `firestore.rules` sudah di-deploy ke project `citric-maxim-cskhn` (database `ai-studio-fa6a9993-6b2c-4146-8682-b6b1a353061c`) dan aturan keamanan sesuai `security_spec.md`.
- **Google Maps Platform** → Google Cloud Console → APIs & Services → Credentials → HTTP referrers: tambahkan `https://aunkgarage.id/*` dan `https://www.aunkgarage.id/*`.
- **Google OAuth (Calendar & Sheets)** → Authorized JavaScript origins: tambahkan `https://aunkgarage.id` dan `https://www.aunkgarage.id`.
  - Integrasi di kode (`src/lib/workspaceAuth.ts`) sudah memakai client-side OAuth (`GoogleAuthProvider`, token hanya di memori), **bukan Service Account / API key privat di frontend**, jadi tetap aman untuk arsitektur ini.
- **Routing SPA** → sudah ditangani oleh `server.ts`, tidak perlu `.htaccess` atau `_redirects`.

## Keamanan Token

`readme.txt` berisi GitHub PAT plaintext dan **sudah dikecualikan** lewat `.gitignore` dan `.dockerignore`. Jangan pernah commit/menempelkan isi file itu ke repo, image Docker, atau log. Pertimbangkan untuk merotasi/mencabut token tersebut setelah dipakai.
