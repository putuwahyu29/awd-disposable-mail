#!/usr/bin/env node
import { execSync } from 'child_process';
import * as readline from 'readline';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function question(prompt) {
  return new Promise((resolve) => {
    rl.question(prompt, resolve);
  });
}

function validateEmail(email) {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}

function validatePassword(password) {
  const errors = [];
  if (password.length < 8) errors.push('minimal 8 karakter');
  if (!/[A-Z]/.test(password)) errors.push('satu huruf besar');
  if (!/[a-z]/.test(password)) errors.push('satu huruf kecil');
  if (!/[0-9]/.test(password)) errors.push('satu angka');
  if (!/[^A-Za-z0-9]/.test(password)) errors.push('satu karakter spesial');
  return errors;
}

async function main() {
  console.log('🔧 Reset Database & Buat Admin Baru\n');

  // Ask for email
  let email = '';
  while (!email) {
    email = await question('📧 Email admin: ');
    email = email.trim().toLowerCase();
    if (!validateEmail(email)) {
      console.log('❌ Email tidak valid. Coba lagi.\n');
      email = '';
    }
  }

  // Ask for password
  let password = '';
  while (!password) {
    password = await question('🔒 Password (min 8 karakter, huruf besar/kecil, angka, spesial): ');
    const errors = validatePassword(password);
    if (errors.length > 0) {
      console.log(`❌ Password tidak valid. Diperlukan: ${errors.join(', ')}\n`);
      password = '';
    }
  }

  // Confirm password
  const confirmPassword = await question('🔒 Konfirmasi password: ');
  if (password !== confirmPassword) {
    console.log('❌ Password tidak cocok!');
    rl.close();
    process.exit(1);
  }

  rl.close();

  console.log('\n🗑️  Menghapus database lokal...');
  try {
    execSync('rm -rf .wrangler/state/v3/d1/miniflare-D1DatabaseObject/*.sqlite*', { stdio: 'inherit' });
    console.log('✅ Database lokal berhasil dihapus');
  } catch (e) {
    console.log('⚠️  Database tidak ditemukan atau sudah terhapus');
  }

  console.log('\n📦 Menjalankan migrasi database...');
  try {
    execSync('npx wrangler d1 migrations apply disposable-mail --local', { stdio: 'inherit' });
    console.log('✅ Migrasi berhasil dijalankan');
  } catch (e) {
    console.error('❌ Gagal menjalankan migrasi:', e.message);
    process.exit(1);
  }

  console.log('\n👤 Membuat akun admin baru...');
  try {
    execSync(`npm run admin:create -- --email ${email} --password "${password}" --local`, { stdio: 'inherit' });

    console.log('\n✅ Database berhasil direset!');
    console.log('\n📧 Kredensial login:');
    console.log(`   Email: ${email}`);
    console.log(`   Password: ${password}`);
    console.log('\n⚠️  PENTING: Segera ubah password setelah login pertama!');
  } catch (e) {
    console.error('❌ Gagal membuat admin:', e.message);
    process.exit(1);
  }
}

main().catch(console.error);
