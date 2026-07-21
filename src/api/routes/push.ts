import { Hono } from 'hono';
import { PushService, type BrowserPushSubscription } from '../../push/service';
import type { Env } from '../../types/env';

const push = new Hono<{ Bindings: Env; Variables: { userId: string; validatedBody: unknown } }>();

push.get('/vapid-public-key', (c) => {
  return c.json({ status: 'success', data: { publicKey: c.env.VAPID_PUBLIC_KEY } });
});

push.post('/subscriptions', async (c) => {
  const userId = c.get('userId');
  const body = c.get('validatedBody') as BrowserPushSubscription | undefined;

  if (!body?.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
    return c.json({ status: 'error', error: { code: 'VALIDATION_ERROR', message: 'Valid push subscription required' } }, 400);
  }

  const service = new PushService(c.env);
  await service.saveSubscription(userId, body, c.req.header('user-agent'));
  return c.json({ status: 'success' });
});

push.delete('/subscriptions', async (c) => {
  const userId = c.get('userId');
  const body = c.get('validatedBody') as { endpoint?: string } | undefined;

  if (!body?.endpoint) {
    return c.json({ status: 'error', error: { code: 'VALIDATION_ERROR', message: 'Subscription endpoint required' } }, 400);
  }

  const service = new PushService(c.env);
  await service.deleteSubscription(userId, body.endpoint);
  return c.json({ status: 'success' });
});

push.post('/test', async (c) => {
  const userId = c.get('userId');
  const service = new PushService(c.env);
  await service.sendToUser(userId, {
    title: 'Awd Mail',
    body: 'Push notification sudah aktif.',
    url: '/#/settings',
  });
  return c.json({ status: 'success' });
});

export { push };
