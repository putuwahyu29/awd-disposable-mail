import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

type ApiResponse<T = any> = {
  status: "success" | "error";
  data?: T;
  pagination?: {
    page: number;
    perPage: number;
    total: number;
    totalPages: number;
  };
  error?: { message?: string };
};
type AliasType = "permanent" | "disposable";
type Alias = {
  id: string;
  prefix: string;
  domain: string;
  type: AliasType;
  status: string;
  forwardingAddress?: string | null;
  forwardingEnabled?: boolean;
  expiresAt?: string | null;
  emailCount?: number;
  handledCount?: number;
  forwardedCount?: number;
  repliedCount?: number;
  blockedCount?: number;
};
type Message = {
  id: string;
  messageId?: string;
  from?: string;
  to?: string;
  subject?: string;
  receivedAt?: string;
  isSuspicious?: boolean;
  hasAttachments?: boolean;
  attachmentCount?: number;
};

const API = "/api/v1";
let token = localStorage.getItem("token");
let deferredInstallPrompt: any = null;

async function api<T = any>(
  path: string,
  opts: RequestInit = {},
): Promise<ApiResponse<T>> {
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: "Bearer " + token } : {}),
  };
  const res = await fetch(API + path, {
    ...opts,
    headers: { ...headers, ...opts.headers },
  });
  if (res.status === 401) {
    token = null;
    localStorage.removeItem("token");
    location.hash = "#/";
    location.reload();
  }
  return res.json();
}

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}
function initials(value?: string) {
  return (value || "?").trim()[0]?.toUpperCase() || "?";
}
function fmtDate(value?: string) {
  return value ? new Date(value).toLocaleString() : "-";
}
function shortDate(value?: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  const today = new Date();
  if (date.toDateString() === today.toDateString())
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}
function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i)
    outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

function base64urlToBuffer(str: string): ArrayBuffer {
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function bufferToBase64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i++)
    binary += String.fromCharCode(bytes[i]);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

type Lang = "en" | "id";
const translations: Record<Lang, Record<string, string>> = {
  en: {
    "nav.alias": "Alias",
    "nav.temp": "Temp",
    "nav.settings": "Settings",
    "alias.title": "Active Aliases",
    "alias.subtitle":
      "Manage your routing addresses and monitor incoming volume.",
    "alias.empty": "No aliases yet",
    "alias.empty.sub": "Create your first alias to get started",
    "alias.create": "Create Alias",
    "alias.viewInbox": "View Inbox",
    "alias.forwarded": "Forwarded",
    "alias.handled": "Handled",
    "alias.fwd": "Fwd",
    "alias.replied": "Replied",
    "alias.blocked": "Blocked",
    "stats.active": "Active Aliases",
    "stats.messages": "Total Messages",
    "temp.title": "Temp Mail",
    "temp.noSession": "No active sessions",
    "temp.noSession.sub": "Generate a temporary email address",
    "temp.generate": "Generate Temporary Email",
    "temp.new": "+ New Temporary Email",
    "temp.inbox": "Inbox",
    "temp.noEmails": "No emails yet. Waiting...",
    "temp.delete": "Delete this temp email?",
    "inbox.title": "Inbox",
    "inbox.noMessages": "No messages",
    "inbox.deleteEmail": "Delete this email?",
    "inbox.today": "TODAY",
    "inbox.yesterday": "YESTERDAY",
    "email.loading": "Loading...",
    "email.attachments": "attachment(s)",
    "settings.title": "Settings",
    "settings.subtitle":
      "Manage your account preferences and application configurations.",
    "settings.account": "ACCOUNT",
    "settings.profile": "Profile Information",
    "settings.profile.sub": "Update your name and view email.",
    "settings.security": "Security & Password",
    "settings.security.sub": "Change password and manage sessions.",
    "settings.preferences": "PREFERENCES",
    "settings.darkMode": "Dark Mode",
    "settings.darkMode.sub": "Toggle dark theme appearance.",
    "settings.language": "Language",
    "settings.language.sub": "Choose your preferred language.",
    "settings.webhooks": "Webhooks",
    "settings.notifications": "Notifications",
    "settings.enablePush": "Enable Push",
    "settings.forwarding": "Forwarding Addresses",
    "settings.forwarding.sub": "addresses",
    "settings.about": "ABOUT",
    "settings.signOut": "Sign Out",
    "settings.signOut.confirm": "Are you sure you want to sign out?",
    "profile.title": "Profile",
    "profile.name": "Display Name",
    "profile.save": "Save Name",
    "profile.saved": "Saved!",
    "profile.email": "Email (cannot be changed)",
    "security.title": "Security & Password",
    "security.current": "Current Password",
    "security.new": "New Password",
    "security.confirm": "Confirm Password",
    "security.mismatch": "Passwords do not match",
    "security.change": "Change Password",
    "security.changed": "Password changed!",
    "login.title": "Awd Mail",
    "login.subtitle": "Sign in to your account",
    "login.signIn": "Sign In",
    "login.signingIn": "Signing in...",
    "login.footer": "Awd Mail — Private email manager",
    "create.random": "Random",
    "create.custom": "Custom",
    "create.prefix": "Email prefix",
    "create.forwarding": "Forwarding address",
    "create.duration": "Duration",
    "create.submit": "Save Alias",
    "create.creating": "Saving...",
    "create.noForwarding": "Add a forwarding address in Settings first.",
    "manage.copy": "Copy",
    "manage.inbox": "Inbox",
    "manage.save": "Save forwarding",
    "manage.delete": "Delete",
    "manage.saveAlias": "Save Alias",
    "manage.deleteAlias": "Delete Alias",
    "manage.deleteDisposable": "Delete Disposable",
    "manage.forwarding.enabled": "Forwarding Active",
    "manage.forwarding.disabled": "Forwarding Paused",
    "manage.alias.active": "Alias Active",
    "manage.alias.inactive": "Alias Disabled",
    "confirm.delete.alias": "Delete this alias?",
    "confirm.delete.email": "Delete this email?",
    "confirm.delete.temp": "Delete this temp email?",
    "confirm.signout": "Are you sure you want to sign out?",
    "confirm.yes": "Confirm",
    "confirm.cancel": "Cancel",
    "login.passkey": "Sign in with Passkey",
    "sessions.title": "Active Sessions",
    "sessions.current": "This device",
    "sessions.revoke": "Logout",
    "sessions.revokeAll": "Logout All Other Devices",
    "sessions.lastActive": "Last active",
    "passkey.title": "Passkeys",
    "passkey.add": "Add Passkey",
    "passkey.none": "No passkeys registered",
    "backup.title": "Database Backup",
    "backup.create": "Create Backup",
    "backup.restore": "Restore",
    "backup.download": "Download",
    "backup.none": "No backups yet",
    "backup.creating": "Creating...",
    "backup.upload": "Upload & Restore",
    "backup.confirmRestore":
      "Restore this backup? Current data will be overwritten.",
    back: "← Back to Settings",
  },
  id: {
    "nav.alias": "Alias",
    "nav.temp": "Temp",
    "nav.settings": "Pengaturan",
    "alias.title": "Email Aktif",
    "alias.subtitle": "Kelola alamat routing dan pantau volume email masuk.",
    "alias.empty": "Belum ada alias",
    "alias.empty.sub": "Buat alias pertama untuk memulai",
    "alias.create": "Buat Alias",
    "alias.viewInbox": "Lihat Inbox",
    "alias.forwarded": "Diteruskan",
    "alias.handled": "Ditangani",
    "alias.fwd": "Terusan",
    "alias.replied": "Dibalas",
    "alias.blocked": "Diblokir",
    "stats.active": "Email Aktif",
    "stats.messages": "Total Pesan",
    "temp.title": "Email Sementara",
    "temp.noSession": "Tidak ada sesi aktif",
    "temp.noSession.sub": "Buat alamat email sementara",
    "temp.generate": "Buat Email Sementara",
    "temp.new": "+ Email Sementara Baru",
    "temp.inbox": "Kotak Masuk",
    "temp.noEmails": "Belum ada email. Menunggu...",
    "temp.delete": "Hapus email sementara ini?",
    "inbox.title": "Kotak Masuk",
    "inbox.noMessages": "Tidak ada pesan",
    "inbox.deleteEmail": "Hapus email ini?",
    "inbox.today": "HARI INI",
    "inbox.yesterday": "KEMARIN",
    "email.loading": "Memuat...",
    "email.attachments": "lampiran",
    "settings.title": "Pengaturan",
    "settings.subtitle": "Kelola preferensi akun dan konfigurasi aplikasi.",
    "settings.account": "AKUN",
    "settings.profile": "Informasi Profil",
    "settings.profile.sub": "Ubah nama dan lihat email.",
    "settings.security": "Keamanan & Kata Sandi",
    "settings.security.sub": "Ubah kata sandi dan kelola sesi.",
    "settings.preferences": "PREFERENSI",
    "settings.darkMode": "Mode Gelap",
    "settings.darkMode.sub": "Aktifkan tampilan gelap.",
    "settings.language": "Bahasa",
    "settings.language.sub": "Pilih bahasa yang diinginkan.",
    "settings.webhooks": "Webhook",
    "settings.notifications": "Notifikasi",
    "settings.enablePush": "Aktifkan Push",
    "settings.forwarding": "Alamat Penerusan",
    "settings.forwarding.sub": "alamat",
    "settings.about": "TENTANG",
    "settings.signOut": "Keluar",
    "settings.signOut.confirm": "Apakah Anda yakin ingin keluar?",
    "profile.title": "Profil",
    "profile.name": "Nama Tampilan",
    "profile.save": "Simpan Nama",
    "profile.saved": "Tersimpan!",
    "profile.email": "Email (tidak dapat diubah)",
    "security.title": "Keamanan & Kata Sandi",
    "security.current": "Kata Sandi Saat Ini",
    "security.new": "Kata Sandi Baru",
    "security.confirm": "Konfirmasi Kata Sandi",
    "security.mismatch": "Kata sandi tidak cocok",
    "security.change": "Ubah Kata Sandi",
    "security.changed": "Kata sandi berhasil diubah!",
    "login.title": "Awd Mail",
    "login.subtitle": "Masuk ke akun Anda",
    "login.signIn": "Masuk",
    "login.signingIn": "Memproses...",
    "login.footer": "Awd Mail — Pengelola email pribadi",
    "create.random": "Acak",
    "create.custom": "Kustom",
    "create.prefix": "Prefix email",
    "create.forwarding": "Alamat penerusan",
    "create.duration": "Durasi",
    "create.submit": "Simpan Alias",
    "create.creating": "Menyimpan...",
    "create.noForwarding":
      "Tambahkan alamat penerusan di Pengaturan terlebih dahulu.",
    "manage.copy": "Salin",
    "manage.inbox": "Inbox",
    "manage.save": "Simpan penerusan",
    "manage.delete": "Hapus",
    "manage.saveAlias": "Simpan Alias",
    "manage.deleteAlias": "Hapus Alias",
    "manage.deleteDisposable": "Hapus Disposable",
    "manage.forwarding.enabled": "Penerusan Aktif",
    "manage.forwarding.disabled": "Penerusan Dijeda",
    "manage.alias.active": "Email Aktif",
    "manage.alias.inactive": "Alias Nonaktif",
    "confirm.delete.alias": "Hapus alias ini?",
    "confirm.delete.email": "Hapus email ini?",
    "confirm.delete.temp": "Hapus email sementara ini?",
    "confirm.signout": "Apakah Anda yakin ingin keluar?",
    "confirm.yes": "Konfirmasi",
    "confirm.cancel": "Batal",
    "login.passkey": "Masuk dengan Passkey",
    "sessions.title": "Sesi Aktif",
    "sessions.current": "Perangkat ini",
    "sessions.revoke": "Logout",
    "sessions.revokeAll": "Logout Semua Perangkat Lain",
    "sessions.lastActive": "Terakhir aktif",
    "passkey.title": "Passkey",
    "passkey.add": "Tambah Passkey",
    "passkey.none": "Belum ada passkey terdaftar",
    "backup.title": "Backup Database",
    "backup.create": "Buat Backup",
    "backup.restore": "Pulihkan",
    "backup.download": "Unduh",
    "backup.none": "Belum ada backup",
    "backup.creating": "Membuat...",
    "backup.upload": "Upload & Pulihkan",
    "backup.confirmRestore": "Pulihkan backup ini? Data saat ini akan ditimpa.",
    back: "← Kembali ke Pengaturan",
  },
};

function getLang(): Lang {
  return (localStorage.getItem("lang") as Lang) || "id";
}
function t(key: string): string {
  return translations[getLang()][key] || key;
}

function dayLabel(value?: string) {
  if (!value) return "";
  const d = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "TODAY";
  if (d.toDateString() === yesterday.toDateString()) return "YESTERDAY";
  return d
    .toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })
    .toUpperCase();
}

function Icon({
  name,
  className = "h-5 w-5",
}: {
  name:
    | "mail"
    | "inbox"
    | "clock"
    | "settings"
    | "plus"
    | "trash"
    | "edit"
    | "send"
    | "back"
    | "shield"
    | "copy"
    | "forward"
    | "bell"
    | "webhook"
    | "stats"
    | "at"
    | "refresh"
    | "user";
  className?: string;
}) {
  const common = {
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  const paths: Record<string, React.ReactNode> = {
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="3" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    inbox: (
      <>
        <path d="M4 4h16l-2 10h-3a3 3 0 0 1-6 0H6L4 4Z" />
        <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    settings: (
      <>
        <path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" />
        <path d="M19.4 15a1.8 1.8 0 0 0 .36 1.98l.04.04a2 2 0 1 1-2.83 2.83l-.04-.04a1.8 1.8 0 0 0-1.98-.36 1.8 1.8 0 0 0-1.1 1.65V21a2 2 0 1 1-4 0v-.06a1.8 1.8 0 0 0-1.1-1.65 1.8 1.8 0 0 0-1.98.36l-.04.04a2 2 0 1 1-2.83-2.83l.04-.04A1.8 1.8 0 0 0 4.6 15a1.8 1.8 0 0 0-1.65-1.1H3a2 2 0 1 1 0-4h.06A1.8 1.8 0 0 0 4.7 8.8a1.8 1.8 0 0 0-.36-1.98l-.04-.04a2 2 0 1 1 2.83-2.83l.04.04A1.8 1.8 0 0 0 9.1 4.6 1.8 1.8 0 0 0 10.8 3H11a2 2 0 1 1 4 0v.06a1.8 1.8 0 0 0 1.1 1.65 1.8 1.8 0 0 0 1.98-.36l.04-.04a2 2 0 1 1 2.83 2.83l-.04.04a1.8 1.8 0 0 0-.36 1.98 1.8 1.8 0 0 0 1.65 1.1H21a2 2 0 1 1 0 4h-.06A1.8 1.8 0 0 0 19.4 15Z" />
      </>
    ),
    plus: (
      <>
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </>
    ),
    trash: (
      <>
        <path d="M3 6h18" />
        <path d="M8 6V4h8v2" />
        <path d="M19 6l-1 14H6L5 6" />
        <path d="M10 11v5" />
        <path d="M14 11v5" />
      </>
    ),
    edit: (
      <>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z" />
      </>
    ),
    send: (
      <>
        <path d="m22 2-7 20-4-9-9-4 20-7Z" />
        <path d="M22 2 11 13" />
      </>
    ),
    back: (
      <>
        <path d="M15 18 9 12l6-6" />
      </>
    ),
    shield: (
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
    copy: (
      <>
        <rect x="8" y="8" width="12" height="12" rx="2" />
        <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
      </>
    ),
    forward: (
      <>
        <path d="M15 17h2a4 4 0 0 0 0-8H7" />
        <path d="m10 12-3-3 3-3" />
      </>
    ),
    bell: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
        <path d="M10 21h4" />
      </>
    ),
    webhook: (
      <>
        <path d="M18 16.5a3.5 3.5 0 1 0-2.9-5.45" />
        <path d="M6 7.5a3.5 3.5 0 1 0 2.9 5.45" />
        <path d="M12 8v8" />
        <path d="m9 13 3 3 3-3" />
      </>
    ),
    stats: (
      <>
        <path d="M4 19h16" />
        <path d="M7 16v-6" />
        <path d="M12 16V8" />
        <path d="M17 16v-3" />
      </>
    ),
    at: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" />
      </>
    ),
    refresh: (
      <>
        <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
        <path d="M21 3v5h-5" />
        <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
        <path d="M3 21v-5h5" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M20 21a8 8 0 0 0-16 0" />
      </>
    ),
  };
  return <svg {...common}>{paths[name]}</svg>;
}

function Field({
  label,
  error,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
}) {
  return (
    <label className="block">
      {label && (
        <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#b9c8de]">
          {label}
        </span>
      )}
      <input
        {...props}
        className={cx(
          "min-h-12 w-full rounded-xl border border-slate-200 dark:border-[#3e484f] bg-slate-50 dark:bg-[#222a3d] px-4 text-[16px] text-slate-900 dark:text-[#dae2fd] outline-none transition focus:border-blue-500 dark:focus:border-[#38bdf8] focus:ring-2 focus:ring-blue-100 dark:focus:ring-[#38bdf8]/20 placeholder:text-slate-400 dark:placeholder:text-[#87929a]",
          className,
        )}
      />
      {error && (
        <span className="mt-2 block text-xs font-semibold text-red-600 dark:text-[#ffb4ab]">
          {error}
        </span>
      )}
    </label>
  );
}

function PrimaryButton({
  children,
  tone = "blue",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "blue" | "green" | "red";
}) {
  const colors =
    tone === "red"
      ? "bg-red-600 hover:bg-red-700 dark:bg-red-500/80 text-white"
      : tone === "green"
        ? "bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 text-white"
        : "bg-blue-600 hover:bg-blue-700 dark:bg-[#38bdf8] dark:text-[#0b1326] dark:hover:bg-[#8ed5ff] text-white";
  return (
    <button
      {...props}
      className={cx(
        "inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-sm font-bold shadow-sm transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:focus:ring-[#38bdf8]/30",
        colors,
        className,
      )}
    >
      {children}
    </button>
  );
}

// Global confirm modal state
let _showConfirm: (msg: string) => Promise<boolean> = () =>
  Promise.resolve(false);
function confirmModal(msg: string) {
  return _showConfirm(msg);
}

function ConfirmModal() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const resolveRef = useRef<((v: boolean) => void) | null>(null);
  useEffect(() => {
    _showConfirm = (msg: string) =>
      new Promise<boolean>((resolve) => {
        setMessage(msg);
        setOpen(true);
        resolveRef.current = resolve;
      });
  }, []);
  const answer = (v: boolean) => {
    setOpen(false);
    resolveRef.current?.(v);
  };
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-6 shadow-xl">
        <p className="text-sm font-semibold text-slate-900 dark:text-[#dae2fd] mb-5">
          {message}
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => answer(false)}
            className="flex-1 min-h-10 rounded-xl border border-slate-200 dark:border-[#3e484f] text-sm font-bold text-slate-700 dark:text-[#bdc8d1] active:scale-[0.98]"
          >
            {t("confirm.cancel")}
          </button>
          <button
            onClick={() => answer(true)}
            className="flex-1 min-h-10 rounded-xl bg-red-600 dark:bg-red-500/80 text-sm font-bold text-white active:scale-[0.98]"
          >
            {t("confirm.yes")}
          </button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const [page, setPage] = useState(location.hash || "#/");
  useEffect(() => {
    const saved = localStorage.getItem("theme");
    if (
      saved === "dark" ||
      (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches)
    ) {
      document.documentElement.classList.add("dark");
    }
    const fn = () => setPage(location.hash || "#/");
    window.addEventListener("hashchange", fn);
    // Ensure userEmail is in localStorage
    if (token && !localStorage.getItem("userEmail")) {
      api<{ email: string }>("/auth/me").then((r) => {
        if (r.status === "success" && r.data?.email)
          localStorage.setItem("userEmail", r.data.email);
      });
    }
    return () => window.removeEventListener("hashchange", fn);
  }, []);

  if (!token)
    return (
      <>
        <ConfirmModal />
        <Login />
      </>
    );
  if (page === "#/aliases")
    return (
      <>
        <ConfirmModal />
        <AliasList key="permanent" view="permanent" />
      </>
    );
  if (page === "#/disposable")
    return (
      <>
        <ConfirmModal />
        <AliasList key="disposable" view="disposable" />
      </>
    );
  if (page.startsWith("#/inbox/"))
    return (
      <>
        <ConfirmModal />
        <Inbox aliasId={page.split("/")[2]} />
      </>
    );
  if (page.startsWith("#/email/")) {
    const p = page.split("/");
    return (
      <>
        <ConfirmModal />
        <EmailViewer aliasId={p[2]} emailId={p[3]} />
      </>
    );
  }
  if (page === "#/settings")
    return (
      <>
        <ConfirmModal />
        <Settings />
      </>
    );
  return (
    <>
      <ConfirmModal />
      <AliasList key="permanent-default" view="permanent" />
    </>
  );
}

function Header({
  backHref,
  children,
}: {
  backHref?: string;
  children?: React.ReactNode;
}) {
  const [dropdown, setDropdown] = useState(false);
  const logout = () => {
    localStorage.clear();
    location.reload();
  };
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/60 dark:border-[#2d3449]/60 bg-white/90 dark:bg-[#0b1326]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
        {backHref && (
          <a
            href={backHref}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-600 dark:text-[#bdc8d1] active:scale-[0.95]"
            aria-label="Back"
          >
            <Icon name="back" />
          </a>
        )}
        {!backHref && (
          <>
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-blue-600 dark:bg-[#38bdf8] text-white dark:text-[#0b1326]">
              <Icon name="mail" className="h-4 w-4" />
            </div>
            <span className="text-lg font-bold text-blue-600 dark:text-[#8ed5ff]">
              Awd Mail
            </span>
          </>
        )}
        <div className="flex-1" />
        {children}
        {!backHref && (
          <div className="relative">
            <button
              onClick={() => setDropdown(!dropdown)}
              className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 dark:bg-[#222a3d] text-slate-600 dark:text-[#bdc8d1] active:scale-[0.95]"
            >
              <Icon name="user" className="h-4 w-4" />
            </button>
            {dropdown && (
              <div className="absolute right-0 top-11 w-40 rounded-xl border border-slate-200 dark:border-[#3e484f] bg-white dark:bg-[#131b2e] shadow-lg py-1 z-50">
                <a
                  href="#/settings"
                  className="block px-4 py-2.5 text-sm text-slate-700 dark:text-[#bdc8d1] hover:bg-slate-50 dark:hover:bg-[#222a3d]"
                >
                  {t("nav.settings")}
                </a>
                <button
                  onClick={async () => {
                    if (await confirmModal(t("confirm.signout"))) {
                      logout();
                    }
                  }}
                  className="w-full text-left px-4 py-2.5 text-sm text-red-600 dark:text-[#ffb4ab] hover:bg-slate-50 dark:hover:bg-[#222a3d]"
                >
                  {t("settings.signOut")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

function DesktopSidebar() {
  const page = location.hash || "#/";
  const [dropdown, setDropdown] = useState(false);
  const userEmail = localStorage.getItem("userEmail") || "user@example.com";
  const logout = () => {
    localStorage.clear();
    location.reload();
  };

  const navItem = (
    href: string,
    label: string,
    icon: "at" | "clock" | "settings" | "inbox" | "stats",
    active: boolean,
  ) => (
    <a
      href={href}
      className={cx(
        "flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition duration-200",
        active
          ? "bg-blue-100 dark:bg-[#38bdf8]/15 text-blue-700 dark:text-[#8ed5ff] shadow-sm"
          : "text-slate-600 dark:text-[#bdc8d1] hover:bg-slate-100 dark:hover:bg-[#222a3d]",
      )}
    >
      <Icon name={icon} className="h-5 w-5 flex-shrink-0" />
      <span className="truncate">{label}</span>
    </a>
  );

  return (
    <aside className="hidden lg:flex fixed left-0 top-0 bottom-0 w-72 flex-col border-r border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] z-40 shadow-sm">
      {/* Logo Section */}
      <div className="flex items-center gap-3 px-6 py-8 border-b border-slate-200 dark:border-[#2d3449]">
        <div className="grid h-11 w-11 place-items-center rounded-lg bg-gradient-to-br from-blue-600 to-blue-700 dark:from-[#38bdf8] dark:to-[#0ea5e9] text-white dark:text-[#0b1326] flex-shrink-0">
          <Icon name="mail" className="h-6 w-6" />
        </div>
        <div className="min-w-0">
          <span className="text-lg font-bold text-blue-600 dark:text-[#8ed5ff] block">
            Awd Mail
          </span>
          <span className="text-xs text-slate-500 dark:text-[#87929a]">
            Email Manager
          </span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-4 py-6 space-y-2 overflow-y-auto">
        <div className="space-y-1">
          {navItem(
            "#/aliases",
            t("nav.alias"),
            "at",
            page === "#/" || page === "#/aliases",
          )}
          {navItem(
            "#/disposable",
            t("nav.temp"),
            "clock",
            page === "#/disposable",
          )}
          {navItem(
            "#/settings",
            t("nav.settings"),
            "settings",
            page === "#/settings",
          )}
        </div>
      </nav>

      {/* User Profile Section */}
      <div className="border-t border-slate-200 dark:border-[#2d3449] p-4">
        <div className="relative">
          <button
            onClick={() => setDropdown(!dropdown)}
            className="flex items-center gap-3 w-full px-3 py-3 rounded-lg hover:bg-slate-50 dark:hover:bg-[#222a3d] transition duration-200 group"
          >
            <div className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-blue-100 to-blue-50 dark:from-[#38bdf8]/20 dark:to-[#38bdf8]/10 text-blue-600 dark:text-[#8ed5ff] font-bold text-sm flex-shrink-0">
              {initials(userEmail)}
            </div>
            <div className="flex-1 min-w-0 text-left">
              <p className="text-sm font-semibold text-slate-900 dark:text-[#dae2fd] truncate">
                {userEmail.split("@")[0]}
              </p>
              <p className="text-xs text-slate-500 dark:text-[#87929a] truncate">
                {userEmail}
              </p>
            </div>
            <svg className={cx("h-4 w-4 text-slate-400 dark:text-[#87929a] transition-transform", dropdown && "rotate-180")} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
            </svg>
          </button>
          {dropdown && (
            <div className="absolute bottom-full left-0 right-0 mb-2 rounded-lg border border-slate-200 dark:border-[#3e484f] bg-white dark:bg-[#131b2e] shadow-lg py-1 z-50">
              <a
                href="#/settings"
                onClick={() => setDropdown(false)}
                className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-700 dark:text-[#bdc8d1] hover:bg-slate-50 dark:hover:bg-[#222a3d] transition"
              >
                <Icon name="settings" className="h-4 w-4" />
                {t("nav.settings")}
              </a>
              <button
                onClick={async () => {
                  if (await confirmModal(t("confirm.signout"))) {
                    logout();
                  }
                }}
                className="w-full text-left flex items-center gap-2 px-4 py-2.5 text-sm text-red-600 dark:text-[#ffb4ab] hover:bg-slate-50 dark:hover:bg-[#222a3d] transition"
              >
                <Icon name="back" className="h-4 w-4" />
                {t("settings.signOut")}
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

function BottomNav() {
  const page = location.hash || "#/";
  const tab = (
    href: string,
    label: string,
    icon: "at" | "clock" | "settings",
    active: boolean,
  ) => (
    <a
      href={href}
      className={cx(
        "flex flex-1 flex-col items-center justify-center gap-0.5 py-3 text-[11px] font-semibold transition",
        active
          ? "text-blue-600 dark:text-[#8ed5ff]"
          : "text-slate-400 dark:text-[#87929a]",
      )}
    >
      <Icon name={icon} className="h-5 w-5" />
      <span>{label}</span>
    </a>
  );
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/60 dark:border-[#2d3449]/60 bg-white/95 dark:bg-[#131b2e]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-lg">
        {tab(
          "#/aliases",
          t("nav.alias"),
          "at",
          page === "#/" || page === "#/aliases",
        )}
        {tab("#/disposable", t("nav.temp"), "clock", page === "#/disposable")}
        {tab(
          "#/settings",
          t("nav.settings"),
          "settings",
          page === "#/settings",
        )}
      </div>
    </nav>
  );
}

function AppShell({
  title,
  subtitle,
  children,
  backHref,
  showBottom = true,
  headerAction,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  backHref?: string;
  showBottom?: boolean;
  headerAction?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b1326] font-[Inter,sans-serif]">
      {/* Desktop Sidebar */}
      <DesktopSidebar />

      {/* Mobile Header */}
      <div className="lg:hidden">
        <Header backHref={backHref}>{headerAction}</Header>
      </div>

      {/* Main Content */}
      <main className="flex flex-col min-h-screen lg:min-h-0 lg:ml-72">
        {/* Desktop Header - Hidden on mobile */}
        <div className="hidden lg:block sticky top-0 z-20 border-b border-slate-200 dark:border-[#2d3449] bg-white/80 dark:bg-[#0b1326]/80 backdrop-blur-sm">
          <div className="flex items-center justify-between px-8 py-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-[#dae2fd]">
                {title}
              </h1>
              {subtitle && (
                <p className="text-sm text-slate-600 dark:text-[#bdc8d1] mt-1">
                  {subtitle}
                </p>
              )}
            </div>
            {headerAction && <div>{headerAction}</div>}
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 mx-auto w-full max-w-lg lg:max-w-6xl px-4 lg:px-8 pt-4 lg:pt-8 pb-24 lg:pb-8">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Nav */}
      {showBottom && (
        <div className="lg:hidden">
          <BottomNav />
        </div>
      )}
      <InstallBanner />
    </div>
  );
}

function InstallBanner() {
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(
    localStorage.getItem("installDismissed") === "1",
  );
  useEffect(() => {
    const visits = Number(localStorage.getItem("visitCount") || "0") + 1;
    localStorage.setItem("visitCount", String(visits));
    const onPrompt = (event: Event) => {
      event.preventDefault();
      deferredInstallPrompt = event;
      if (visits >= 2) setReady(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  if (
    !ready ||
    hidden ||
    window.matchMedia("(display-mode: standalone)").matches
  )
    return null;
  const install = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    setHidden(true);
  };
  const dismiss = () => {
    localStorage.setItem("installDismissed", "1");
    setHidden(true);
  };
  return (
    <div className="fixed inset-x-0 bottom-16 z-40 p-4">
      <div className="mx-auto flex max-w-lg items-center gap-3 rounded-xl border border-slate-200 dark:border-[#3e484f] bg-white dark:bg-[#131b2e] p-3 shadow-lg">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-blue-600 dark:bg-[#38bdf8] text-white dark:text-[#0b1326]">
          <Icon name="mail" className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
            Install Awd Mail
          </p>
          <p className="text-xs text-slate-500 dark:text-[#87929a]">
            Quick access from home screen
          </p>
        </div>
        <button
          onClick={install}
          className="rounded-lg bg-blue-600 dark:bg-[#38bdf8] px-3 py-2 text-xs font-bold text-white dark:text-[#0b1326] active:scale-[0.98]"
        >
          Install
        </button>
        <button
          onClick={dismiss}
          className="text-slate-400 dark:text-[#87929a] text-lg leading-none"
        >
          &times;
        </button>
      </div>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const turnstileRef = useRef<HTMLDivElement>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  useEffect(() => {
    if (!(window as any).turnstile || !turnstileRef.current) return;
    (window as any).turnstile.render(turnstileRef.current, {
      sitekey: "0x4AAAAAABfMqBGbfmgZo0fR",
      callback: (t: string) => setTurnstileToken(t),
      theme: "dark",
    });
  }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        password,
        turnstileToken,
      }),
    });
    if (res.status === "success") {
      token = res.data.accessToken;
      localStorage.setItem("token", token!);
      localStorage.setItem("userEmail", email.trim().toLowerCase());
      location.reload();
    } else {
      setError(res.error?.message || "Login failed");
      setLoading(false);
    }
  };
  const loginWithPasskey = async () => {
    setLoading(true);
    setError("");
    try {
      const optRes = await api<any>("/passkey/auth-options", {
        method: "POST",
        body: JSON.stringify({}),
      });
      if (optRes.status !== "success") throw new Error("Failed to get options");
      const opts = optRes.data;
      const publicKey: PublicKeyCredentialRequestOptions = {
        challenge: base64urlToBuffer(opts.challenge),
        rpId: opts.rpId,
        timeout: opts.timeout,
        userVerification: opts.userVerification as UserVerificationRequirement,
        allowCredentials: (opts.allowCredentials || []).map((c: any) => ({
          id: base64urlToBuffer(c.id),
          type: c.type,
        })),
      };
      const cred = (await navigator.credentials.get({
        publicKey,
      })) as PublicKeyCredential;
      const response = cred.response as AuthenticatorAssertionResponse;
      const authRes = await api<any>("/passkey/authenticate", {
        method: "POST",
        body: JSON.stringify({
          id: cred.id,
          rawId: bufferToBase64url(cred.rawId),
          response: {
            clientDataJSON: bufferToBase64url(response.clientDataJSON),
            authenticatorData: bufferToBase64url(response.authenticatorData),
            signature: bufferToBase64url(response.signature),
            userHandle: response.userHandle
              ? bufferToBase64url(response.userHandle)
              : undefined,
          },
        }),
      });
      if (authRes.status === "success") {
        token = authRes.data.accessToken;
        localStorage.setItem("token", token!);
        location.reload();
      } else throw new Error(authRes.error?.message || "Failed");
    } catch (e: any) {
      setError(e.message || "Passkey login failed");
      setLoading(false);
    }
  };
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#0b1326] via-[#131b2e] to-[#222a3d] px-4 font-[Inter,sans-serif]">
      <div className="w-full max-w-sm">
        <div className="rounded-2xl border border-[#3e484f] bg-[#131b2e] p-6 shadow-xl">
          <div className="flex flex-col items-center mb-6">
            <div className="grid h-14 w-14 place-items-center rounded-xl bg-[#38bdf8] text-[#0b1326] mb-3">
              <Icon name="mail" className="h-7 w-7" />
            </div>
            <h1 className="text-2xl font-bold text-[#8ed5ff]">Awd Mail</h1>
            <p className="text-sm text-[#87929a] mt-1">{t("login.subtitle")}</p>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#87929a]">
                <Icon name="mail" className="h-4 w-4" />
              </span>
              <input
                type="email"
                autoCapitalize="none"
                autoCorrect="off"
                inputMode="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setEmail(email.trim().toLowerCase())}
                required
                className="min-h-12 w-full rounded-xl border border-[#3e484f] bg-[#222a3d] pl-10 pr-4 text-[16px] text-[#dae2fd] outline-none focus:border-[#38bdf8] focus:ring-2 focus:ring-[#38bdf8]/20 placeholder:text-[#87929a]"
              />
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#87929a]">
                <Icon name="shield" className="h-4 w-4" />
              </span>
              <input
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="min-h-12 w-full rounded-xl border border-[#3e484f] bg-[#222a3d] pl-10 pr-4 text-[16px] text-[#dae2fd] outline-none focus:border-[#38bdf8] focus:ring-2 focus:ring-[#38bdf8]/20 placeholder:text-[#87929a]"
              />
            </div>
            <div ref={turnstileRef} className="flex justify-center"></div>
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-12 rounded-xl bg-[#38bdf8] text-[#0b1326] font-bold text-sm transition active:scale-[0.98] disabled:opacity-60"
            >
              {loading ? t("login.signingIn") : t("login.signIn")}
            </button>
            {error && (
              <p className="rounded-xl bg-[#ffb4ab]/10 border border-[#ffb4ab]/30 px-4 py-3 text-center text-sm font-semibold text-[#ffb4ab]">
                {error}
              </p>
            )}
          </form>
          {window.PublicKeyCredential && (
            <button
              onClick={loginWithPasskey}
              disabled={loading}
              className="w-full mt-3 min-h-12 rounded-xl border border-[#3e484f] bg-[#222a3d] text-[#dae2fd] font-bold text-sm transition active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <Icon name="shield" className="h-4 w-4" />
              {t("login.passkey")}
            </button>
          )}
          <p className="mt-5 text-center text-sm text-[#87929a]">
            {t("login.footer")}
          </p>
        </div>
      </div>
    </div>
  );
}

function AliasList({ view }: { view: AliasType }) {
  const [aliases, setAliases] = useState<Alias[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<Alias | null>(null);
  const [toast, setToast] = useState("");
  const [search, setSearch] = useState("");
  const type: AliasType = view === "disposable" ? "disposable" : "permanent";
  const load = async () => {
    setLoading(true);
    const res = await api<Alias[]>("/aliases?type=" + type);
    if (res.status === "success") setAliases(res.data || []);
    setLoading(false);
  };
  useEffect(() => {
    load();
  }, [type]);
  const onCreated = (alias: Alias) => {
    setCreateOpen(false);
    setToast(alias.prefix + "@" + alias.domain + " created");
    setTimeout(() => setToast(""), 4000);
    load();
  };
  const onChanged = () => {
    setSelected(null);
    load();
  };

  if (type === "disposable")
    return (
      <DisposablePage
        aliases={aliases}
        loading={loading}
        onCreateOpen={() => setCreateOpen(true)}
        onManage={setSelected}
        createOpen={createOpen}
        setCreateOpen={setCreateOpen}
        onCreated={onCreated}
        selected={selected}
        onChanged={onChanged}
        load={load}
      />
    );

  const filtered = search
    ? aliases.filter((a) =>
        (a.prefix + "@" + a.domain)
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
    : aliases;
  const totalEmails = aliases.reduce((s, a) => s + (a.emailCount || 0), 0);

  return (
    <AppShell title="Aliases" showBottom>
      <div className="fade-in">
        {/* Statistics */}
        <div className="grid grid-cols-2 gap-2.5 lg:gap-4 mb-6 lg:mb-8">
          <div className="rounded-lg lg:rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-3 lg:p-4 shadow-sm hover:shadow-md transition">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs lg:text-sm text-slate-600 dark:text-[#bdc8d1] font-medium">
                {t("stats.active")}
              </span>
              <Icon
                name="at"
                className="h-4 w-4 lg:h-5 lg:w-5 text-slate-400 dark:text-[#87929a]"
              />
            </div>
            <p className="text-2xl lg:text-3xl font-bold text-blue-600 dark:text-[#8ed5ff]">
              {aliases.filter((a) => a.status === "active").length}
            </p>
          </div>
          <div className="rounded-lg lg:rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-3 lg:p-4 shadow-sm hover:shadow-md transition">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs lg:text-sm text-slate-600 dark:text-[#bdc8d1] font-medium">
                {t("stats.messages")}
              </span>
              <Icon
                name="inbox"
                className="h-4 w-4 lg:h-5 lg:w-5 text-slate-400 dark:text-[#87929a]"
              />
            </div>
            <p className="text-2xl lg:text-3xl font-bold text-blue-600 dark:text-[#8ed5ff]">
              {totalEmails}
            </p>
          </div>
        </div>

        <div className="mb-4 lg:mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-lg lg:text-2xl font-bold text-slate-900 dark:text-[#dae2fd]">
              {t("alias.title")}
            </h2>
            <p className="text-xs lg:text-sm text-slate-600 dark:text-[#bdc8d1] mt-1">
              {t("alias.subtitle")}
            </p>
          </div>
          <button
            onClick={() => setCreateOpen(true)}
            className="hidden lg:flex items-center gap-2 rounded-lg bg-blue-600 dark:bg-[#38bdf8] px-4 py-2.5 text-sm font-semibold text-white dark:text-[#0b1326] hover:shadow-lg active:scale-[0.98] transition-all"
          >
            <Icon name="plus" className="h-4 w-4" />
            {t("alias.create")}
          </button>
        </div>
        {aliases.length > 3 && (
          <input
            type="search"
            placeholder="🔍 Search alias..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full mb-4 lg:mb-6 min-h-10 lg:min-h-11 rounded-lg border border-slate-200 dark:border-[#3e484f] bg-white dark:bg-[#222a3d] px-3 lg:px-4 text-sm lg:text-base text-slate-900 dark:text-[#dae2fd] outline-none focus:border-blue-500 dark:focus:border-[#38bdf8] focus:ring-2 focus:ring-blue-500/10 dark:focus:ring-[#38bdf8]/10 placeholder:text-slate-400 dark:placeholder:text-[#87929a] transition"
          />
        )}
        {toast && (
          <p className="mb-4 lg:mb-6 rounded-lg lg:rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-700/30 px-4 py-3 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
            {toast}
          </p>
        )}
        {loading ? (
          <div className="py-20 lg:py-32 text-center text-sm text-slate-500 dark:text-[#87929a]">
            {t("email.loading")}
          </div>
        ) : aliases.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 lg:py-32 text-center">
            <div className="grid h-16 w-16 lg:h-20 lg:w-20 place-items-center rounded-xl bg-slate-100 dark:bg-[#222a3d] text-slate-400 dark:text-[#8ed5ff] mb-4">
              <Icon name="at" className="h-8 w-8 lg:h-10 lg:w-10" />
            </div>
            <p className="text-lg lg:text-xl font-bold text-slate-900 dark:text-[#dae2fd]">
              {t("alias.empty")}
            </p>
            <p className="text-sm lg:text-base text-slate-600 dark:text-[#bdc8d1] mt-2">
              {t("alias.empty.sub")}
            </p>
            <button
              onClick={() => setCreateOpen(true)}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-600 dark:bg-[#38bdf8] px-5 py-3 text-sm font-semibold text-white dark:text-[#0b1326] hover:shadow-lg active:scale-[0.98] transition-all"
            >
              <Icon name="plus" className="h-4 w-4" />
              {t("alias.create")}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:gap-4">
            {filtered.map((a) => (
              <AliasCard key={a.id} alias={a} onManage={() => setSelected(a)} />
            ))}
          </div>
        )}
        <button
          onClick={() => setCreateOpen(true)}
          className="lg:hidden fixed bottom-[5.5rem] right-5 z-20 grid h-13 w-13 place-items-center rounded-full bg-blue-600 dark:bg-[#38bdf8] text-white dark:text-[#0b1326] shadow-lg hover:shadow-xl active:scale-[0.95] transition-all"
        >
          <Icon name="plus" className="h-6 w-6" />
        </button>
      </div>
      {createOpen && (
        <CreateAliasSheet
          type={type}
          onClose={() => setCreateOpen(false)}
          onCreated={onCreated}
        />
      )}
      {selected && (
        <AliasManageSheet
          alias={selected}
          onClose={() => setSelected(null)}
          onChanged={onChanged}
        />
      )}
    </AppShell>
  );
}

function AliasCard({
  alias,
  onManage,
}: {
  alias: Alias;
  onManage: () => void;
}) {
  const address = alias.prefix + "@" + alias.domain;
  const isActive = alias.status === "active";
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="rounded-lg lg:rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-3 lg:p-4 shadow-sm hover:shadow-md transition-all duration-200">
      <div className="flex items-center gap-2 mb-3 lg:mb-4">
        <span
          className={cx(
            "h-2.5 w-2.5 shrink-0 rounded-full",
            isActive ? "bg-emerald-500" : "bg-slate-300 dark:bg-[#87929a]",
          )}
        />
        <span className="text-xs lg:text-sm font-mono font-semibold text-slate-800 dark:text-[#dae2fd] truncate flex-1">
          {address}
        </span>
        <button
          onClick={copy}
          className={cx(
            "grid h-8 w-8 lg:h-9 lg:w-9 shrink-0 place-items-center rounded-md active:scale-[0.95] transition",
            copied
              ? "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400"
              : "bg-slate-100 dark:bg-[#222a3d] text-slate-500 dark:text-[#bdc8d1] hover:bg-slate-200 dark:hover:bg-[#2d3449]",
          )}
          title="Copy email address"
        >
          <Icon name="copy" className="h-4 w-4" />
        </button>
        <button
          onClick={onManage}
          className="grid h-8 w-8 lg:h-9 lg:w-9 shrink-0 place-items-center rounded-md bg-slate-100 dark:bg-[#222a3d] text-slate-500 dark:text-[#bdc8d1] hover:bg-slate-200 dark:hover:bg-[#2d3449] active:scale-[0.95] transition"
          title="Manage alias"
        >
          <Icon name="edit" className="h-4 w-4" />
        </button>
      </div>
      <a
        href={"#/inbox/" + alias.id}
        className="flex items-center justify-center gap-1.5 w-full min-h-9 lg:min-h-10 rounded-lg bg-blue-50 dark:bg-[#38bdf8]/10 text-xs lg:text-sm font-semibold text-blue-700 dark:text-[#8ed5ff] hover:bg-blue-100 dark:hover:bg-[#38bdf8]/15 active:scale-[0.98] transition-all"
      >
        <Icon name="inbox" className="h-4 w-4" />
        {t("alias.viewInbox")} ({alias.emailCount || 0})
      </a>
    </div>
  );
}

function DisposablePage({
  aliases,
  loading,
  onCreateOpen,
  onManage,
  createOpen,
  setCreateOpen,
  onCreated,
  selected,
  onChanged,
  load,
}: {
  aliases: Alias[];
  loading: boolean;
  onCreateOpen: () => void;
  onManage: (a: Alias | null) => void;
  createOpen: boolean;
  setCreateOpen: (v: boolean) => void;
  onCreated: (a: Alias) => void;
  selected: Alias | null;
  onChanged: () => void;
  load: () => void;
}) {
  const activeAliases = aliases.filter((a) => a.status === "active");
  const [selectedTemp, setSelectedTemp] = useState<Alias | null>(null);
  const [emails, setEmails] = useState<Message[]>([]);
  const [loadingMail, setLoadingMail] = useState(false);
  const [copied, setCopied] = useState("");
  const [search, setSearch] = useState("");

  const filteredActive = search
    ? activeAliases.filter((a) =>
        (a.prefix + "@" + a.domain)
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
    : activeAliases;

  const loadEmails = async (alias: Alias) => {
    setLoadingMail(true);
    const res = await api<Message[]>("/aliases/" + alias.id + "/messages");
    if (res.status === "success") setEmails(res.data || []);
    setLoadingMail(false);
  };

  useEffect(() => {
    if (selectedTemp) loadEmails(selectedTemp);
  }, [selectedTemp?.id]);
  useEffect(() => {
    if (activeAliases.length > 0 && !selectedTemp)
      setSelectedTemp(activeAliases[0]);
  }, [activeAliases.length]);

  const copyAddr = (a: Alias) => {
    navigator.clipboard?.writeText(a.prefix + "@" + a.domain);
    setCopied(a.id);
    setTimeout(() => setCopied(""), 2000);
  };

  const timeLeft = (exp?: string | null) => {
    if (!exp) return "";
    const diff = new Date(exp).getTime() - Date.now();
    if (diff <= 0) return "Expired";
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return mins + "m";
    return Math.floor(mins / 60) + "h " + (mins % 60) + "m";
  };

  return (
    <AppShell title="Temp Mail" showBottom>
      <div className="fade-in">
        {!loading && activeAliases.length > 0 && (
          <div className="grid grid-cols-2 gap-2.5 mb-4">
            <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-3">
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-[11px] text-slate-500 dark:text-[#87929a]">
                  {t("stats.active")}
                </span>
                <Icon
                  name="clock"
                  className="h-3.5 w-3.5 text-slate-400 dark:text-[#87929a]"
                />
              </div>
              <p className="text-xl font-bold text-blue-600 dark:text-[#8ed5ff]">
                {activeAliases.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-3">
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-[11px] text-slate-500 dark:text-[#87929a]">
                  {t("stats.messages")}
                </span>
                <Icon
                  name="inbox"
                  className="h-3.5 w-3.5 text-slate-400 dark:text-[#87929a]"
                />
              </div>
              <p className="text-xl font-bold text-blue-600 dark:text-[#8ed5ff]">
                {aliases.reduce((s, a) => s + (a.emailCount || 0), 0)}
              </p>
            </div>
          </div>
        )}
        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500 dark:text-[#87929a]">
            {t("email.loading")}
          </div>
        ) : activeAliases.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="grid h-14 w-14 place-items-center rounded-xl bg-slate-100 dark:bg-[#222a3d] text-slate-400 dark:text-[#8ed5ff] mb-3">
              <Icon name="clock" className="h-7 w-7" />
            </div>
            <p className="text-base font-bold text-slate-900 dark:text-[#dae2fd]">
              {t("temp.noSession")}
            </p>
            <p className="text-sm text-slate-500 dark:text-[#87929a] mt-1">
              {t("temp.noSession.sub")}
            </p>
            <button
              onClick={onCreateOpen}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 dark:bg-[#38bdf8] px-5 py-3 text-sm font-bold text-white dark:text-[#0b1326] active:scale-[0.98]"
            >
              {t("temp.generate")}
            </button>
          </div>
        ) : (
          <>
            {/* All active temp sessions - compact list */}
            {activeAliases.length > 3 && (
              <input
                type="search"
                placeholder="🔍 Search..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full mb-3 min-h-10 rounded-lg border border-slate-200 dark:border-[#3e484f] bg-white dark:bg-[#222a3d] px-3 text-sm text-slate-900 dark:text-[#dae2fd] outline-none focus:border-blue-500 dark:focus:border-[#38bdf8] placeholder:text-slate-400 dark:placeholder:text-[#87929a]"
              />
            )}
            <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] overflow-hidden mb-4">
              {filteredActive.map((a, i) => (
                <div
                  key={a.id}
                  className={cx(
                    "flex items-center gap-3 p-3 active:bg-slate-50 dark:active:bg-[#222a3d]",
                    i < filteredActive.length - 1 &&
                      "border-b border-slate-100 dark:border-[#2d3449]",
                    selectedTemp?.id === a.id &&
                      "bg-blue-50/50 dark:bg-[#38bdf8]/5",
                  )}
                >
                  <button
                    onClick={() => setSelectedTemp(a)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-sm font-bold text-slate-900 dark:text-[#dae2fd] truncate">
                      {a.prefix}@{a.domain}
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-[#87929a]">
                      {timeLeft(a.expiresAt)}
                    </p>
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      copyAddr(a);
                    }}
                    className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 dark:text-[#87929a] active:scale-[0.95]"
                  >
                    <Icon name="copy" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (await confirmModal(t("confirm.delete.temp"))) {
                        await api("/aliases/" + a.id, { method: "DELETE" });
                        load();
                      }
                    }}
                    className="grid h-8 w-8 place-items-center rounded-lg text-red-400 active:scale-[0.95]"
                  >
                    <Icon name="trash" className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            {copied && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 mb-2 text-center">
                ✓
              </p>
            )}

            <button
              onClick={onCreateOpen}
              className="w-full mb-5 min-h-10 rounded-lg bg-slate-900 dark:bg-[#222a3d] border dark:border-[#3e484f] text-sm font-bold text-white dark:text-[#dae2fd] active:scale-[0.98]"
            >
              {t("temp.new")}
            </button>

            {/* Inbox for selected temp */}
            {selectedTemp && (
              <>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
                    {t("temp.inbox")}: {selectedTemp.prefix}
                  </h3>
                  <button
                    onClick={() => loadEmails(selectedTemp)}
                    className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 dark:text-[#87929a] active:scale-[0.95]"
                  >
                    <Icon name="refresh" className="h-4 w-4" />
                  </button>
                </div>
                {loadingMail ? (
                  <p className="py-8 text-center text-sm text-slate-500 dark:text-[#87929a]">
                    {t("email.loading")}
                  </p>
                ) : emails.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-[#3e484f] bg-white dark:bg-[#131b2e] p-6 text-center">
                    <p className="text-sm text-slate-500 dark:text-[#87929a]">
                      {t("temp.noEmails")}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] overflow-hidden">
                    {emails.map((e, i) => (
                      <a
                        key={e.id}
                        href={"#/email/" + selectedTemp.id + "/" + e.id}
                        className={cx(
                          "block p-3 transition active:bg-slate-50 dark:active:bg-[#222a3d]",
                          i < emails.length - 1 &&
                            "border-b border-slate-100 dark:border-[#2d3449]",
                        )}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-[#dae2fd] truncate">
                            {e.from || "Unknown"}
                          </p>
                          <span className="text-[11px] text-slate-400 dark:text-[#87929a] shrink-0">
                            {shortDate(e.receivedAt)}
                          </span>
                        </div>
                        <p className="text-sm text-slate-700 dark:text-[#bdc8d1] truncate mt-0.5">
                          {e.subject || "(no subject)"}
                        </p>
                      </a>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
        <button
          onClick={onCreateOpen}
          className="fixed bottom-[5.5rem] right-5 z-20 grid h-13 w-13 place-items-center rounded-full bg-blue-600 dark:bg-[#38bdf8] text-white dark:text-[#0b1326] shadow-lg active:scale-[0.95]"
        >
          <Icon name="plus" className="h-6 w-6" />
        </button>
      </div>
      {createOpen && (
        <CreateAliasSheet
          type="disposable"
          onClose={() => setCreateOpen(false)}
          onCreated={onCreated}
        />
      )}
      {selected && (
        <AliasManageSheet
          alias={selected}
          onClose={() => onManage(null)}
          onChanged={onChanged}
        />
      )}
    </AppShell>
  );
}

function Inbox({ aliasId }: { aliasId: string }) {
  const [emails, setEmails] = useState<Message[]>([]);
  const [alias, setAlias] = useState<Alias | null>(null);
  const [pg, setPg] = useState(1);
  const [paging, setPaging] = useState({
    page: 1,
    perPage: 20,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const load = () => {
    setLoading(true);
    Promise.all([
      api<Alias>("/aliases/" + aliasId),
      api<Message[]>("/aliases/" + aliasId + "/messages?page=" + pg),
    ]).then(([aliasRes, mailRes]) => {
      if (aliasRes.status === "success") setAlias(aliasRes.data || null);
      if (mailRes.status === "success") {
        const list = mailRes.data || [];
        const p = mailRes.pagination || {
          page: pg,
          perPage: 20,
          total: list.length,
          totalPages: list.length > 0 ? 1 : 0,
        };
        setEmails(list);
        setPaging(p);
        if (p.totalPages > 0 && p.page > p.totalPages) setPg(p.totalPages);
        if (p.totalPages === 0 && pg !== 1) setPg(1);
      }
      setLoading(false);
    });
  };
  useEffect(() => {
    load();
  }, [aliasId, pg]);
  const deleteMessage = async (messageId: string) => {
    if (!(await confirmModal(t("confirm.delete.email")))) return;
    const res = await api("/aliases/" + aliasId + "/messages/" + messageId, {
      method: "DELETE",
    });
    if (res.status === "success") load();
  };
  const back = alias?.type === "disposable" ? "#/disposable" : "#/aliases";
  const address = alias ? alias.prefix + "@" + alias.domain : "";
  const canPrev = pg > 1;
  const canNext = paging.totalPages > 0 && pg < paging.totalPages;

  // Group emails by day
  const grouped: { label: string; messages: Message[] }[] = [];
  emails.forEach((e) => {
    const lbl = dayLabel(e.receivedAt);
    const last = grouped[grouped.length - 1];
    if (last && last.label === lbl) last.messages.push(e);
    else grouped.push({ label: lbl, messages: [e] });
  });

  return (
    <AppShell title="Inbox" backHref={back} showBottom={false}>
      <div className="fade-in">
        <div className="flex items-center gap-2 mb-4 lg:mb-6">
          <span
            className={cx(
              "h-2 w-2 shrink-0 rounded-full",
              alias?.status === "active" ? "bg-emerald-500" : "bg-slate-300",
            )}
          />
          <p className="text-sm lg:text-base font-mono font-semibold text-slate-700 dark:text-[#bdc8d1] truncate">
            {address}
          </p>
          <span className="ml-auto text-xs lg:text-sm text-slate-400 dark:text-[#87929a]">
            {paging.total} {t("stats.messages").toLowerCase()}
          </span>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500 dark:text-[#87929a]">
            {t("email.loading")}
          </div>
        ) : emails.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="grid h-14 w-14 place-items-center rounded-xl bg-slate-100 dark:bg-[#222a3d] text-slate-400 dark:text-[#8ed5ff] mb-3">
              <Icon name="inbox" className="h-7 w-7" />
            </div>
            <p className="text-base font-bold text-slate-900 dark:text-[#dae2fd]">
              {t("inbox.noMessages")}
            </p>
            <p className="text-sm text-slate-500 dark:text-[#87929a] mt-1">
              Emails sent to this alias will appear here
            </p>
          </div>
        ) : (
          <div className="space-y-4 lg:space-y-5">
            {grouped.map((g) => (
              <div key={g.label}>
                <p className="text-[10px] lg:text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-[#87929a] mb-2 lg:mb-3 px-1">
                  {g.label}
                </p>
                <div className="grid grid-cols-1 gap-2 lg:gap-3">
                  {g.messages.map((e) => (
                    <div
                      key={e.id}
                      className="flex gap-3 rounded-xl bg-white dark:bg-[#131b2e] border border-slate-200 dark:border-[#2d3449] p-3 lg:p-4 cursor-pointer transition hover:shadow-md hover:border-blue-200 dark:hover:border-[#38bdf8]/30 active:scale-[0.99]"
                      onClick={() =>
                        (location.hash = "#/email/" + aliasId + "/" + e.id)
                      }
                    >
                      <div className="grid h-9 w-9 lg:h-11 lg:w-11 shrink-0 place-items-center rounded-full bg-blue-100 dark:bg-[#222a3d] text-xs lg:text-sm font-bold text-blue-700 dark:text-[#8ed5ff]">
                        {initials(e.from)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[13px] lg:text-sm font-semibold text-slate-900 dark:text-[#dae2fd] truncate">
                            {e.from || "Unknown"}
                          </p>
                          <span className="text-[11px] text-slate-400 dark:text-[#87929a] shrink-0">
                            {shortDate(e.receivedAt)}
                          </span>
                        </div>
                        <p className="text-[13px] lg:text-sm text-slate-700 dark:text-[#bdc8d1] truncate mt-0.5">
                          {e.subject || "(no subject)"}
                        </p>
                      </div>
                      <button
                        onClick={(ev) => {
                          ev.stopPropagation();
                          deleteMessage(e.id);
                        }}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-red-400 dark:text-red-400/70 active:scale-[0.95]"
                      >
                        <Icon name="trash" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {paging.totalPages > 1 && (
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              onClick={() => canPrev && setPg(pg - 1)}
              disabled={!canPrev}
              className="h-10 px-4 rounded-lg border border-slate-200 dark:border-[#3e484f] bg-white dark:bg-[#131b2e] text-sm font-bold text-slate-700 dark:text-[#bdc8d1] disabled:opacity-30 active:scale-[0.95]"
            >
              Prev
            </button>
            <span className="text-xs font-bold text-slate-500 dark:text-[#87929a]">
              {pg}/{paging.totalPages}
            </span>
            <button
              onClick={() => canNext && setPg(pg + 1)}
              disabled={!canNext}
              className="h-10 px-4 rounded-lg border border-slate-200 dark:border-[#3e484f] bg-white dark:bg-[#131b2e] text-sm font-bold text-slate-700 dark:text-[#bdc8d1] disabled:opacity-30 active:scale-[0.95]"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </AppShell>
  );
}

function EmailViewer({
  aliasId,
  emailId,
}: {
  aliasId: string;
  emailId: string;
}) {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    api("/aliases/" + aliasId + "/messages/" + emailId).then((r) => {
      if (r.status === "success") setData(r.data);
    });
  }, [aliasId, emailId]);
  if (!data)
    return (
      <AppShell
        title="Loading"
        backHref={"#/inbox/" + aliasId}
        showBottom={false}
      >
        <div className="py-24 text-center text-sm text-slate-500 dark:text-[#87929a]">
          {t("email.loading")}
        </div>
      </AppShell>
    );
  const { metadata, body } = data;
  const remove = async () => {
    if (!(await confirmModal(t("confirm.delete.email")))) return;
    const res = await api("/aliases/" + aliasId + "/messages/" + emailId, {
      method: "DELETE",
    });
    if (res.status === "success") location.hash = "#/inbox/" + aliasId;
  };

  return (
    <AppShell
      title={metadata.subject || "(no subject)"}
      backHref={"#/inbox/" + aliasId}
      showBottom={false}
      headerAction={
        <button
          onClick={remove}
          className="grid h-9 w-9 place-items-center rounded-lg text-red-500 active:scale-[0.95]"
        >
          <Icon name="trash" className="h-4 w-4" />
        </button>
      }
    >
      <article className="fade-in">
        {/* Sender info */}
        <div className="flex items-center gap-3 mb-4">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-blue-100 dark:bg-[#222a3d] text-sm font-bold text-blue-700 dark:text-[#8ed5ff]">
            {initials(metadata.from)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900 dark:text-[#dae2fd] truncate">
              {metadata.from || "Unknown sender"}
            </p>
            <p className="text-xs text-slate-500 dark:text-[#87929a]">
              {fmtDate(metadata.receivedAt)}
            </p>
          </div>
        </div>
        {/* Body */}
        <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] shadow-sm overflow-hidden">
          {body.html ? (
            <EmailFrame html={body.html} />
          ) : (
            <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-800 dark:text-[#bdc8d1] p-4">
              {body.text}
            </pre>
          )}
        </div>
        {/* Attachments */}
        {metadata.hasAttachments && (
          <div className="mt-4 rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-4">
            <p className="text-sm font-bold text-slate-700 dark:text-[#bdc8d1]">
              {metadata.attachmentCount} attachment(s)
            </p>
          </div>
        )}
      </article>
    </AppShell>
  );
}

function EmailFrame({ html }: { html: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(300);
  const isDark = document.documentElement.classList.contains("dark");

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const darkStyles = isDark
      ? `
      html, body { background: #131b2e !important; color: #bdc8d1 !important; }
      * { border-color: #2d3449 !important; }
      a { color: #8ed5ff !important; }
    `
      : ``;
    const doc = iframe.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write(
      `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="${isDark ? "dark" : "light"}"><style>body{margin:0;padding:16px;font-family:Inter,system-ui,sans-serif;font-size:14px;line-height:1.6;word-break:break-word;overflow-x:auto;}img{max-width:100%!important;height:auto!important;}table{max-width:100%!important;overflow-x:auto;display:block;}${darkStyles}</style></head><body>${html}</body></html>`,
    );
    doc.close();
    const resize = () => {
      const h =
        doc.documentElement?.scrollHeight || doc.body?.scrollHeight || 300;
      setHeight(Math.min(Math.max(h, 150), 5000));
    };
    setTimeout(resize, 150);
    iframe.onload = resize;
    iframe.onload = resize;
  }, [html, isDark]);

  return (
    <div className="overflow-x-auto -mx-4 px-4">
      <iframe
        ref={iframeRef}
        className="w-full min-w-0 border-0"
        style={{ height: height + "px" }}
        sandbox="allow-same-origin"
        title="Email content"
      />
    </div>
  );
}

function Settings() {
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [url, setUrl] = useState("");
  const [notif, setNotif] = useState(
    typeof Notification === "undefined"
      ? "unsupported"
      : Notification.permission,
  );
  const [dark, setDark] = useState(
    document.documentElement.classList.contains("dark"),
  );
  const [lang, setLangState] = useState<Lang>(getLang());
  const [view, setView] = useState<"main" | "profile" | "security">("main");
  const [displayName, setDisplayName] = useState(
    localStorage.getItem("displayName") || "",
  );
  const [userEmail] = useState(localStorage.getItem("userEmail") || "");
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [nameMsg, setNameMsg] = useState("");

  const load = async () => {
    const res = await api<any[]>("/webhooks");
    if (res.status === "success") setWebhooks(res.data || []);
  };
  useEffect(() => {
    load();
  }, []);
  const addWh = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/webhooks", { method: "POST", body: JSON.stringify({ url }) });
    setUrl("");
    load();
  };
  const delWh = async (id: string) => {
    await api("/webhooks/" + id, { method: "DELETE" });
    load();
  };
  const toggleDark = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
  };
  const switchLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem("lang", l);
    location.reload();
  };
  const enableNotifications = async () => {
    if (!("Notification" in window)) return setNotif("unsupported");
    if (!("serviceWorker" in navigator) || !("PushManager" in window))
      return setNotif("unsupported");
    const permission = await Notification.requestPermission();
    setNotif(permission);
    if (permission === "granted") {
      const keyRes = await api<{ publicKey: string }>("/push/vapid-public-key");
      if (keyRes.status !== "success" || !keyRes.data?.publicKey) return;
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ||
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyRes.data.publicKey),
        }));
      await api("/push/subscriptions", {
        method: "POST",
        body: JSON.stringify(subscription.toJSON()),
      });
    }
  };
  const logout = () => {
    localStorage.clear();
    location.reload();
  };
  const saveName = () => {
    localStorage.setItem("displayName", displayName);
    setNameMsg("Saved!");
    setTimeout(() => setNameMsg(""), 2000);
  };
  const changePw = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg("");
    if (newPw !== confirmPw) {
      setPwMsg(t("security.mismatch"));
      return;
    }
    const res = await api("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
    });
    if (res.status === "success") {
      setPwMsg("Password changed!");
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
    } else setPwMsg(res.error?.message || "Failed");
  };

  if (view === "profile")
    return (
      <AppShell title="Settings" showBottom>
        <div className="fade-in space-y-4">
          <button
            onClick={() => setView("main")}
            className="text-sm text-blue-600 dark:text-[#8ed5ff] font-semibold"
          >
            {t("back")}
          </button>
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#dae2fd]">
            {t("profile.title")}
          </h2>
          <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-4 space-y-4">
            <Field
              label={t("profile.name")}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
            />
            <PrimaryButton onClick={saveName} className="w-full">
              {t("profile.save")}
            </PrimaryButton>
            {nameMsg && (
              <p className="text-sm text-emerald-600 dark:text-emerald-400 text-center">
                {nameMsg}
              </p>
            )}
            <div className="border-t border-slate-100 dark:border-[#2d3449] pt-4">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#87929a]">
                {t("profile.email")}
              </span>
              <p className="mt-1 text-sm text-slate-700 dark:text-[#bdc8d1] bg-slate-50 dark:bg-[#222a3d] rounded-lg px-3 py-2">
                {userEmail || "Not available"}
              </p>
            </div>
          </div>
        </div>
      </AppShell>
    );

  if (view === "security")
    return (
      <AppShell title="Settings" showBottom>
        <div className="fade-in space-y-4">
          <button
            onClick={() => setView("main")}
            className="text-sm text-blue-600 dark:text-[#8ed5ff] font-semibold"
          >
            {t("back")}
          </button>
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#dae2fd]">
            {t("security.title")}
          </h2>
          <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-4">
            <form onSubmit={changePw} className="space-y-4">
              <Field
                label={t("security.current")}
                type="password"
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                placeholder="Current password"
                required
              />
              <Field
                label={t("security.new")}
                type="password"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="New password (8+ chars)"
                required
              />
              <Field
                label={t("security.confirm")}
                type="password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                placeholder="Confirm new password"
                required
              />
              <PrimaryButton type="submit" className="w-full">
                {t("security.change")}
              </PrimaryButton>
              {pwMsg && (
                <p
                  className={cx(
                    "text-sm text-center",
                    pwMsg.includes("changed")
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-red-600 dark:text-[#ffb4ab]",
                  )}
                >
                  {pwMsg}
                </p>
              )}
            </form>
          </div>
          <SessionManager />
          <PasskeyManager />
        </div>
      </AppShell>
    );

  return (
    <AppShell title="Settings" showBottom>
      <div className="fade-in space-y-4 lg:space-y-6">
        <div className="mb-4 lg:mb-6">
          <h2 className="text-xl lg:text-2xl font-bold text-slate-900 dark:text-[#dae2fd]">
            {t("settings.title")}
          </h2>
          <p className="text-sm lg:text-base text-slate-500 dark:text-[#87929a]">
            {t("settings.subtitle")}
          </p>
        </div>

        <p className="text-[10px] lg:text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-[#87929a] px-1">
          {t("settings.account")}
        </p>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 lg:gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] overflow-hidden">
            <button
              onClick={() => setView("profile")}
              className="w-full flex items-center gap-3 p-4 active:bg-slate-50 dark:active:bg-[#222a3d] hover:bg-slate-50 dark:hover:bg-[#222a3d] transition"
            >
            <div className="grid h-10 w-10 place-items-center rounded-full bg-blue-100 dark:bg-[#222a3d] text-blue-700 dark:text-[#8ed5ff]">
              <Icon name="user" className="h-5 w-5" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
                {t("settings.profile")}
              </p>
              <p className="text-xs text-slate-500 dark:text-[#87929a]">
                {t("settings.profile.sub")}
              </p>
            </div>
            </button>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] overflow-hidden">
            <button
              onClick={() => setView("security")}
              className="w-full flex items-center gap-3 p-4 active:bg-slate-50 dark:active:bg-[#222a3d] hover:bg-slate-50 dark:hover:bg-[#222a3d] transition"
            >
            <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-100 dark:bg-[#222a3d] text-emerald-700 dark:text-[#8ed5ff]">
              <Icon name="shield" className="h-5 w-5" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
                {t("settings.security")}
              </p>
              <p className="text-xs text-slate-500 dark:text-[#87929a]">
                {t("settings.security.sub")}
              </p>
            </div>
            </button>
          </div>
        </div>

        <p className="text-[10px] lg:text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-[#87929a] px-1 pt-2">
          {t("settings.preferences")}
        </p>
        <div className="grid grid-cols-1 gap-3 lg:gap-4">
          {/* Dark Mode */}
          <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 dark:bg-[#222a3d] text-slate-700 dark:text-[#8ed5ff]">
                  <Icon name="settings" className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
                    {t("settings.darkMode")}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#87929a]">
                    {t("settings.darkMode.sub")}
                  </p>
                </div>
              </div>
              <button
                onClick={toggleDark}
                className={cx(
                  "relative w-11 h-6 shrink-0 rounded-full transition-colors",
                  dark ? "bg-[#38bdf8]" : "bg-slate-300",
                )}
              >
                <div
                  className={cx(
                    "absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform",
                    dark ? "translate-x-5" : "translate-x-0",
                  )}
                />
              </button>
            </div>
          </div>

          {/* Language */}
          <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 dark:bg-[#222a3d] text-slate-700 dark:text-[#8ed5ff]">
                  <span className="text-sm font-bold">🌐</span>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
                    {t("settings.language")}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#87929a]">
                    {t("settings.language.sub")}
                  </p>
                </div>
              </div>
              <div className="flex rounded-lg overflow-hidden border border-slate-200 dark:border-[#3e484f] shrink-0">
                <button
                  onClick={() => switchLang("id")}
                  className={cx(
                    "px-3 py-1.5 text-xs font-bold transition",
                    lang === "id"
                      ? "bg-blue-600 dark:bg-[#38bdf8] text-white dark:text-[#0b1326]"
                      : "bg-white dark:bg-[#222a3d] text-slate-600 dark:text-[#87929a]",
                  )}
                >
                  ID
                </button>
                <button
                  onClick={() => switchLang("en")}
                  className={cx(
                    "px-3 py-1.5 text-xs font-bold transition",
                    lang === "en"
                      ? "bg-blue-600 dark:bg-[#38bdf8] text-white dark:text-[#0b1326]"
                      : "bg-white dark:bg-[#222a3d] text-slate-600 dark:text-[#87929a]",
                  )}
                >
                  EN
                </button>
              </div>
            </div>
          </div>

          {/* Webhooks */}
          <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-blue-50 dark:bg-[#222a3d] text-blue-700 dark:text-[#8ed5ff]">
                <Icon name="webhook" className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
                  {t("settings.webhooks")}
                </p>
                <p className="text-xs text-slate-500 dark:text-[#87929a]">
                  {webhooks.length} configured
                </p>
              </div>
            </div>
            <form onSubmit={addWh} className="flex gap-2 mb-3">
              <input
                placeholder="https://..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="min-h-10 flex-1 rounded-lg border border-slate-200 dark:border-[#3e484f] bg-slate-50 dark:bg-[#222a3d] px-3 text-sm text-slate-900 dark:text-[#dae2fd] outline-none focus:border-blue-500 dark:focus:border-[#38bdf8] placeholder:text-slate-400 dark:placeholder:text-[#87929a]"
              />
              <button
                type="submit"
                className="h-10 px-4 rounded-lg bg-blue-600 dark:bg-[#38bdf8] text-sm font-bold text-white dark:text-[#0b1326] active:scale-[0.98]"
              >
                Add
              </button>
            </form>
            {webhooks.map((w) => (
              <div
                key={w.id}
                className="flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-[#222a3d] px-3 py-2 mb-2"
              >
                <span className="flex-1 truncate text-xs text-slate-600 dark:text-[#bdc8d1]">
                  {w.url}
                </span>
                <button
                  onClick={() => delWh(w.id)}
                  className="text-red-500 active:scale-[0.95]"
                >
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Notifications */}
          <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-amber-50 dark:bg-[#222a3d] text-amber-700 dark:text-[#ffc176]">
                <Icon name="bell" className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
                  {t("settings.notifications")}
                </p>
                <p className="text-xs text-slate-500 dark:text-[#87929a]">
                  Status: {notif}
                </p>
              </div>
            </div>
            <button
              onClick={enableNotifications}
              className="w-full min-h-10 rounded-lg bg-slate-900 dark:bg-[#222a3d] border dark:border-[#3e484f] text-sm font-bold text-white dark:text-[#8ed5ff] active:scale-[0.98]"
            >
              {t("settings.enablePush")}
            </button>
          </div>
          <ForwardingList />
        </div>

        <BackupManager />

        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-[#87929a] px-1 pt-2">
          {t("settings.about")}
        </p>
        <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-4">
          <p className="text-sm text-slate-700 dark:text-[#bdc8d1]">
            Awd Mail v1.0
          </p>
          <p className="text-xs text-slate-500 dark:text-[#87929a] mt-1">
            Private email alias manager
          </p>
        </div>

        <button
          onClick={async () => {
            if (await confirmModal(t("confirm.signout"))) {
              logout();
            }
          }}
          className="w-full min-h-12 rounded-xl border border-[#ffc176]/50 dark:border-[#ffc176]/30 bg-transparent text-sm font-bold text-[#ffc176] active:scale-[0.98] mt-4 flex items-center justify-center gap-2"
        >
          <Icon name="forward" className="h-4 w-4" />
          {t("settings.signOut")}
        </button>
      </div>
    </AppShell>
  );
}

function SessionManager() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const load = async () => {
    const res = await api<any[]>("/sessions");
    if (res.status === "success") setSessions(res.data || []);
    setLoading(false);
  };
  useEffect(() => {
    load();
  }, []);
  const revoke = async (id: string) => {
    await api("/sessions/" + id, { method: "DELETE" });
    load();
  };
  const revokeAll = async () => {
    if (!(await confirmModal(t("sessions.revokeAll") + "?"))) return;
    await api("/sessions", { method: "DELETE" });
    load();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
          {t("sessions.title")}
        </h3>
        {sessions.length > 1 && (
          <button
            onClick={revokeAll}
            className="text-xs font-bold text-red-600 dark:text-[#ffb4ab]"
          >
            {t("sessions.revokeAll")}
          </button>
        )}
      </div>
      {loading ? (
        <p className="text-xs text-slate-500 dark:text-[#87929a]">
          {t("email.loading")}
        </p>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] divide-y divide-slate-100 dark:divide-[#2d3449]">
          {sessions.map((s) => (
            <div key={s.id} className="flex items-center gap-3 p-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-[#dae2fd] truncate">
                  {s.deviceName || "Unknown"}{" "}
                  {s.current && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400">
                      ({t("sessions.current")})
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-[#87929a] truncate">
                  {s.ipAddress} · {t("sessions.lastActive")}{" "}
                  {shortDate(s.lastActive)}
                </p>
              </div>
              {!s.current && (
                <button
                  onClick={() => revoke(s.id)}
                  className="text-xs font-bold text-red-600 dark:text-[#ffb4ab] shrink-0"
                >
                  {t("sessions.revoke")}
                </button>
              )}
            </div>
          ))}
          {sessions.length === 0 && (
            <p className="p-3 text-xs text-slate-500 dark:text-[#87929a]">—</p>
          )}
        </div>
      )}
    </div>
  );
}

function PasskeyManager() {
  const [creds, setCreds] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const load = async () => {
    const res = await api<any[]>("/passkey/credentials");
    if (res.status === "success") setCreds(res.data || []);
    setLoading(false);
  };
  useEffect(() => {
    load();
  }, []);
  const remove = async (id: string) => {
    await api("/passkey/credentials/" + id, { method: "DELETE" });
    load();
  };
  const register = async () => {
    try {
      const optRes = await api<any>("/passkey/register-options", {
        method: "POST",
        body: JSON.stringify({}),
      });
      if (optRes.status !== "success") return;
      const opts = optRes.data;
      const publicKey: PublicKeyCredentialCreationOptions = {
        challenge: base64urlToBuffer(opts.challenge),
        rp: opts.rp,
        user: {
          id: base64urlToBuffer(opts.user.id),
          name: opts.user.name,
          displayName: opts.user.displayName,
        },
        pubKeyCredParams: opts.pubKeyCredParams,
        authenticatorSelection: opts.authenticatorSelection,
        timeout: opts.timeout,
        excludeCredentials: (opts.excludeCredentials || []).map((c: any) => ({
          id: base64urlToBuffer(c.id),
          type: c.type,
        })),
      };
      const cred = (await navigator.credentials.create({
        publicKey,
      })) as PublicKeyCredential;
      const response = cred.response as AuthenticatorAttestationResponse;
      await api("/passkey/register", {
        method: "POST",
        body: JSON.stringify({
          id: cred.id,
          rawId: bufferToBase64url(cred.rawId),
          response: {
            clientDataJSON: bufferToBase64url(response.clientDataJSON),
            attestationObject: bufferToBase64url(response.attestationObject),
          },
        }),
      });
      load();
    } catch {
      /* user cancelled */
    }
  };

  if (!window.PublicKeyCredential) return null;
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
          {t("passkey.title")}
        </h3>
        <button
          onClick={register}
          className="text-xs font-bold text-blue-600 dark:text-[#8ed5ff]"
        >
          {t("passkey.add")}
        </button>
      </div>
      {loading ? (
        <p className="text-xs text-slate-500 dark:text-[#87929a]">
          {t("email.loading")}
        </p>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] divide-y divide-slate-100 dark:divide-[#2d3449]">
          {creds.map((c) => (
            <div key={c.id} className="flex items-center gap-3 p-3">
              <Icon
                name="shield"
                className="h-4 w-4 text-blue-600 dark:text-[#8ed5ff] shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-[#dae2fd]">
                  {c.deviceName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-[#87929a]">
                  {shortDate(c.createdAt)}
                </p>
              </div>
              <button
                onClick={() => remove(c.id)}
                className="text-slate-400 dark:text-[#87929a] hover:text-red-500"
              >
                <Icon name="trash" className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {creds.length === 0 && (
            <p className="p-3 text-xs text-slate-500 dark:text-[#87929a]">
              {t("passkey.none")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ForwardingList() {
  const [list, setList] = useState<any[]>([]);
  const [input, setInput] = useState("");
  const load = async () => {
    const res = await api<any[]>("/forwarding-addresses");
    if (res.status === "success") setList(res.data || []);
  };
  useEffect(() => {
    load();
  }, []);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = input.trim().toLowerCase();
    if (!v) return;
    await api("/forwarding-addresses", {
      method: "POST",
      body: JSON.stringify({ email: v }),
    });
    setInput("");
    load();
  };
  const remove = async (id: string) => {
    await api("/forwarding-addresses/" + id, { method: "DELETE" });
    load();
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-4">
      <div className="flex items-center gap-3 mb-3">
        <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-50 dark:bg-[#222a3d] text-emerald-700 dark:text-[#8ed5ff]">
          <Icon name="forward" className="h-5 w-5" />
        </div>
        <div>
          <p className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
            {t("settings.forwarding")}
          </p>
          <p className="text-xs text-slate-500 dark:text-[#87929a]">
            {list.length} {t("settings.forwarding.sub")}
          </p>
        </div>
      </div>
      <form onSubmit={add} className="flex gap-2 mb-3">
        <input
          type="email"
          placeholder="email@example.com"
          value={input}
          onChange={(e) => setInput(e.target.value.toLowerCase())}
          required
          className="min-h-10 flex-1 rounded-lg border border-slate-200 dark:border-[#3e484f] bg-slate-50 dark:bg-[#222a3d] px-3 text-sm text-slate-900 dark:text-[#dae2fd] outline-none focus:border-blue-500 dark:focus:border-[#38bdf8] placeholder:text-slate-400 dark:placeholder:text-[#87929a]"
        />
        <button
          type="submit"
          className="h-10 px-4 rounded-lg bg-blue-600 dark:bg-[#38bdf8] text-sm font-bold text-white dark:text-[#0b1326] active:scale-[0.98]"
        >
          +
        </button>
      </form>
      {list.map((item: any) => (
        <div
          key={item.id}
          className="flex items-center gap-2 rounded-lg bg-slate-50 dark:bg-[#222a3d] px-3 py-2 mb-2"
        >
          <span className="flex-1 truncate text-xs text-slate-600 dark:text-[#bdc8d1]">
            {item.email}
          </span>
          <button
            onClick={() => remove(item.id)}
            className="text-red-500 active:scale-[0.95]"
          >
            <Icon name="trash" className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

function BackupManager() {
  const [backups, setBackups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const load = async () => {
    const res = await api<any[]>("/backups");
    if (res.status === "success") setBackups(res.data || []);
    setLoading(false);
  };
  useEffect(() => {
    load();
  }, []);
  const create = async () => {
    setCreating(true);
    await api("/backups", { method: "POST", body: JSON.stringify({}) });
    setCreating(false);
    load();
  };
  const restore = async (key: string) => {
    if (!(await confirmModal(t("backup.confirmRestore")))) return;
    await api("/backups/restore", {
      method: "POST",
      body: JSON.stringify({ key }),
    });
  };
  const remove = async (key: string) => {
    await api("/backups/" + encodeURIComponent(key), { method: "DELETE" });
    load();
  };
  const download = async (key: string, name: string) => {
    const res = await fetch(API + "/backups/" + encodeURIComponent(key), {
      headers: { Authorization: "Bearer " + token },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name + ".sql";
    a.click();
    URL.revokeObjectURL(url);
  };
  const uploadRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!(await confirmModal(t("backup.confirmRestore")))) {
      e.target.value = "";
      return;
    }
    const sql = await file.text();
    // Upload to R2 first, then restore
    const name = file.name.replace(".sql", "");
    const uploadRes = await fetch(API + "/backups", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify({ label: "upload_" + name }),
    });
    const uploaded = await uploadRes.json();
    if (uploaded.status === "success") {
      await api("/backups/restore", {
        method: "POST",
        body: JSON.stringify({ key: uploaded.data.key }),
      });
    }
    // Alternative: direct restore from uploaded content
    await fetch(API + "/backups/restore-upload", {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        Authorization: "Bearer " + token,
      },
      body: sql,
    });
    e.target.value = "";
    load();
  };
  const fmtSize = (b: number) =>
    b > 1024 * 1024
      ? (b / 1024 / 1024).toFixed(1) + " MB"
      : (b / 1024).toFixed(0) + " KB";

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-[#dae2fd]">
          {t("backup.title")}
        </h3>
        <div className="flex gap-2">
          <button
            onClick={() => fileRef.current?.click()}
            className="text-xs font-bold text-emerald-600 dark:text-emerald-400"
          >
            {t("backup.upload")}
          </button>
          <button
            onClick={create}
            disabled={creating}
            className="text-xs font-bold text-blue-600 dark:text-[#8ed5ff] disabled:opacity-50"
          >
            {creating ? t("backup.creating") : t("backup.create")}
          </button>
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".sql"
        onChange={uploadRestore}
        className="hidden"
      />
      {loading ? (
        <p className="text-xs text-slate-500 dark:text-[#87929a]">
          {t("email.loading")}
        </p>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] divide-y divide-slate-100 dark:divide-[#2d3449]">
          {backups.map((b) => (
            <div key={b.key} className="p-3">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-[#dae2fd] truncate">
                  {b.name}
                </p>
                <span className="text-[10px] text-slate-400 dark:text-[#87929a] shrink-0">
                  {fmtSize(b.size)}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-[#87929a] mb-2">
                {shortDate(b.createdAt)}
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => restore(b.key)}
                  className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400"
                >
                  {t("backup.restore")}
                </button>
                <button
                  onClick={() => download(b.key, b.name)}
                  className="text-[11px] font-bold text-blue-600 dark:text-[#8ed5ff]"
                >
                  {t("backup.download")}
                </button>
                <button
                  onClick={() => remove(b.key)}
                  className="text-[11px] font-bold text-red-500"
                >
                  {t("manage.delete")}
                </button>
              </div>
            </div>
          ))}
          {backups.length === 0 && (
            <p className="p-3 text-xs text-slate-500 dark:text-[#87929a]">
              {t("backup.none")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function CreateAliasSheet({
  type,
  onClose,
  onCreated,
}: {
  type: AliasType;
  onClose: () => void;
  onCreated: (alias: Alias) => void;
}) {
  const [mode, setMode] = useState<"random" | "custom">("random");
  const [prefix, setPrefix] = useState("");
  const [forwardingAddress, setForwardingAddress] = useState("");
  const [fwdOptions, setFwdOptions] = useState<string[]>([]);
  const [duration, setDuration] = useState("1440");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isDisposable = type === "disposable";
  useEffect(() => {
    if (!isDisposable)
      api<any[]>("/forwarding-addresses").then((r) => {
        const emails = (r.data || []).map((x: any) => x.email);
        setFwdOptions(emails);
        if (emails.length > 0) setForwardingAddress(emails[0]);
      });
  }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const payload: Record<string, unknown> = { type };
    if (mode === "custom") payload.prefix = prefix.trim();
    if (!isDisposable) payload.forwardingAddress = forwardingAddress.trim();
    if (isDisposable && duration) payload.duration = Number(duration);
    const res = await api<Alias>("/aliases", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (res.status === "success" && res.data) onCreated(res.data);
    else {
      setError(res.error?.message || "Failed to create");
      setBusy(false);
    }
  };
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-2xl rounded-b-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-[#dae2fd]">
            {t("alias.create")}
          </h2>
          <button
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 dark:bg-[#222a3d] text-slate-500 dark:text-[#87929a] text-sm font-bold"
          >
            &times;
          </button>
        </div>
        <form onSubmit={submit} className="space-y-4">
          {/* Random/Custom toggle */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-[#222a3d] p-1">
            <button
              type="button"
              onClick={() => setMode("random")}
              className={cx(
                "rounded-md px-3 py-2 text-sm font-bold transition",
                mode === "random"
                  ? "bg-white dark:bg-[#131b2e] text-slate-900 dark:text-[#dae2fd] shadow-sm"
                  : "text-slate-500 dark:text-[#87929a]",
              )}
            >
              {t("create.random")}
            </button>
            <button
              type="button"
              onClick={() => setMode("custom")}
              className={cx(
                "rounded-md px-3 py-2 text-sm font-bold transition",
                mode === "custom"
                  ? "bg-white dark:bg-[#131b2e] text-slate-900 dark:text-[#dae2fd] shadow-sm"
                  : "text-slate-500 dark:text-[#87929a]",
              )}
            >
              {t("create.custom")}
            </button>
          </div>
          {mode === "custom" && (
            <Field
              label={t("create.prefix")}
              placeholder="e.g. shop-alerts"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value.toLowerCase())}
              required
            />
          )}
          {!isDisposable &&
            (() => {
              if (fwdOptions.length === 0)
                return (
                  <p className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/30 px-4 py-3 text-sm text-amber-700 dark:text-amber-400">
                    {t("create.noForwarding")}
                  </p>
                );
              return (
                <label className="block">
                  <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#b9c8de]">
                    {t("create.forwarding")}
                  </span>
                  <select
                    value={forwardingAddress}
                    onChange={(e) => setForwardingAddress(e.target.value)}
                    required
                    className="min-h-12 w-full rounded-xl border border-slate-200 dark:border-[#3e484f] bg-slate-50 dark:bg-[#222a3d] px-4 text-[16px] text-slate-900 dark:text-[#dae2fd] outline-none focus:border-blue-500 dark:focus:border-[#38bdf8]"
                  >
                    {fwdOptions.map((e) => (
                      <option key={e} value={e}>
                        {e}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })()}
          {isDisposable && (
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#b9c8de]">
                Duration
              </span>
              <select
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="min-h-12 w-full rounded-xl border border-slate-200 dark:border-[#3e484f] bg-slate-50 dark:bg-[#222a3d] px-4 text-[16px] text-slate-900 dark:text-[#dae2fd] outline-none focus:border-blue-500 dark:focus:border-[#38bdf8]"
              >
                <option value="15">15 minutes</option>
                <option value="60">1 hour</option>
                <option value="1440">24 hours</option>
                <option value="10080">7 days</option>
              </select>
            </label>
          )}
          {error && (
            <p className="rounded-xl bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm font-semibold text-red-700 dark:text-[#ffb4ab]">
              {error}
            </p>
          )}
          <PrimaryButton
            type="submit"
            disabled={busy || (!isDisposable && !forwardingAddress)}
            tone={isDisposable ? "green" : "blue"}
            className="w-full"
          >
            {busy ? t("create.creating") : t("create.submit")}
          </PrimaryButton>
        </form>
      </div>
    </div>
  );
}

function AliasManageSheet({
  alias,
  onClose,
  onChanged,
}: {
  alias: Alias;
  onClose: () => void;
  onChanged: () => void;
}) {
  const isDisposable = alias.type === "disposable";
  const [forwardingAddress, setForwardingAddress] = useState(
    alias.forwardingAddress || "",
  );
  const [forwardingEnabled, setForwardingEnabled] = useState(
    alias.forwardingEnabled !== false,
  );
  const [aliasActive, setAliasActive] = useState(alias.status === "active");
  const [fwdOptions, setFwdOptions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const address = alias.prefix + "@" + alias.domain;
  useEffect(() => {
    if (!isDisposable)
      api<any[]>("/forwarding-addresses").then((r) =>
        setFwdOptions((r.data || []).map((x: any) => x.email)),
      );
  }, []);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await api<Alias>("/aliases/" + alias.id, {
      method: "PUT",
      body: JSON.stringify({
        forwardingAddress: isDisposable ? "" : forwardingAddress.trim(),
        forwardingEnabled,
      }),
    });
    if (res.status === "success") onChanged();
    else {
      setError(res.error?.message || "Failed to update");
      setBusy(false);
    }
  };
  const toggleForwarding = async () => {
    const next = !forwardingEnabled;
    setForwardingEnabled(next);
    await api("/aliases/" + alias.id, {
      method: "PUT",
      body: JSON.stringify({ forwardingEnabled: next }),
    });
  };
  const toggleAlias = async () => {
    const next = !aliasActive;
    setAliasActive(next);
    await api("/aliases/" + alias.id, {
      method: "PUT",
      body: JSON.stringify({ status: next ? "active" : "inactive" }),
    });
    onChanged();
  };
  const remove = async () => {
    if (!(await confirmModal(t("confirm.delete.alias")))) return;
    setBusy(true);
    setError("");
    const res = await api("/aliases/" + alias.id, { method: "DELETE" });
    if (res.status === "success") onChanged();
    else {
      setError(res.error?.message || "Failed to delete");
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-2xl rounded-b-xl border border-slate-200 dark:border-[#2d3449] bg-white dark:bg-[#131b2e] p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-[#87929a]">
            {t("nav.settings")}
          </p>
          <button
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 dark:bg-[#222a3d] text-slate-500 dark:text-[#87929a] text-sm font-bold"
          >
            &times;
          </button>
        </div>
        <p className="text-base font-bold text-slate-900 dark:text-[#dae2fd] truncate mb-4">
          {address}
        </p>

        <div className="flex items-center justify-between mb-3 rounded-lg bg-slate-50 dark:bg-[#222a3d] px-3 py-2">
          <span className="text-xs font-semibold text-slate-600 dark:text-[#bdc8d1]">
            {aliasActive
              ? t("manage.alias.active")
              : t("manage.alias.inactive")}
          </span>
          <button
            type="button"
            onClick={toggleAlias}
            className={cx(
              "relative w-10 h-5 rounded-full transition-colors shrink-0",
              aliasActive ? "bg-emerald-500" : "bg-slate-300 dark:bg-[#3e484f]",
            )}
          >
            <div
              className={cx(
                "absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform",
                aliasActive ? "translate-x-5" : "translate-x-0",
              )}
            />
          </button>
        </div>

        <form onSubmit={save} className="space-y-3">
          {!isDisposable &&
            (() => {
              if (fwdOptions.length === 0)
                return (
                  <Field
                    label={t("create.forwarding")}
                    type="email"
                    placeholder="email@example.com"
                    value={forwardingAddress}
                    onChange={(e) =>
                      setForwardingAddress(e.target.value.toLowerCase())
                    }
                  />
                );
              return (
                <label className="block">
                  <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#b9c8de]">
                    {t("create.forwarding")}
                  </span>
                  <select
                    value={forwardingAddress}
                    onChange={(e) => setForwardingAddress(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-slate-200 dark:border-[#3e484f] bg-slate-50 dark:bg-[#222a3d] px-4 text-[16px] text-slate-900 dark:text-[#dae2fd] outline-none focus:border-blue-500 dark:focus:border-[#38bdf8]"
                  >
                    {fwdOptions.map((e) => (
                      <option key={e} value={e}>
                        {e}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })()}
          {error && (
            <p className="rounded-xl bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm font-semibold text-red-700 dark:text-[#ffb4ab]">
              {error}
            </p>
          )}
          {!isDisposable && (
            <PrimaryButton type="submit" disabled={busy} className="w-full">
              {t("manage.saveAlias")}
            </PrimaryButton>
          )}
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className="w-full min-h-10 rounded-xl border border-red-200 dark:border-red-900/30 text-sm font-bold text-red-600 dark:text-[#ffb4ab] active:scale-[0.98] disabled:opacity-60"
          >
            <Icon name="trash" className="inline h-4 w-4 mr-1" />
            {isDisposable
              ? t("manage.deleteDisposable")
              : t("manage.deleteAlias")}
          </button>
        </form>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("/sw.js").catch(() => {}),
  );
}
