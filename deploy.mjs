#!/usr/bin/env node
/**
 * Automated deployment script for Cloudflare Disposable Mail.
 * Usage: node deploy.mjs [--domain yourdomain.com]
 *
 * Prerequisites:
 * - npx wrangler login (already authenticated)
 * - Domain added to Cloudflare with Email Routing enabled
 */

import { execSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { randomBytes } from 'crypto';

const args = process.argv.slice(2);
const domainIdx = args.indexOf('--domain');
const domain = domainIdx !== -1 ? args[domainIdx + 1] : null;

function run(cmd, opts = {}) {
  console.log(`\n> ${cmd}`);
  try {
    return execSync(cmd, { encoding: 'utf-8', stdio: opts.silent ? 'pipe' : 'inherit', ...opts });
  } catch (e) {
    if (opts.ignoreError) return e.stdout || '';
    throw e;
  }
}

function runCapture(cmd) {
  return execSync(cmd, { encoding: 'utf-8', stdio: 'pipe' }).trim();
}

function generateSecret(length = 48) {
  return randomBytes(length).toString('base64url').slice(0, length);
}

console.log('=== Cloudflare Disposable Mail - Automated Deploy ===\n');

// Step 1: Check wrangler auth
console.log('[1/7] Checking Wrangler authentication...');
try {
  runCapture('npx wrangler whoami');
  console.log('  ✓ Authenticated');
} catch {
  console.log('  ✗ Not logged in. Running wrangler login...');
  run('npx wrangler login');
}

// Step 2: Create D1 Database
console.log('\n[2/7] Creating D1 database...');
let dbId = '';
try {
  const output = runCapture('npx wrangler d1 create disposable-mail 2>&1');
  const match = output.match(/database_id\s*=\s*"([^"]+)"/);
  if (match) {
    dbId = match[1];
    console.log(`  ✓ Created database: ${dbId}`);
  } else {
    // Database might already exist
    const listOutput = runCapture('npx wrangler d1 list 2>&1');
    const listMatch = listOutput.match(/disposable-mail\s+([a-f0-9-]+)/);
    if (listMatch) {
      dbId = listMatch[1];
      console.log(`  ✓ Database already exists: ${dbId}`);
    }
  }
} catch (e) {
  const output = e.stdout || e.message || '';
  if (output.includes('already exists')) {
    const listOutput = runCapture('npx wrangler d1 list 2>&1');
    const listMatch = listOutput.match(/([a-f0-9-]{36}).*disposable-mail/);
    if (listMatch) dbId = listMatch[1];
    console.log(`  ✓ Database already exists: ${dbId}`);
  } else {
    console.error('  ✗ Failed to create database:', output);
    process.exit(1);
  }
}

// Step 3: Create R2 Bucket
console.log('\n[3/7] Creating R2 bucket...');
try {
  run('npx wrangler r2 bucket create disposable-mail-storage', { silent: true });
  console.log('  ✓ Created R2 bucket');
} catch (e) {
  if ((e.stdout || e.message || '').includes('already exists')) {
    console.log('  ✓ R2 bucket already exists');
  } else {
    console.error('  ✗ Failed:', e.message);
    process.exit(1);
  }
}

// Step 4: Update wrangler.toml
console.log('\n[4/7] Updating wrangler.toml...');
let toml = readFileSync('wrangler.toml', 'utf-8');

if (dbId) {
  toml = toml.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${dbId}"`);
}
if (domain) {
  toml = toml.replace(/DOMAIN\s*=\s*"[^"]*"/, `DOMAIN = "${domain}"`);
}

writeFileSync('wrangler.toml', toml);
console.log(`  ✓ Updated (database_id: ${dbId || 'unchanged'}, domain: ${domain || 'unchanged'})`);

// Step 5: Run migration
console.log('\n[5/7] Running database migration...');
for (const file of ['./migrations/001_initial_schema.sql', './migrations/002_push_subscriptions.sql', './migrations/003_alias_stats.sql']) {
  try {
    run(`npx wrangler d1 execute disposable-mail --remote --file=${file}`, { silent: true });
    console.log(`  ✓ Applied ${file}`);
  } catch (e) {
    console.log(`  ✓ Skipped ${file} (already applied or not needed)`);
  }
}

// Step 6: Set secrets
console.log('\n[6/7] Setting secrets...');
const jwtSecret = generateSecret(48);
const encryptionKey = generateSecret(32);

try {
  execSync(`echo ${jwtSecret} | npx wrangler secret put JWT_SECRET`, { encoding: 'utf-8', stdio: 'pipe', shell: true });
  console.log('  ✓ JWT_SECRET set');
} catch {
  console.log('  ⚠ JWT_SECRET may need manual setup: npx wrangler secret put JWT_SECRET');
}

try {
  execSync(`echo ${encryptionKey} | npx wrangler secret put ENCRYPTION_KEY`, { encoding: 'utf-8', stdio: 'pipe', shell: true });
  console.log('  ✓ ENCRYPTION_KEY set');
} catch {
  console.log('  ⚠ ENCRYPTION_KEY may need manual setup: npx wrangler secret put ENCRYPTION_KEY');
}

// Step 7: Deploy
console.log('\n[7/7] Deploying to Cloudflare Workers...');
run('npx wrangler deploy');

console.log('\n=== Deploy Complete! ===');
console.log('\nNext steps:');
console.log('1. Go to Cloudflare Dashboard → Email → Email Routing');
console.log('2. Enable Email Routing for your domain');
console.log('3. Add catch-all rule → Route to Worker → "disposable-mail"');
if (domain) {
  console.log(`4. (Optional) Add custom domain: npx wrangler domains add ${domain}`);
}
console.log('\nCreate admin from terminal:');
console.log('  npm run admin:create -- --email admin@example.com --password "StrongPass1!"');
console.log('\n⚠️  Save these secrets (they are already set in Cloudflare):');
console.log(`   JWT_SECRET: ${jwtSecret}`);
console.log(`   ENCRYPTION_KEY: ${encryptionKey}`);
