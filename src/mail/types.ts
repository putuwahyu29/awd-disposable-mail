export interface EmailMetadata {
  id: string;
  aliasId: string;
  messageId: string;
  from: string;
  to: string;
  subject: string;
  receivedAt: string;
  size: number;
  hasAttachments: boolean;
  attachmentCount: number;
  isSuspicious: boolean;
  suspiciousReason: string | null;
  isRead: boolean;
}

export interface EmailBody {
  html: string | null;
  text: string | null;
}

export interface Attachment {
  id: string;
  emailId: string;
  filename: string;
  mimeType: string;
  size: number;
  r2Key: string;
}

export interface SendEmailRequest {
  aliasId: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  html?: string;
  text?: string;
  inReplyTo?: string;
  attachments?: AttachmentInput[];
}

export interface AttachmentInput {
  filename: string;
  mimeType: string;
  content: string; // base64 encoded
}
