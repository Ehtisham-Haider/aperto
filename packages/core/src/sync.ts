import type { SyncEnvelope, SyncMergeResult } from './types.js';

/**
 * Offline-first conflict resolution.
 * Guarantees cloud failure or stale remote envelopes NEVER silently strip active local restrictions.
 */
export function mergePolicyEnvelopes<T extends { enabled?: boolean }>(
  local: SyncEnvelope<T>,
  remote: SyncEnvelope<T> | null,
  hasActiveLocalCommitment: boolean
): SyncMergeResult<T> {
  if (!remote) {
    return {
      merged: local,
      conflictResolved: false,
      keptLocalRestrictions: true,
      reason: 'Remote unavailable; local enforcement continues uninterrupted',
    };
  }

  if (hasActiveLocalCommitment && local.payload.enabled && remote.payload.enabled === false) {
    return {
      merged: local,
      conflictResolved: true,
      keptLocalRestrictions: true,
      reason: 'Active local Commitment Lock prevented remote sync from disabling restrictions',
    };
  }

  const localTime = new Date(local.updatedAt).getTime();
  const remoteTime = new Date(remote.updatedAt).getTime();

  if (remoteTime > localTime || (remoteTime === localTime && remote.version > local.version)) {
    return {
      merged: remote,
      conflictResolved: localTime !== remoteTime || local.version !== remote.version,
      keptLocalRestrictions: false,
      reason: 'Applied newer remote policy envelope',
    };
  }

  return {
    merged: local,
    conflictResolved: localTime !== remoteTime || local.version !== remote.version,
    keptLocalRestrictions: true,
    reason: 'Local policy envelope is newer or equal; preserved local state',
  };
}
