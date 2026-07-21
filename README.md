<p align="center">
  <img src="public/icon.svg" alt="Awd Disposable Mail Logo" width="120" />
</p>

<h1 align="center">Awd Disposable Mail</h1>

<p align="center">
  <b>An open-source, privacy-first, serverless private email alias & disposable email service powered by Cloudflare Workers, D1, R2, Hono, and React.</b>
</p>

---

## 🌟 Key Features

- **Permanent Email Aliases**: Create custom aliases (e.g. `shopping@yourdomain.com`) with automated email forwarding.
- **Disposable Emails**: Generate temporary email addresses valid from 15 minutes up to 7 days with automatic expiration & cleanup.
- **End-to-End Body Encryption**: Store email bodies securely in Cloudflare R2 encrypted using AES-256-GCM.
- **Security & Auth**: Biometric Passkey support (WebAuthn), JWT authentication, Cloudflare Turnstile bot protection, session management.
- **Modern UI**: Full Dark Mode support, i18n support, isolated HTML email viewer.
- **PWA & Push Notifications**: Native Web Push support for instant incoming mail notifications.
- **Database Backup & Restore**: Export/import SQLite database directly from dashboard.

---

## 🏗️ Architecture Stack

- **Runtime**: Cloudflare Workers (Node.js compatibility mode)
- **API Framework**: Hono
- **Frontend**: React 19 + Tailwind CSS v4 + Vite
- **Database**: Cloudflare D1 (SQLite)
- **Storage**: Cloudflare R2 (Encrypted Mail Payloads)
- **Email Dispatch / Inbound**: Cloudflare Email Routing + `Send Email` bindings

---

## 🚀 Quick Setup & Deployment Guide

### Prerequisites
1. **Cloudflare Account** (Free tier works great).
2. **Domain Name** added to Cloudflare DNS.
3. **Node.js** v18+ & `npm`.
4. Logged in via Wrangler CLI:
   ```bash
   npx wrangler login
   ```

### 1. Installation
Clone the repository and install dependencies:
```bash
git clone https://github.com/putuwahyu/awd-disposable-mail.git
cd awd-disposable-mail
npm install
```

### 2. Automated Setup (Recommended)
Run the automated setup script which will automatically create the D1 database, R2 bucket, generate secrets (`JWT_SECRET` & `ENCRYPTION_KEY`), and deploy the Worker:

```bash
node setup.mjs --domain yourdomain.com --subdomain mail
```
*Replace `yourdomain.com` with your root domain name.*

### 3. Manual Configuration (Alternative)
If you prefer setting up resources manually:

1. **Create D1 Database**:
   ```bash
   npx wrangler d1 create disposable-mail
   ```
   Copy the output `database_id` into your `wrangler.toml`.

2. **Create R2 Bucket**:
   ```bash
   npx wrangler r2 bucket create disposable-mail-storage
   ```

3. **Configure Environment Secrets**:
   ```bash
   npx wrangler secret put JWT_SECRET
   npx wrangler secret put ENCRYPTION_KEY
   ```

4. **Apply SQL Migrations**:
   ```bash
   npx wrangler d1 execute disposable-mail --remote --file=./migrations/001_initial_schema.sql
   npx wrangler d1 execute disposable-mail --remote --file=./migrations/002_push_subscriptions.sql
   npx wrangler d1 execute disposable-mail --remote --file=./migrations/003_alias_stats.sql
   ```

5. **Deploy**:
   ```bash
   npm run deploy
   ```

---

## ✉️ Cloudflare Email Routing Setup

1. Go to **Cloudflare Dashboard** -> Select your domain.
2. Navigate to **Email** -> **Email Routing**.
3. Enable **Email Routing** (Cloudflare will automatically set up MX and SPF records).
4. Go to **Routing Rules** -> **Catch-all Address**.
5. Edit action to **Send to Worker** -> Select `disposable-mail`.

---

## 👤 Admin User Creation

Create your first admin account using the terminal:
```bash
npm run admin:create -- --email admin@yourdomain.com --password "YourStrongPassword123!"
```

Once created, navigate to `https://mail.yourdomain.com` and log in to manage your email aliases!

---

## 🛡️ Security Best Practices for Production

- **Do NOT commit `wrangler.toml` with sensitive database IDs or secrets** to public repositories.
- Keep `ENCRYPTION_KEY` and `JWT_SECRET` safe. Losing `ENCRYPTION_KEY` will render previously encrypted email bodies unreadable.
- Turn on **Cloudflare Turnstile** by setting `TURNSTILE_SECRET_KEY` in secrets to prevent automated brute-force attacks on the auth endpoints.

---

## 📄 License

MIT License. Free for personal and commercial use.
