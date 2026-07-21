export type AliasType = 'permanent' | 'disposable';
export type AliasStatus = 'active' | 'inactive' | 'expired';

export interface Alias {
  id: string;
  prefix: string;
  domain: string;
  type: AliasType;
  status: AliasStatus;
  forwardingAddress: string | null;
  forwardingEnabled: boolean;
  expiresAt: string | null; // ISO 8601, null for permanent
  createdAt: string;
  updatedAt: string;
  emailCount: number;
  handledCount: number;
  forwardedCount: number;
  repliedCount: number;
  blockedCount: number;
}

export interface CreateAliasRequest {
  prefix?: string; // optional, random if not provided
  type: AliasType;
  forwardingAddress?: string;
  duration?: number; // minutes, for disposable only
}

export interface UpdateAliasRequest {
  forwardingAddress?: string;
  forwardingEnabled?: boolean;
  status?: 'active' | 'inactive';
}
