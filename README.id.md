<p align="center">
  <img src="public/icon.svg" alt="Awd Disposable Mail Logo" width="120" />
</p>

<h1 align="center">Awd Disposable Mail</h1>

<p align="center">
  <b>Layanan manajemen email alias pribadi dan email sementara (disposable email) open-source, aman, dan serverless berbasis Cloudflare Workers, D1, R2, Hono, dan React.</b>
</p>

---

## 🌟 Fitur Utama

- **Email Alias Permanen**: Buat alias email kustom (contoh: `belanja@domainanda.com`) dengan penerusan (*email forwarding*) otomatis ke email utama Anda.
- **Email Sementara (Disposable)**: Buat alamat email sementara yang aktif dari 15 menit hingga 7 hari lengkap dengan pembersihan & penghapusan otomatis setelah *expired*.
- **Enkripsi Isi Pesan End-to-End**: Seluruh isi badan email disimpan secara aman di Cloudflare R2 terenkripsi algoritma AES-256-GCM.
- **Keamanan & Autentikasi**: Mendukung Passkey Biometrik (WebAuthn), JWT Authentication, anti-bot Cloudflare Turnstile, dan manajemen sesi aktif.
- **Tampilan Modern**: Dukungan penuh Dark Mode, multi-bahasa (Indonesia/English), serta viewer email HTML yang terisolasi dan aman.
- **PWA & Push Notifications**: Notifikasi pesan masuk secara real-time via Web Push Notification.
- **Backup & Restore Database**: Fitur ekspor/impor database SQLite langsung dari halaman admin.

---

## 🏗️ Teknologi yang Digunakan

- **Runtime**: Cloudflare Workers (Node.js compatibility mode)
- **Framework API**: Hono
- **Frontend**: React 19 + Tailwind CSS v4 + Vite
- **Database**: Cloudflare D1 (SQLite)
- **Storage**: Cloudflare R2 (Payload email terenkripsi)
- **Penerimaan & Pengiriman Email**: Cloudflare Email Routing + `Send Email` bindings

---

## 🚀 Panduan Setup & Deploy

### Prasyarat
1. **Akun Cloudflare** (Versi gratis sudah sangat mencukupi).
2. **Domain** yang sudah terhubung dan aktif di Cloudflare DNS.
3. **Node.js** versi 18+ & `npm`.
4. Sudah login via Wrangler CLI di terminal:
   ```bash
   npx wrangler login
   ```

### 1. Instalasi Repositori
Clone repositori ini dan install dependensi:
```bash
git clone https://github.com/putuwahyu/awd-disposable-mail.git
cd awd-disposable-mail
npm install
```

### 2. Setup Otomatis (Sangat Direkomendasikan)
Jalankan skrip setup otomatis yang akan membuatkan database D1, R2 bucket, generate rahasia (`JWT_SECRET` & `ENCRYPTION_KEY`), serta deploy langsung ke Worker:

```bash
node setup.mjs --domain domainanda.com --subdomain mail
```
*Ganti `domainanda.com` dengan nama domain milik Anda.*

### 3. Setup Manual (Opsional)
Jika Anda ingin mengonfigurasi resource satu per satu:

1. **Buat D1 Database**:
   ```bash
   npx wrangler d1 create disposable-mail
   ```
   Salin `database_id` dari output terminal ke file `wrangler.toml`.

2. **Buat R2 Bucket**:
   ```bash
   npx wrangler r2 bucket create disposable-mail-storage
   ```

3. **Set Rahasia Lingkungan (Secrets)**:
   ```bash
   npx wrangler secret put JWT_SECRET
   npx wrangler secret put ENCRYPTION_KEY
   ```

4. **Jalankan Migrasi Database**:
   ```bash
   npx wrangler d1 execute disposable-mail --remote --file=./migrations/001_initial_schema.sql
   npx wrangler d1 execute disposable-mail --remote --file=./migrations/002_push_subscriptions.sql
   npx wrangler d1 execute disposable-mail --remote --file=./migrations/003_alias_stats.sql
   ```

5. **Deploy Aplikasi**:
   ```bash
   npm run deploy
   ```

---

## ✉️ Konfigurasi Cloudflare Email Routing

1. Buka **Cloudflare Dashboard** -> Pilih Domain Anda.
2. Masuk ke menu **Email** -> **Email Routing**.
3. Aktifkan **Email Routing** (Cloudflare akan otomatis mengatur MX record dan SPF).
4. Masuk ke **Routing Rules** -> **Catch-all Address**.
5. Ubah Action menjadi **Send to Worker** -> Pilih `disposable-mail`.

---

## 👤 Membuat Akun Admin Pertama

Buat akun admin melalui terminal:
```bash
npm run admin:create -- --email admin@domainanda.com --password "PasswordKuat123!"
```

Setelah selesai, buka `https://mail.domainanda.com` lalu login menggunakan akun admin yang baru saja dibuat!

---

## 🛡️ Praktek Keamanan Production

- **Jangan pernah melakukan commit file `wrangler.toml` yang berisi ID/Secret asli** ke repository publik. Gunakan `wrangler.toml.example` sebagai acuan.
- Simpan cadangan `ENCRYPTION_KEY` dan `JWT_SECRET`. Jika `ENCRYPTION_KEY` hilang, email yang tersimpan di R2 tidak akan bisa dibaca kembali.
- Aktifkan **Cloudflare Turnstile** dengan mengisi `TURNSTILE_SECRET_KEY` pada Cloudflare Secret untuk melindungi form login dari serangan brute-force.

---

## 📄 Lisensi

Lisensi MIT. Bebas digunakan untuk keperluan pribadi maupun komersial.
