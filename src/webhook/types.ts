export interface WebhookConfig {
  id: string;
  url: string; // HTTPS only
  createdAt: string;
  lastTriggeredAt: string | null;
  failureCount: number;
}

export interface WebhookPayload {
  event: 'email.received';
  data: {
    from: string;
    subject: string; // max 200 chars
    receivedAt: string; // ISO 8601
    alias: string; // recipient alias address
  };
}
