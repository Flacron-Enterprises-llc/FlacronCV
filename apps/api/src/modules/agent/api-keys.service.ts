import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { FirebaseAdminService } from '../firebase/firebase-admin.service';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../audit/audit-actions';

/**
 * Personal API keys for agent tools (IBM watsonx Orchestrate and other API clients).
 *
 * - A key belongs to ONE user and can only reach that user's own CVs and cover letters.
 * - The full key (`fcv_<id>_<secret>`) is shown once at creation. Firestore stores only its
 *   SHA-256 hash (as the document id, so verification is one direct read) plus a short prefix.
 * - Scopes limit what a key can do; all agent tools are read-only or create drafts only.
 */
export const API_KEY_SCOPES = ['cvs:read', 'ats:check', 'cover_letters:draft'] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const API_KEY_PREFIX = 'fcv_';
export const MAX_ACTIVE_KEYS = 5;
const COLLECTION = 'api_keys';
/** `lastUsedAt` is written at most this often per key, so a busy agent is not a write per call. */
const LAST_USED_WRITE_INTERVAL_MS = 5 * 60 * 1000;

export interface StoredApiKey {
  /** Public id (also part of the key), used to list and revoke. Not a secret. */
  keyId: string;
  userId: string;
  name: string;
  /** First characters of the key, for recognising it in the list. */
  prefix: string;
  scopes: ApiKeyScope[];
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

export interface ApiKeyPrincipal {
  uid: string;
  keyId: string;
  scopes: ApiKeyScope[];
}

export function hashApiKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

const toDate = (v: unknown): Date | null => {
  if (!v) return null;
  if (v instanceof Date) return v;
  const maybe = v as { toDate?: () => Date };
  return typeof maybe.toDate === 'function' ? maybe.toDate() : new Date(v as string);
};

function publicView(k: StoredApiKey) {
  return {
    id: k.keyId,
    name: k.name,
    prefix: k.prefix,
    scopes: k.scopes,
    createdAt: toDate(k.createdAt),
    lastUsedAt: toDate(k.lastUsedAt),
    revokedAt: toDate(k.revokedAt),
  };
}

@Injectable()
export class ApiKeysService {
  private readonly logger = new Logger(ApiKeysService.name);

  constructor(
    private readonly firebase: FirebaseAdminService,
    private readonly audit: AuditService,
  ) {}

  private get col() {
    return this.firebase.firestore.collection(COLLECTION);
  }

  private async userKeys(uid: string): Promise<{ hash: string; data: StoredApiKey }[]> {
    const snap = await this.col.where('userId', '==', uid).get();
    return snap.docs.map((d: { id: string; data: () => unknown }) => ({ hash: d.id, data: d.data() as StoredApiKey }));
  }

  async list(uid: string) {
    const keys = await this.userKeys(uid);
    return keys
      .map((k) => publicView(k.data))
      .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
  }

  async create(
    user: { uid: string; email?: string; role?: string; emailVerified?: boolean },
    name: string,
    scopes?: string[],
  ) {
    if (!user.emailVerified) {
      throw new ForbiddenException({ message: 'Verify your email address before creating an API key.', code: 'EMAIL_NOT_VERIFIED' });
    }
    const cleanName = (name ?? '').trim().slice(0, 60);
    if (!cleanName) throw new BadRequestException('A key name is required.');
    const chosen = (scopes && scopes.length ? scopes : [...API_KEY_SCOPES]) as ApiKeyScope[];
    if (chosen.some((s) => !API_KEY_SCOPES.includes(s))) {
      throw new BadRequestException(`Unknown scope. Allowed: ${API_KEY_SCOPES.join(', ')}`);
    }
    const active = (await this.userKeys(user.uid)).filter((k) => !k.data.revokedAt);
    if (active.length >= MAX_ACTIVE_KEYS) {
      throw new ForbiddenException({
        message: `You can have at most ${MAX_ACTIVE_KEYS} active API keys. Revoke one first.`,
        code: 'API_KEY_LIMIT',
        limit: MAX_ACTIVE_KEYS,
      });
    }

    const keyId = randomBytes(6).toString('hex');
    const secret = randomBytes(24).toString('base64url');
    const key = `${API_KEY_PREFIX}${keyId}_${secret}`;
    const stored: StoredApiKey = {
      keyId,
      userId: user.uid,
      name: cleanName,
      prefix: key.slice(0, API_KEY_PREFIX.length + keyId.length + 5),
      scopes: [...new Set(chosen)],
      createdAt: new Date(),
      lastUsedAt: null,
      revokedAt: null,
    };
    await this.col.doc(hashApiKey(key)).set(stored);
    await this.audit.logUserAction(AuditAction.API_KEY_CREATED, user, 'api_key', keyId, {
      metadata: { scopes: stored.scopes },
    });
    // The only time the full key leaves the server.
    return { ...publicView(stored), key };
  }

  async revoke(user: { uid: string; email?: string; role?: string }, keyId: string): Promise<void> {
    const match = (await this.userKeys(user.uid)).find((k) => k.data.keyId === keyId);
    // Another user's key id answers exactly like an unknown one.
    if (!match) throw new NotFoundException('API key not found');
    if (match.data.revokedAt) return;
    await this.col.doc(match.hash).update({ revokedAt: new Date() });
    await this.audit.logUserAction(AuditAction.API_KEY_REVOKED, user, 'api_key', keyId);
  }

  /** Returns the key's owner and scopes, or null for an unknown, malformed or revoked key. */
  async verify(key: string): Promise<ApiKeyPrincipal | null> {
    if (typeof key !== 'string' || !key.startsWith(API_KEY_PREFIX) || key.length > 200) return null;
    const ref = this.col.doc(hashApiKey(key));
    const doc = await ref.get();
    if (!doc.exists) return null;
    const k = doc.data() as StoredApiKey;
    if (k.revokedAt) return null;

    // The owner must still be an active account (not deleted, not suspended).
    const userDoc = await this.firebase.firestore.collection('users').doc(k.userId).get();
    const owner = userDoc.exists ? (userDoc.data() as { deletedAt?: unknown; isActive?: boolean }) : null;
    if (!owner || owner.deletedAt || owner.isActive === false) return null;

    const last = toDate(k.lastUsedAt);
    if (!last || Date.now() - last.getTime() > LAST_USED_WRITE_INTERVAL_MS) {
      ref.update({ lastUsedAt: new Date() }).catch((e: Error) => this.logger.warn(`lastUsedAt not saved: ${e.message}`));
    }
    return { uid: k.userId, keyId: k.keyId, scopes: k.scopes ?? [] };
  }
}
