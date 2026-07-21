import { Hono } from 'hono';
import { WebhookService } from '../../webhook/service';
import type { Env } from '../../types/env';

const webhooks = new Hono<{ Bindings: Env; Variables: { userId: string; validatedBody: unknown } }>();

webhooks.get('/', async (c) => {
  const userId = c.get('userId');
  const service = new WebhookService(c.env.DB);
  const list = await service.list(userId);
  return c.json({ status: 'success', data: list });
});

webhooks.post('/', async (c) => {
  const userId = c.get('userId');
  const body = c.get('validatedBody') as { url?: string } | undefined;

  if (!body?.url) {
    return c.json({ status: 'error', error: { code: 'VALIDATION_ERROR', message: 'URL required' } }, 400);
  }

  try {
    const service = new WebhookService(c.env.DB);
    const webhook = await service.register(userId, body.url);
    return c.json({ status: 'success', data: webhook }, 201);
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Failed to register webhook';
    return c.json({ status: 'error', error: { code: 'VALIDATION_ERROR', message: msg } }, 400);
  }
});

webhooks.delete('/:id', async (c) => {
  const userId = c.get('userId');
  const service = new WebhookService(c.env.DB);
  await service.delete(userId, c.req.param('id'));
  return c.json({ status: 'success' });
});

export { webhooks };
