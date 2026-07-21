#!/usr/bin/env node
import { execSync } from 'child_process';
import { randomBytes, pbkdf2Sync } from 'crypto';

const args = process.argv.slice(2);

function getArg(name, fallback = null) {
  const idx = args.indexOf(`--${name}`);
  return idx !== -1 ? args[idx + 1] : fallback;
}

function hasFlag(name) {
  return args.includes(`--${name}`);
}

function usage() {
  console.log('Usage: npm run admin:create -- --email admin@example.com --password "StrongPass1!" [--db disposable-mail] [--local]');
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function validatePassword(password) {
  const errors = [];
  if (password.length < 8) errors.push('at least 8 characters');
  if (!/[A-Z]/.test(password)) errors.push('one uppercase letter');
  if (!/[a-z]/.test(password)) errors.push('one lowercase letter');
  if (!/[0-9]/.test(password)) errors.push('one digit');
  if (!/[^A-Za-z0-9]/.test(password)) errors.push('one special character');
  return errors;
}

function hashPassword(password) {
  const iterations = 100000;
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  return `$pbkdf2-sha256$${iterations}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function esc(value) {
  return value.replace(/'/g, "''");
}

function run(cmd) {
  return execSync(cmd, { encoding: 'utf-8' }).trim();
}

const email = normalizeEmail(getArg('email'));
const password = getArg('password');
const dbName = getArg('db', 'disposable-mail');
const remote = !hasFlag('local');

if (!email || !password) {
  usage();
  process.exit(1);
}

const passwordErrors = validatePassword(password);
if (passwordErrors.length > 0) {
  console.error(`Invalid password, required: ${passwordErrors.join(', ')}`);
  process.exit(1);
}

const hash = hashPassword(password);
const remoteFlag = remote ? '--remote' : '';
const countQuery = `npx wrangler d1 execute ${dbName} ${remoteFlag} --command "SELECT COUNT(*) AS count FROM users;" --json`;
const countOut = run(countQuery);
const countJson = JSON.parse(countOut);
const currentCount = Number(countJson?.[0]?.results?.[0]?.count ?? 0);

if (currentCount > 0) {
  console.error('Admin already exists. Reset DB first if you want to recreate admin.');
  process.exit(1);
}

const insertSql = `INSERT INTO users (id, email, password_hash, created_at) VALUES (lower(hex(randomblob(16))), '${esc(email)}', '${esc(hash)}', datetime('now'));`;
run(`npx wrangler d1 execute ${dbName} ${remoteFlag} --command "${insertSql}"`);

const verifyOut = run(`npx wrangler d1 execute ${dbName} ${remoteFlag} --command "SELECT id, email, created_at FROM users LIMIT 1;" --json`);
const verifyJson = JSON.parse(verifyOut);
const admin = verifyJson?.[0]?.results?.[0];

if (!admin?.email) {
  console.error('Failed to verify created admin.');
  process.exit(1);
}

console.log(`Admin created: ${admin.email} (${admin.id})`);
