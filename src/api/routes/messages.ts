import { Hono } from 'hono';
import { MailService } from '../../mail/service';
import { RateLimiterService } from '../../ratelimit/service';
import { AliasService } from '../../alias/service';
import { sendEmail } from '../../mail/sender';
import type { Env } from '../../types/env';

const messages = new Hono<{ Bindings: Env; Variables: { userId: string; validatedBody: unknown } }>();

messages.get('/:aliasId/messages', async (c) => {
  const page = parseInt(c.req.query('page') ?? '1', 10);
  const perPage = parseInt(c.req.query('perPage') ?? '20', 10);

  const mailService = new MailService(c.env.DB, c.env.STORAGE, c.env.ENCRYPTION_KEY);
  const result = await mailService.getMessages(c.req.param('aliasId'), { page, perPage });
  return c.json({ status: 'success', data: result.data, pagination: result.pagination });
});

messages.get('/:aliasId/messages/:messageId', async (c) => {
  const mailService = new MailService(c.env.DB, c.env.STORAGE, c.env.ENCRYPTION_KEY);
  const result = await mailService.getMessage(c.req.param('messageId'));
  if (!result) return c.json({ status: 'error', error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
  return c.json({ status: 'success', data: result });
});

messages.get('/:aliasId/messages/:messageId/attachments/:attachmentId', async (c) => {
  const mailService = new MailService(c.env.DB, c.env.STORAGE, c.env.ENCRYPTION_KEY);
  const result = await mailService.getAttachment(c.req.param('attachmentId'));
  if (!result) return c.json({ status: 'error', error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);

  return new Response(result.data, {
    headers: {
      'Content-Type': result.attachment.mimeType,
      'Content-Disposition': `attachment; filename="${result.attachment.filename}"`,
      'Content-Length': String(result.attachment.size),
    },
  });
});

messages.post('/:aliasId/messages/send', async (c) => {
  const aliasId = c.req.param('aliasId');
  const body = c.get('validatedBody') as {
    to?: string[];
    cc?: string[];
    bcc?: string[];
    subject?: string;
    html?: string;
    text?: string;
    replyToMessageId?: string;
  } | undefined;
  const userId = c.get('userId');

  if (!body?.to?.length) {
    return c.json({ status: 'error', error: { code: 'VALIDATION_ERROR', message: 'At least one recipient required' } }, 400);
  }

  // Check send rate limit
  const rateLimiter = new RateLimiterService(c.env.DB);
  const rateCheck = await rateLimiter.checkSendRate(aliasId);
  if (!rateCheck.allowed) {
    return c.json({ status: 'error', error: { code: 'RATE_LIMITED', message: 'Send rate limit exceeded' } }, 429, { 'Retry-After': String(rateCheck.retryAfter ?? 3600) });
  }

  const mailService = new MailService(c.env.DB, c.env.STORAGE, c.env.ENCRYPTION_KEY);
  const aliasService = new AliasService(c.env, userId);
  const alias = await aliasService.getById(aliasId);
  if (!alias) {
    return c.json({ status: 'error', error: { code: 'NOT_FOUND', message: 'Alias not found' } }, 404);
  }
  if (alias.type !== 'permanent') {
    return c.json({ status: 'error', error: { code: 'INVALID_ALIAS_TYPE', message: 'Disposable addresses cannot send email' } }, 400);
  }
  if (alias.status !== 'active') {
    return c.json({ status: 'error', error: { code: 'INACTIVE_ALIAS', message: 'Alias is not active' } }, 400);
  }

  const sendRequest = {
    aliasId,
    to: body.to,
    cc: body.cc,
    bcc: body.bcc,
    subject: body.subject ?? '',
    html: body.html,
    text: body.text,
    inReplyTo: body.replyToMessageId || undefined,
  };
  const validationError = mailService.validateSendRequest(sendRequest);
  if (validationError) {
    return c.json({ status: 'error', error: { code: 'VALIDATION_ERROR', message: validationError } }, 400);
  }

  const aliasAddress = `${alias.prefix}@${alias.domain}`;
  try {
    await sendEmail(c.env.SEND_EMAIL, aliasAddress, sendRequest);
  } catch (err: any) {
    const msg = err?.message || 'Failed to send email';
    if (msg.includes('not verified') || msg.includes('destination')) {
      return c.json({ status: 'error', error: { code: 'DESTINATION_NOT_VERIFIED', message: 'Recipient address must be a verified destination in Email Routing settings' } }, 400);
    }
    return c.json({ status: 'error', error: { code: 'SEND_FAILED', message: msg } }, 500);
  }
  if (body.replyToMessageId) {
    await AliasService.incrementReplied(c.env.DB, aliasId);
  }
  return c.json({ status: 'success', data: { message: 'Email sent' } });
});

messages.delete('/:aliasId/messages/:messageId', async (c) => {
  const mailService = new MailService(c.env.DB, c.env.STORAGE, c.env.ENCRYPTION_KEY);
  await mailService.deleteMessage(c.req.param('messageId'));
  return c.json({ status: 'success' });
});

export { messages };
