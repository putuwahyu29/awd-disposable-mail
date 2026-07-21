import type { EmailMetadata, EmailBody, Attachment, SendEmailRequest } from './types';
import type { PaginationParams, PaginatedResult } from '../types/common';
import { sanitizeHtml } from './sanitizer';
import { detectSuspicious } from './suspicious';
import { EncryptionService } from '../crypto/service';
import { AliasService } from '../alias/service';

const MAX_EMAIL_SIZE = 25 * 1024 * 1024; // 25MB
const MAX_ATTACHMENTS = 20;
const MAX_RECIPIENTS = 50;
const MAX_RETRIES = 3;

export class MailService {
  constructor(
    private db: D1Database,
    private storage: R2Bucket,
    private encryptionKey: string
  ) {}

  /**
   * Process an incoming email: parse, detect suspicious, encrypt, store.
   */
  async processIncoming(
    aliasId: string,
    from: string,
    to: string,
    subject: string,
    textBody: string | null,
    htmlBody: string | null,
    attachments: Array<{ filename: string; mimeType: string; content: ArrayBuffer }>,
    size: number,
    messageId?: string
  ): Promise<EmailMetadata> {
    if (size > MAX_EMAIL_SIZE) throw new Error('Email exceeds maximum size of 25MB');
    if (attachments.length > MAX_ATTACHMENTS) throw new Error('Too many attachments (max 20)');

    // Detect suspicious content
    const filenames = attachments.map((a) => a.filename);
    const textForCheck = [subject, textBody ?? '', htmlBody ?? ''].join(' ');
    const suspicious = detectSuspicious(filenames, textForCheck);

    // Sanitize HTML
    const sanitizedHtml = htmlBody ? sanitizeHtml(htmlBody) : null;

    // Encrypt body
    const bodyData = JSON.stringify({ html: sanitizedHtml, text: textBody });
    const bodyBuffer = new TextEncoder().encode(bodyData).buffer as ArrayBuffer;
    const encrypted = await EncryptionService.encrypt(bodyBuffer, this.encryptionKey);

    // Store encrypted body in R2 with retry
    const emailId = crypto.randomUUID().replace(/-/g, '');
    const r2Key = `emails/${emailId}/body`;
    await this.storeWithRetry(r2Key, this.serializeEncrypted(encrypted));

    // Store attachments
    const storedAttachments: Attachment[] = [];
    for (const att of attachments) {
      const attId = crypto.randomUUID().replace(/-/g, '');
      const attR2Key = `emails/${emailId}/attachments/${attId}`;
      const encAtt = await EncryptionService.encrypt(att.content, this.encryptionKey);
      await this.storeWithRetry(attR2Key, this.serializeEncrypted(encAtt));

      storedAttachments.push({
        id: attId, emailId, filename: att.filename,
        mimeType: att.mimeType, size: att.content.byteLength, r2Key: attR2Key,
      });
    }

    // Store metadata in D1
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `INSERT INTO emails (id, alias_id, message_id, from_address, to_address, subject, received_at, size, has_attachments, attachment_count, is_suspicious, suspicious_reason, r2_key, direction)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'inbound')`
      )
      .bind(emailId, aliasId, messageId ?? null, from, to, subject ?? '', now, size,
        attachments.length > 0 ? 1 : 0, attachments.length,
        suspicious.isSuspicious ? 1 : 0, suspicious.reason, r2Key)
      .run();
    await AliasService.incrementHandled(this.db, aliasId);

    // Store attachment metadata
    for (const att of storedAttachments) {
      await this.db
        .prepare('INSERT INTO attachments (id, email_id, filename, mime_type, size, r2_key) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(att.id, att.emailId, att.filename, att.mimeType, att.size, att.r2Key)
        .run();
    }

    return {
      id: emailId, aliasId, messageId: messageId ?? '', from, to,
      subject: subject ?? '', receivedAt: now, size,
      hasAttachments: attachments.length > 0, attachmentCount: attachments.length,
      isSuspicious: suspicious.isSuspicious, suspiciousReason: suspicious.reason, isRead: false,
    };
  }

  /**
   * Get messages for an alias with pagination.
   */
  async getMessages(aliasId: string, params: PaginationParams): Promise<PaginatedResult<EmailMetadata>> {
    const page = params.page || 1;
    const perPage = Math.min(params.perPage || 20, 100);
    const offset = (page - 1) * perPage;

    const countResult = await this.db
      .prepare('SELECT COUNT(*) as count FROM emails WHERE alias_id = ?')
      .bind(aliasId).first<{ count: number }>();
    const total = countResult?.count ?? 0;

    const results = await this.db
      .prepare('SELECT * FROM emails WHERE alias_id = ? ORDER BY received_at DESC LIMIT ? OFFSET ?')
      .bind(aliasId, perPage, offset).all<EmailRow>();

    const data = (results.results || []).map(this.mapRowToMetadata);

    return { data, pagination: { page, perPage, total, totalPages: Math.ceil(total / perPage) } };
  }

  /**
   * Get a single message with decrypted body.
   */
  async getMessage(emailId: string): Promise<{ metadata: EmailMetadata; body: EmailBody } | null> {
    const row = await this.db
      .prepare('SELECT * FROM emails WHERE id = ?')
      .bind(emailId).first<EmailRow>();
    if (!row) return null;

    // Mark as read
    await this.db.prepare('UPDATE emails SET is_read = 1 WHERE id = ?').bind(emailId).run();

    // Decrypt body from R2
    const r2Obj = await this.storage.get(row.r2_key);
    if (!r2Obj) return null;

    const encData = this.deserializeEncrypted(await r2Obj.arrayBuffer());
    const decrypted = await EncryptionService.decrypt(encData, this.encryptionKey);
    const body: EmailBody = JSON.parse(new TextDecoder().decode(decrypted));

    return { metadata: this.mapRowToMetadata(row), body };
  }

  /**
   * Get attachment content.
   */
  async getAttachment(attachmentId: string): Promise<{ data: ArrayBuffer; attachment: Attachment } | null> {
    const att = await this.db
      .prepare('SELECT * FROM attachments WHERE id = ?')
      .bind(attachmentId).first<{ id: string; email_id: string; filename: string; mime_type: string; size: number; r2_key: string }>();
    if (!att) return null;

    const r2Obj = await this.storage.get(att.r2_key);
    if (!r2Obj) return null;

    const encData = this.deserializeEncrypted(await r2Obj.arrayBuffer());
    const decrypted = await EncryptionService.decrypt(encData, this.encryptionKey);

    return {
      data: decrypted,
      attachment: { id: att.id, emailId: att.email_id, filename: att.filename, mimeType: att.mime_type, size: att.size, r2Key: att.r2_key },
    };
  }

  /**
   * Delete a message and its attachments from D1 and R2.
   */
  async deleteMessage(emailId: string): Promise<void> {
    const row = await this.db.prepare('SELECT r2_key FROM emails WHERE id = ?').bind(emailId).first<{ r2_key: string }>();
    if (!row) return;

    // Delete attachments from R2
    const atts = await this.db.prepare('SELECT r2_key FROM attachments WHERE email_id = ?').bind(emailId).all<{ r2_key: string }>();
    const keysToDelete = [row.r2_key, ...(atts.results || []).map((a) => a.r2_key)];
    await this.storage.delete(keysToDelete);

    // Delete from D1
    await this.db.prepare('DELETE FROM attachments WHERE email_id = ?').bind(emailId).run();
    await this.db.prepare('DELETE FROM emails WHERE id = ?').bind(emailId).run();
  }

  /**
   * Validate send request constraints.
   */
  validateSendRequest(req: SendEmailRequest): string | null {
    const totalRecipients = req.to.length + (req.cc?.length ?? 0) + (req.bcc?.length ?? 0);
    if (totalRecipients > MAX_RECIPIENTS) return `Total recipients exceeds maximum of ${MAX_RECIPIENTS}`;
    if (totalRecipients === 0) return 'At least one recipient is required';
    return null;
  }

  private async storeWithRetry(key: string, data: ArrayBuffer): Promise<void> {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        await this.storage.put(key, data);
        return;
      } catch (e) {
        if (attempt === MAX_RETRIES - 1) throw e;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }

  private serializeEncrypted(enc: { ciphertext: ArrayBuffer; iv: Uint8Array; salt: Uint8Array }): ArrayBuffer {
    const iv = enc.iv;
    const salt = enc.salt;
    const ct = new Uint8Array(enc.ciphertext);
    // Format: [iv(12)] [salt(16)] [ciphertext(...)]
    const result = new Uint8Array(12 + 16 + ct.length);
    result.set(iv, 0);
    result.set(salt, 12);
    result.set(ct, 28);
    return result.buffer as ArrayBuffer;
  }

  private deserializeEncrypted(data: ArrayBuffer): { ciphertext: ArrayBuffer; iv: Uint8Array; salt: Uint8Array } {
    const arr = new Uint8Array(data);
    return {
      iv: arr.slice(0, 12),
      salt: arr.slice(12, 28),
      ciphertext: arr.slice(28).buffer as ArrayBuffer,
    };
  }

  private mapRowToMetadata(row: EmailRow): EmailMetadata {
    return {
      id: row.id, aliasId: row.alias_id, messageId: row.message_id ?? '',
      from: row.from_address, to: row.to_address, subject: row.subject ?? '',
      receivedAt: row.received_at, size: row.size,
      hasAttachments: row.has_attachments === 1, attachmentCount: row.attachment_count,
      isSuspicious: row.is_suspicious === 1, suspiciousReason: row.suspicious_reason,
      isRead: row.is_read === 1,
    };
  }
}

interface EmailRow {
  id: string; alias_id: string; message_id: string | null;
  from_address: string; to_address: string; subject: string | null;
  received_at: string; size: number; has_attachments: number;
  attachment_count: number; is_suspicious: number; suspicious_reason: string | null;
  is_read: number; r2_key: string; direction: string;
}
