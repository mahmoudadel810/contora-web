import type { PersonRef } from '../models';

export type ShareLinkStatus = 'active' | 'expired' | 'revoked';

export type ShareLinkRevokeReason = 'REVOKED' | 'SHARER_REMOVED';

export interface ShareLinkView {
  id: string;
  recordId: string;
  status: ShareLinkStatus;
  expiresAt: string;
  hasPassword: boolean;
  sharedBy: PersonRef;
  createdAt: string;
  accessCount: number;
  lastAccessedAt: string | null;
  revokedAt: string | null;
  revokedBy: PersonRef | null;
  revokeReason: ShareLinkRevokeReason | null;
}

export interface AdminShareLinkView extends ShareLinkView {
  record: { id: string; name: string; trashed: boolean } | null;
}

export type ShareLinkCreated = ShareLinkView & { url: string };

export interface CreateShareLinkInput {
  expiresAt: string;
  password?: string;
}

export type ShareLinkListStatus = 'active' | 'all';

export interface PublicShareView {
  passwordRequired: false;
  fileName: string;
  size: number;
  mimeType: string;
  sharedByName: string;
  expiresAt: string;
  inlinePreview: boolean;
}

export interface PublicShareLocked {
  passwordRequired: true;
}

export type PublicShareResolution = PublicShareView | PublicShareLocked;

export interface UnlockResult {
  access: string;
  accessExpiresAt: string;
  file: PublicShareView;
}

export type ShareLinkErrorCode =
  | 'SHARE_LINK_EXPIRY_INVALID'
  | 'RECORD_HAS_NO_FILE'
  | 'TOO_MANY_SHARE_LINKS'
  | 'SHARE_LINK_NOT_ACTIVE'
  | 'SHARE_LINK_PASSWORD_INCORRECT'
  | 'SHARE_LINK_LOCKED'
  | 'SHARE_LINK_PASSWORD_REQUIRED';
