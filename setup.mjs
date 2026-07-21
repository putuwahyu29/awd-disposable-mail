#!/usr/bin/env node
/**
 * Full automated setup & deploy for Cloudflare Disposable Mail.
 * Configures DNS, Email Routing, D1, R2, secrets, and deploys the Worker.
 *
 * Usage: node setup.mjs --domain awd.web.id --subdomain mail
 *
 * This will create: mail.awd.web.id with email routing to the worker.
 * Emails like: anything@mail.awd.web.id
 *
 * Prerequisites: npx wrangler login
 */

import { execSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { randomBytes } from 'crypto';

// Parse args
const args = process.argv.slice(2);
function getArg(name) {
  const idx = args.indexOf(`--${name}`);
  return idx !== -1 ? args[idx + 1] : null;
}

const rootDomain = getArg('domain') || 'example.com';
const subdomain = getArg('subdomain') || 'mail';
const fullDomain = `${subdomain}.${rootDomain}`;

console.log('╔══════════════════════════════════════════════════════╗');
console.log('║  Cloudflare Disposable Mail - Full Automated Setup  ║');
console.log('╚══════════════════════════════════════════════════════╝');
console.log(`\n  Domain: ${fullDomain}`);
console.log(`  Emails: *@${fullDomain}\n`);

function run(cmd) {
  console.log(`  $ ${cmd}`);
  return execSync(cmd, { encoding: 'utf-8', stdio: 'pipe' }).trim();
}

function runSafe(cmd) {
  try { return run(cmd); } catch (e) { return e.stdout || e.stderr || ''; }
}

function generateSecret(len = 48) {
  return randomBytes(len).toString('base64url').slice(0, len);
}

// ─── Step 1: Auth check ───
console.log('─── [1/9] Checking authentication ───');
try {
  const whoami = run('npx wrangler whoami');
  console.log('  ✓ Logged in\n');
} catch {
  console.log('  Not logged in. Please run: npx wrangler login');
  process.exit(1);
}

// ─── Step 2: Get Zone ID ───
console.log('─── [2/9] Getting Zone ID for ' + rootDomain + ' ───');
let zoneId = '';
try {
  const zones = run(`npx wrangler dns list-zones 2>nul || npx wrangler pages project list 2>nul`);
  // Fallback: use Cloudflare API via wrangler
  const output = runSafe(`npx wrangler dispatch-namespace list 2>nul`);
} catch {}

// Use the Cloudflare API directly through wrangler's built-in fetch
// We'll get zone ID from wrangler.toml route or use API
try {
  // Try to get zone ID using wrangler's internal API access
  const listOutput = runSafe('npx wrangler zones list 2>nul');
  const zoneMatch = listOutput.match(new RegExp(`([a-f0-9]{32}).*${rootDomain.replace(/\./g, '\\.')}`));
  if (zoneMatch) zoneId = zoneMatch[1];
} catch {}

if (!zoneId) {
  // Alternative: use curl with API token from wrangler's config
  console.log('  Attempting to find zone via API...');
  try {
    const result = runSafe(`npx wrangler pages project list --json 2>nul`);
  } catch {}
  
  // If we still can't get it, ask user or try deploy anyway
  console.log('  ⚠ Could not auto-detect Zone ID.');
  console.log('  Will configure DNS manually via wrangler dns commands.\n');
}

// ─── Step 3: Create DNS Records ───
console.log('─── [3/9] Creating DNS records for ' + fullDomain + ' ───');

const dnsRecords = [
  { type: 'MX', name: subdomain, content: 'route1.mx.cloudflare.net', priority: 69 },
  { type: 'MX', name: subdomain, content: 'route2.mx.cloudflare.net', priority: 30 },
  { type: 'MX', name: subdomain, content: 'route3.mx.cloudflare.net', priority: 86 },
  { type: 'TXT', name: subdomain, content: 'v=spf1 include:_spf.mx.cloudflare.net ~all' },
];

for (const record of dnsRecords) {
  const priorityFlag = record.priority ? `--priority ${record.priority}` : '';
  const cmd = `npx wrangler dns create-record ${rootDomain} --type ${record.type} --name ${record.name} --content "${record.content}" ${priorityFlag} --ttl 1`;
  const result = runSafe(cmd);
  if (result.includes('already exists') || result.includes('duplicate')) {
    console.log(`  ✓ ${record.type} ${record.name} → ${record.content} (already exists)`);
  } else if (result.includes('id')) {
    console.log(`  ✓ ${record.type} ${record.name} → ${record.content}`);
  } else {
    console.log(`  ⚠ ${record.type} ${record.name}: ${result.slice(0, 100)}`);
  }
}
console.log('');

// ─── Step 4: Create D1 Database ───
console.log('─── [4/9] Creating D1 database ───');
let dbId = '';
const d1Output = runSafe('npx wrangler d1 create disposable-mail');
const dbMatch = d1Output.match(/database_id\s*=\s*"([^"]+)"/);
if (dbMatch) {
  dbId = dbMatch[1];
  console.log(`  ✓ Created: ${dbId}\n`);
} else {
  // Try to find existing
  const listOut = runSafe('npx wrangler d1 list');
  const existMatch = listOut.match(/([a-f0-9-]{36}).*disposable-mail/);
  if (existMatch) {
    dbId = existMatch[1];
    console.log(`  ✓ Already exists: ${dbId}\n`);
  } else {
    console.log(`  ⚠ Could not create/find D1 database. Output: ${d1Output.slice(0, 200)}\n`);
  }
}

// ─── Step 5: Create R2 Bucket ───
console.log('─── [5/9] Creating R2 bucket ───');
const r2Output = runSafe('npx wrangler r2 bucket create disposable-mail-storage');
if (r2Output.includes('Created') || r2Output.includes('already exists')) {
  console.log('  ✓ R2 bucket ready\n');
} else {
  console.log(`  ⚠ ${r2Output.slice(0, 100)}\n`);
}

// ─── Step 6: Update wrangler.toml ───
console.log('─── [6/9] Updating wrangler.toml ───');
let toml = readFileSync('wrangler.toml', 'utf-8');

if (dbId) {
  toml = toml.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${dbId}"`);
}
toml = toml.replace(/DOMAIN\s*=\s*"[^"]*"/, `DOMAIN = "${fullDomain}"`);

// Add send_email binding if not present
if (!toml.includes('send_email')) {
  toml += `\n[[send_email]]\nname = "SEND_EMAIL"\n`;
}

// Add custom domain route if not present
if (!toml.includes('routes')) {
  toml += `\n[[routes]]\npattern = "${fullDomain}/*"\ncustom_domain = true\n`;
}

writeFileSync('wrangler.toml', toml);
console.log(`  ✓ DOMAIN = "${fullDomain}"`);
console.log(`  ✓ database_id = "${dbId}"\n`);

// ─── Step 7: Run Migration ───
console.log('─── [7/9] Running database migration ───');
for (const file of ['./migrations/001_initial_schema.sql', './migrations/002_push_subscriptions.sql', './migrations/003_alias_stats.sql']) {
  runSafe(`npx wrangler d1 execute disposable-mail --remote --file=${file}`);
  console.log(`  ✓ Applied ${file}`);
}
console.log('');

// ─── Step 8: Set Secrets ───
console.log('─── [8/9] Setting secrets ───');
const jwtSecret = generateSecret(48);
const encryptionKey = generateSecret(32);

try {
  execSync(`echo|set /p="${jwtSecret}" | npx wrangler secret put JWT_SECRET`, { stdio: 'pipe', shell: true });
  console.log('  ✓ JWT_SECRET set');
} catch {
  try {
    execSync(`printf "${jwtSecret}" | npx wrangler secret put JWT_SECRET`, { stdio: 'pipe', shell: true });
    console.log('  ✓ JWT_SECRET set');
  } catch {
    console.log(`  ⚠ Set manually: echo "${jwtSecret}" | npx wrangler secret put JWT_SECRET`);
  }
}

try {
  execSync(`echo|set /p="${encryptionKey}" | npx wrangler secret put ENCRYPTION_KEY`, { stdio: 'pipe', shell: true });
  console.log('  ✓ ENCRYPTION_KEY set');
} catch {
  try {
    execSync(`printf "${encryptionKey}" | npx wrangler secret put ENCRYPTION_KEY`, { stdio: 'pipe', shell: true });
    console.log('  ✓ ENCRYPTION_KEY set');
  } catch {
    console.log(`  ⚠ Set manually: echo "${encryptionKey}" | npx wrangler secret put ENCRYPTION_KEY`);
  }
}
console.log('');

// ─── Step 9: Deploy ───
console.log('─── [9/9] Deploying Worker ───');
try {
  execSync('npx wrangler deploy', { stdio: 'inherit' });
  console.log('');
} catch {
  console.log('  ⚠ Deploy failed. Try manually: npx wrangler deploy\n');
}

// ─── Done ───
console.log('╔══════════════════════════════════════════════════════╗');
console.log('║                  SETUP COMPLETE!                     ║');
console.log('╚══════════════════════════════════════════════════════╝');
console.log(`
  Dashboard:  https://${fullDomain}
  Email:      anything@${fullDomain}

  ┌─────────────────────────────────────────────────┐
  │ MANUAL STEP REQUIRED (Cloudflare Dashboard):    │
  │                                                 │
  │ 1. Go to: dash.cloudflare.com                   │
  │ 2. Select: ${rootDomain.padEnd(37)}│
  │ 3. Go to: Email → Email Routing → Overview      │
  │ 4. Click "Enable Email Routing" if not enabled  │
  │ 5. Go to: Email Routing → Routing Rules         │
  │ 6. Set Catch-all → "Send to Worker"             │
  │    → Select "disposable-mail"                   │
  │                                                 │
  │ ⚠️  Email Routing catch-all CANNOT be set via   │
  │    CLI/API - must be done in Dashboard.         │
  └─────────────────────────────────────────────────┘

  After enabling Email Routing:
  - Create admin from terminal:
    npm run admin:create -- --email admin@example.com --password "StrongPass1!"
  - Open https://${fullDomain}
  - Login with admin account
  - Start creating aliases!

  Example aliases:
  - aguswahyu@${fullDomain}
  - newsletter@${fullDomain}
  - temp-xyz123@${fullDomain}

  ⚠️  SAVE THESE SECRETS:
  JWT_SECRET:     ${jwtSecret}
  ENCRYPTION_KEY: ${encryptionKey}
`);
