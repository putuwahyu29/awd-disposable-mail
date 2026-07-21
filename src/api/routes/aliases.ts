import { Hono } from 'hono';
import { AliasService, AliasError } from '../../alias/service';
import type { Env } from '../../types/env';

const aliases = new Hono<{ Bindings: Env; Variables: { userId: string; validatedBody: unknown } }>();

aliases.post('/', async (c) => {
  const userId = c.get('userId');
  const body = c.get('validatedBody') as { prefix?: string; type?: string; forwardingAddress?: string; duration?: number } | undefined;
  if (!body?.type || !['permanent', 'disposable'].includes(body.type)) {
    return c.json({ status: 'error', error: { code: 'VALIDATION_ERROR', message: 'Valid type (permanent/disposable) required' } }, 400);
  }

  try {
    const service = new AliasService(c.env, userId);
    const alias = await service.create({ prefix: body.prefix, type: body.type as 'permanent' | 'disposable', forwardingAddress: body.forwardingAddress, duration: body.duration });
    return c.json({ status: 'success', data: alias }, 201);
  } catch (e) {
    if (e instanceof AliasError) return c.json({ status: 'error', error: { code: e.code, message: e.message } }, 400);
    throw e;
  }
});

aliases.get('/', async (c) => {
  const userId = c.get('userId');
  const page = parseInt(c.req.query('page') ?? '1', 10);
  const perPage = parseInt(c.req.query('perPage') ?? '20', 10);
  const type = c.req.query('type') as 'permanent' | 'disposable' | undefined;
  const status = c.req.query('status') as 'active' | 'inactive' | 'expired' | undefined;

  const service = new AliasService(c.env, userId);
  const result = await service.list({ page, perPage, type, status });
  return c.json({ status: 'success', data: result.data, pagination: result.pagination });
});

aliases.get('/:id', async (c) => {
  const userId = c.get('userId');
  const service = new AliasService(c.env, userId);
  const alias = await service.getById(c.req.param('id'));
  if (!alias) return c.json({ status: 'error', error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
  return c.json({ status: 'success', data: alias });
});

aliases.put('/:id', async (c) => {
  const userId = c.get('userId');
  const body = c.get('validatedBody') as { forwardingAddress?: string; status?: string } | undefined;

  try {
    const service = new AliasService(c.env, userId);
    const alias = await service.update(c.req.param('id'), { forwardingAddress: body?.forwardingAddress, status: body?.status as 'active' | 'inactive' | undefined });
    return c.json({ status: 'success', data: alias });
  } catch (e) {
    if (e instanceof AliasError) return c.json({ status: 'error', error: { code: e.code, message: e.message } }, e.code === 'NOT_FOUND' ? 404 : 400);
    throw e;
  }
});

aliases.delete('/:id', async (c) => {
  const userId = c.get('userId');
  try {
    const service = new AliasService(c.env, userId);
    const aliasId = c.req.param('id');
    await service.delete(aliasId);
    // Clean up all emails for this alias
    const { MailService } = await import('../../mail/service');
    const mailService = new MailService(c.env.DB, c.env.STORAGE, c.env.ENCRYPTION_KEY);
    const emails = await c.env.DB.prepare('SELECT id FROM emails WHERE alias_id = ?').bind(aliasId).all<{ id: string }>();
    for (const email of emails.results || []) {
      await mailService.deleteMessage(email.id);
    }
    return c.json({ status: 'success' });
  } catch (e) {
    if (e instanceof AliasError) return c.json({ status: 'error', error: { code: e.code, message: e.message } }, 404);
    throw e;
  }
});

aliases.post('/:id/extend', async (c) => {
  const userId = c.get('userId');
  const body = c.get('validatedBody') as { duration?: number } | undefined;

  try {
    const service = new AliasService(c.env, userId);
    const alias = await service.extend(c.req.param('id'), body?.duration);
    return c.json({ status: 'success', data: alias });
  } catch (e) {
    if (e instanceof AliasError) return c.json({ status: 'error', error: { code: e.code, message: e.message } }, e.code === 'NOT_FOUND' ? 404 : 400);
    throw e;
  }
});

// Quick create disposable
aliases.post('/disposable', async (c) => {
  const userId = c.get('userId');
  const body = c.get('validatedBody') as { duration?: number } | undefined;

  try {
    const service = new AliasService(c.env, userId);
    const alias = await service.create({ type: 'disposable', duration: body?.duration });
    return c.json({ status: 'success', data: alias }, 201);
  } catch (e) {
    if (e instanceof AliasError) return c.json({ status: 'error', error: { code: e.code, message: e.message } }, 400);
    throw e;
  }
});

export { aliases };
