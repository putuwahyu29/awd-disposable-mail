import { Hono } from 'hono';
import { BackupService } from '../../backup/service';
import type { Env } from '../../types/env';

const backups = new Hono<{ Bindings: Env; Variables: { userId: string; validatedBody: unknown } }>();

backups.post('/', async (c) => {
  const body = c.get('validatedBody') as { label?: string } | undefined;
  const svc = new BackupService(c.env.DB, c.env.STORAGE);
  const meta = await svc.create(body?.label);
  return c.json({ status: 'success', data: meta });
});

backups.get('/', async (c) => {
  const svc = new BackupService(c.env.DB, c.env.STORAGE);
  const list = await svc.list();
  return c.json({ status: 'success', data: list });
});

backups.get('/:key{.+}', async (c) => {
  const key = c.req.param('key');
  const svc = new BackupService(c.env.DB, c.env.STORAGE);
  const sql = await svc.get(key);
  if (!sql) return c.json({ status: 'error', error: { message: 'Not found' } }, 404);
  return new Response(sql, { headers: { 'Content-Type': 'application/sql', 'Content-Disposition': `attachment; filename="${key.split('/').pop()}"` } });
});

backups.post('/restore', async (c) => {
  const body = c.get('validatedBody') as { key?: string } | undefined;
  if (!body?.key) return c.json({ status: 'error', error: { message: 'Backup key required' } }, 400);
  const svc = new BackupService(c.env.DB, c.env.STORAGE);
  try {
    const result = await svc.restore(body.key);
    return c.json({ status: 'success', data: result });
  } catch (e: any) {
    return c.json({ status: 'error', error: { message: e.message } }, 400);
  }
});

backups.post('/restore-upload', async (c) => {
  const sql = await c.req.text();
  if (!sql) return c.json({ status: 'error', error: { message: 'No SQL content' } }, 400);
  const svc = new BackupService(c.env.DB, c.env.STORAGE);
  try {
    const result = await svc.restoreFromSql(sql);
    return c.json({ status: 'success', data: result });
  } catch (e: any) {
    return c.json({ status: 'error', error: { message: e.message } }, 400);
  }
});

backups.delete('/:key{.+}', async (c) => {
  const key = c.req.param('key');
  const svc = new BackupService(c.env.DB, c.env.STORAGE);
  await svc.delete(key);
  return c.json({ status: 'success' });
});

export { backups };
