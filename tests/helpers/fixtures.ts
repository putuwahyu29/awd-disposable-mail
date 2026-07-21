/**
 * Test data factories for creating test objects.
 * Each factory returns a complete object with sensible defaults that can be overridden.
 */

export interface TestUser {
  id: string;
  email: string;
  password_hash: string;
  created_at: string;
  last_login_at: string | null;
  last_login_ip: string | null;
}

export interface TestAlias {
  id: string;
  user_id: string;
  prefix: string;
  domain: string;
  type: "permanent" | "disposable";
  status: "active" | "inactive" | "expired";
  forwarding_address: string | null;
  handled_count: number;
  forwarded_count: number;
  replied_count: number;
  blocked_count: number;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TestEmail {
  id: string;
  alias_id: string;
  message_id: string;
  from_address: string;
  to_address: string;
  subject: string;
  received_at: string;
  size: number;
  has_attachments: number;
  attachment_count: number;
  is_suspicious: number;
  suspicious_reason: string | null;
  is_read: number;
  r2_key: string;
  direction: "inbound" | "outbound";
}

export interface TestAttachment {
  id: string;
  email_id: string;
  filename: string;
  mime_type: string;
  size: number;
  r2_key: string;
}

export interface TestWebhook {
  id: string;
  user_id: string;
  url: string;
  created_at: string;
  last_triggered_at: string | null;
  failure_count: number;
}

let counter = 0;
function nextId(): string {
  counter++;
  return counter.toString(16).padStart(32, "0");
}

/**
 * Reset the ID counter (call in beforeEach if needed).
 */
export function resetFixtureCounter(): void {
  counter = 0;
}

/**
 * Create a test user with sensible defaults.
 */
export function createTestUser(overrides?: Partial<TestUser>): TestUser {
  return {
    id: nextId(),
    email: "admin@example.com",
    password_hash: "$argon2id$v=19$m=65536,t=3,p=4$dGVzdHNhbHQ$testhash",
    created_at: "2024-01-01T00:00:00.000Z",
    last_login_at: null,
    last_login_ip: null,
    ...overrides,
  };
}

/**
 * Create a test alias with sensible defaults.
 */
export function createTestAlias(overrides?: Partial<TestAlias>): TestAlias {
  const id = overrides?.id ?? nextId();
  return {
    id,
    user_id: overrides?.user_id ?? nextId(),
    prefix: "test-alias",
    domain: "example.com",
    type: "permanent",
    status: "active",
    forwarding_address: "user@real-email.com",
    handled_count: 0,
    forwarded_count: 0,
    replied_count: 0,
    blocked_count: 0,
    expires_at: null,
    created_at: "2024-01-01T00:00:00.000Z",
    updated_at: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

/**
 * Create a test disposable alias with sensible defaults.
 */
export function createTestDisposableAlias(overrides?: Partial<TestAlias>): TestAlias {
  return createTestAlias({
    prefix: "abc1234xyz",
    type: "disposable",
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    ...overrides,
  });
}

/**
 * Create a test email metadata object with sensible defaults.
 */
export function createTestEmail(overrides?: Partial<TestEmail>): TestEmail {
  const id = overrides?.id ?? nextId();
  return {
    id,
    alias_id: overrides?.alias_id ?? nextId(),
    message_id: `<${id}@example.com>`,
    from_address: "sender@external.com",
    to_address: "test-alias@example.com",
    subject: "Test Email Subject",
    received_at: "2024-01-01T12:00:00.000Z",
    size: 1024,
    has_attachments: 0,
    attachment_count: 0,
    is_suspicious: 0,
    suspicious_reason: null,
    is_read: 0,
    r2_key: `emails/${id}/body.enc`,
    direction: "inbound",
    ...overrides,
  };
}

/**
 * Create a test attachment with sensible defaults.
 */
export function createTestAttachment(overrides?: Partial<TestAttachment>): TestAttachment {
  const id = overrides?.id ?? nextId();
  const emailId = overrides?.email_id ?? nextId();
  return {
    id,
    email_id: emailId,
    filename: "document.pdf",
    mime_type: "application/pdf",
    size: 2048,
    r2_key: `emails/${emailId}/attachments/${id}/document.pdf`,
    ...overrides,
  };
}

/**
 * Create a test webhook with sensible defaults.
 */
export function createTestWebhook(overrides?: Partial<TestWebhook>): TestWebhook {
  return {
    id: nextId(),
    user_id: overrides?.user_id ?? nextId(),
    url: "https://hooks.example.com/notify",
    created_at: "2024-01-01T00:00:00.000Z",
    last_triggered_at: null,
    failure_count: 0,
    ...overrides,
  };
}
