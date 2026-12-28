import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
  verify,
} from 'node:crypto';
import type {
  AuditLogEntry,
  Commitment,
  CommitmentDurationPreset,
  ReleaseTokenPayload,
  ReleaseType,
  SignedReleaseToken,
} from './types.js';

export interface TrustedContactKeyPair {
  publicKeyPem: string;
  privateKeyPem: string;
  /** Raw 32-byte Ed25519 public key encoded as lowercase hex (for cross-platform parity with Rust). */
  publicKeyHex: string;
}

/**
 * Generates an Ed25519 asymmetric keypair for a trusted contact.
 * Security model:
 * - The trusted contact keeps `privateKeyPem` off the locked device.
 * - The locked device stores ONLY `publicKeyPem` / `publicKeyHex`.
 * - Consequently, the locked device cannot forge release tokens.
 */
export function generateTrustedContactKeyPair(): TrustedContactKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  // Ed25519 SPKI DER header is 12 bytes, followed by the raw 32-byte public key.
  const rawPub = spkiDer.subarray(spkiDer.length - 32);
  return {
    publicKeyPem,
    privateKeyPem,
    publicKeyHex: Buffer.from(rawPub).toString('hex'),
  };
}

function appendAudit(
  commitment: Commitment,
  action: AuditLogEntry['action'],
  actor: string,
  details: string,
  nowIso: string
): AuditLogEntry[] {
  return [
    ...commitment.auditLog,
    {
      id: `audit-${randomBytes(6).toString('hex')}`,
      timestamp: nowIso,
      action,
      actor,
      details,
    },
  ];
}

export function durationMsForPreset(preset: CommitmentDurationPreset, customDays?: number): number {
  const day = 24 * 60 * 60 * 1000;
  switch (preset) {
    case 'exam':
      return 14 * day;
    case '1_month':
      return 30 * day;
    case '6_months':
      return 180 * day;
    case '1_year':
      return 365 * day;
    case 'custom':
      return Math.max(1, customDays ?? 7) * day;
  }
}

export function activateCommitment(params: {
  name: string;
  preset: CommitmentDurationPreset;
  customDays?: number;
  trustedContactId?: string;
  now?: Date;
}): Commitment {
  const now = params.now ?? new Date();
  const startedAt = now.toISOString();
  const endsAt = new Date(now.getTime() + durationMsForPreset(params.preset, params.customDays)).toISOString();
  const id = `cmt-${randomBytes(8).toString('hex')}`;

  return {
    id,
    name: params.name,
    preset: params.preset,
    startedAt,
    endsAt,
    active: true,
    trustedContactId: params.trustedContactId,
    usedNonces: [],
    auditLog: [
      {
        id: `audit-${randomBytes(6).toString('hex')}`,
        timestamp: startedAt,
        action: 'commitment_activated',
        actor: 'local-user',
        details: `Activated commitment "${params.name}" (${params.preset}) until ${endsAt}`,
      },
    ],
  };
}

export function canonicalizePayload(payload: ReleaseTokenPayload): string {
  return JSON.stringify({
    commitmentId: payload.commitmentId,
    nonce: payload.nonce,
    releaseType: payload.releaseType,
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
    durationMinutes: payload.durationMinutes ?? null,
    approvedBy: payload.approvedBy,
  });
}

/**
 * Signs a single-use Commitment Lock release token using the trusted contact's Ed25519 private key.
 * Should only be invoked on the trusted contact's device / verification service, never with a key stored on the locked device.
 */
export function issueSignedReleaseToken(params: {
  commitmentId: string;
  releaseType: ReleaseType;
  approvedBy: string;
  trustedPrivateKeyPem: string;
  ttlMinutes?: number;
  durationMinutes?: number;
  now?: Date;
}): SignedReleaseToken {
  const now = params.now ?? new Date();
  const ttl = Math.max(1, params.ttlMinutes ?? 30);
  const payload: ReleaseTokenPayload = {
    commitmentId: params.commitmentId,
    nonce: randomBytes(16).toString('hex'),
    releaseType: params.releaseType,
    issuedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + ttl * 60_000).toISOString(),
    durationMinutes: params.releaseType === 'temporary' ? (params.durationMinutes ?? 60) : undefined,
    approvedBy: params.approvedBy,
  };

  const privateKey = createPrivateKey(params.trustedPrivateKeyPem);
  const signatureHex = sign(null, Buffer.from(canonicalizePayload(payload), 'utf8'), privateKey).toString('hex');

  return { payload, signatureHex };
}

export function isCommitmentLocked(commitment: Commitment, now: Date = new Date()): boolean {
  if (!commitment.active) return false;
  if (now.getTime() >= new Date(commitment.endsAt).getTime()) return false;
  if (commitment.temporaryReleaseUntil && now.getTime() < new Date(commitment.temporaryReleaseUntil).getTime()) {
    return false;
  }
  return true;
}

/**
 * Verifies a release token using the trusted contact's Ed25519 public key.
 * Enforces: commitment ID binding, cryptographic signature validity, expiry, and single-use nonce replay protection.
 */
export function verifyAndApplyReleaseToken(
  commitment: Commitment,
  token: SignedReleaseToken,
  trustedPublicKeyPem: string,
  now: Date = new Date()
): { ok: boolean; reason: string; commitment: Commitment } {
  const nowIso = now.toISOString();

  if (token.payload.commitmentId !== commitment.id) {
    return {
      ok: false,
      reason: 'Token commitment ID does not match active commitment',
      commitment: {
        ...commitment,
        auditLog: appendAudit(commitment, 'invalid_signature_rejected', token.payload.approvedBy, 'Commitment ID mismatch', nowIso),
      },
    };
  }

  let signatureValid = false;
  try {
    const publicKey = createPublicKey(trustedPublicKeyPem);
    const sigBuf = Buffer.from(token.signatureHex, 'hex');
    if (sigBuf.length === 64) {
      signatureValid = verify(null, Buffer.from(canonicalizePayload(token.payload), 'utf8'), publicKey, sigBuf);
    }
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    return {
      ok: false,
      reason: 'Invalid Ed25519 cryptographic signature on release token',
      commitment: {
        ...commitment,
        auditLog: appendAudit(commitment, 'invalid_signature_rejected', token.payload.approvedBy, 'Ed25519 signature verification failed', nowIso),
      },
    };
  }

  if (now.getTime() > new Date(token.payload.expiresAt).getTime()) {
    return {
      ok: false,
      reason: 'Release token has expired',
      commitment: {
        ...commitment,
        auditLog: appendAudit(commitment, 'expired_token_rejected', token.payload.approvedBy, `Expired at ${token.payload.expiresAt}`, nowIso),
      },
    };
  }

  if (commitment.usedNonces.includes(token.payload.nonce)) {
    return {
      ok: false,
      reason: 'Release token nonce has already been used (replay blocked)',
      commitment: {
        ...commitment,
        auditLog: appendAudit(commitment, 'replay_blocked', token.payload.approvedBy, `Nonce ${token.payload.nonce} replayed`, nowIso),
      },
    };
  }

  const usedNonces = [...commitment.usedNonces, token.payload.nonce];

  if (token.payload.releaseType === 'temporary') {
    const durationMin = Math.max(1, token.payload.durationMinutes ?? 60);
    const until = new Date(now.getTime() + durationMin * 60_000).toISOString();
    return {
      ok: true,
      reason: `Temporary release granted until ${until}`,
      commitment: {
        ...commitment,
        usedNonces,
        temporaryReleaseUntil: until,
        auditLog: appendAudit(commitment, 'release_applied', token.payload.approvedBy, `Temporary release (${durationMin}m) approved via Ed25519`, nowIso),
      },
    };
  }

  return {
    ok: true,
    reason: `Commitment released (${token.payload.releaseType})`,
    commitment: {
      ...commitment,
      active: false,
      usedNonces,
      temporaryReleaseUntil: undefined,
      auditLog: appendAudit(commitment, 'release_applied', token.payload.approvedBy, `${token.payload.releaseType} release approved via Ed25519`, nowIso),
    },
  };
}
