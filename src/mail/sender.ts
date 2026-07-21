import { createMimeMessage } from 'mimetext';
import type { SendEmailRequest } from './types';

/**
 * Builds a MIME message for sending via Cloudflare Email Routing.
 * Ensures forwarding address NEVER appears in any header.
 */
export function buildMimeMessage(
  aliasAddress: string,
  req: SendEmailRequest
): string {
  const msg = createMimeMessage();

  msg.setSender({ addr: aliasAddress });
  msg.setRecipient(req.to.map((addr) => ({ addr })));

  if (req.cc?.length) {
    msg.setCc(req.cc.map((addr) => ({ addr })));
  }
  if (req.bcc?.length) {
    msg.setBcc(req.bcc.map((addr) => ({ addr })));
  }

  msg.setSubject(req.subject);

  if (req.html) {
    msg.addMessage({ contentType: 'text/html', data: req.html });
  }
  if (req.text) {
    msg.addMessage({ contentType: 'text/plain', data: req.text });
  }

  if (req.inReplyTo) {
    msg.setHeader('In-Reply-To', req.inReplyTo);
    msg.setHeader('References', req.inReplyTo);
  }

  if (req.attachments) {
    for (const att of req.attachments) {
      msg.addAttachment({
        filename: att.filename,
        contentType: att.mimeType,
        data: att.content,
      });
    }
  }

  return msg.asRaw();
}

/**
 * Sends an email via Cloudflare Email Routing's send binding.
 * Returns the raw MIME message that was sent.
 */
export async function sendEmail(
  sendBinding: SendEmail,
  aliasAddress: string,
  req: SendEmailRequest
): Promise<string> {
  const raw = buildMimeMessage(aliasAddress, req);

  const message = {
    from: aliasAddress,
    to: req.to[0],
    raw: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(raw));
        controller.close();
      },
    }),
  };

  await sendBinding.send(message);
  return raw;
}
