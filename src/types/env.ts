export interface Env {
  DB: D1Database;
  STORAGE: R2Bucket;
  SEND_EMAIL: SendEmail;
  DOMAIN: string;
  MAX_ALIASES: string;
  MAX_DISPOSABLE: string;
  DEFAULT_DISPOSABLE_DURATION: string;
  ENCRYPTION_KEY: string;
  JWT_SECRET: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_JWK: string;
  VAPID_SUBJECT: string;
  TURNSTILE_SECRET_KEY: string;
}
