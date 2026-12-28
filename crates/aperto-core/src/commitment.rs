use chrono::{DateTime, Duration, Utc};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use rand::rngs::OsRng;

use crate::types::{AuditLogEntry, Commitment, ReleaseTokenPayload, SignedReleaseToken};

pub struct TrustedKeyPair {
    pub private_key_hex: String,
    pub public_key_hex: String,
}

pub fn generate_trusted_keypair() -> TrustedKeyPair {
    let signing_key = SigningKey::generate(&mut OsRng);
    let verifying_key = signing_key.verifying_key();
    TrustedKeyPair {
        private_key_hex: hex::encode(signing_key.to_bytes()),
        public_key_hex: hex::encode(verifying_key.to_bytes()),
    }
}

fn canonicalize(payload: &ReleaseTokenPayload) -> String {
    serde_json::json!({
        "commitmentId": payload.commitment_id,
        "nonce": payload.nonce,
        "releaseType": payload.release_type,
        "issuedAt": payload.issued_at.to_rfc3339(),
        "expiresAt": payload.expires_at.to_rfc3339(),
        "durationMinutes": payload.duration_minutes,
        "approvedBy": payload.approved_by,
    })
    .to_string()
}

pub fn duration_for_preset(preset: &str, custom_days: Option<i64>) -> Duration {
    match preset {
        "exam" => Duration::days(14),
        "1_month" => Duration::days(30),
        "6_months" => Duration::days(180),
        "1_year" => Duration::days(365),
        _ => Duration::days(custom_days.unwrap_or(7).max(1)),
    }
}

pub fn activate_commitment(
    name: &str,
    preset: &str,
    trusted_contact_email: Option<String>,
    trusted_public_key_hex: Option<String>,
    now: DateTime<Utc>,
) -> Commitment {
    let id_bytes: [u8; 8] = rand::random();
    let audit_bytes: [u8; 6] = rand::random();
    let ends_at = now + duration_for_preset(preset, None);
    Commitment {
        id: format!("cmt-{}", hex::encode(id_bytes)),
        name: name.to_string(),
        preset: preset.to_string(),
        started_at: now,
        ends_at,
        active: true,
        trusted_contact_email,
        trusted_public_key_hex,
        temporary_release_until: None,
        used_nonces: vec![],
        audit_log: vec![AuditLogEntry {
            id: format!("audit-{}", hex::encode(audit_bytes)),
            timestamp: now,
            action: "commitment_activated".into(),
            actor: "local-user".into(),
            details: format!("Activated commitment \"{name}\" ({preset}) until {}", ends_at.to_rfc3339()),
        }],
    }
}

pub fn is_commitment_locked(commitment: &Commitment, now: DateTime<Utc>) -> bool {
    if !commitment.active {
        return false;
    }
    if now >= commitment.ends_at {
        return false;
    }
    if let Some(until) = commitment.temporary_release_until {
        if now < until {
            return false;
        }
    }
    true
}

pub fn issue_signed_release_token(
    commitment_id: &str,
    release_type: crate::types::ReleaseType,
    approved_by: &str,
    trusted_private_key_hex: &str,
    ttl_minutes: i64,
    duration_minutes: Option<u32>,
    now: DateTime<Utc>,
) -> Result<SignedReleaseToken, String> {
    let key_bytes = hex::decode(trusted_private_key_hex).map_err(|_| "Invalid private key hex")?;
    let key_arr: [u8; 32] = key_bytes
        .try_into()
        .map_err(|_| "Private key must be exactly 32 bytes")?;
    let signing_key = SigningKey::from_bytes(&key_arr);

    let nonce_bytes: [u8; 16] = rand::random();
    let payload = ReleaseTokenPayload {
        commitment_id: commitment_id.to_string(),
        nonce: hex::encode(nonce_bytes),
        release_type,
        issued_at: now,
        expires_at: now + Duration::minutes(ttl_minutes.max(1)),
        duration_minutes,
        approved_by: approved_by.to_string(),
    };

    let msg = canonicalize(&payload);
    let sig: Signature = signing_key.sign(msg.as_bytes());
    Ok(SignedReleaseToken {
        payload,
        signature_hex: hex::encode(sig.to_bytes()),
    })
}

fn push_audit(commitment: &mut Commitment, action: &str, actor: &str, details: String, now: DateTime<Utc>) {
    let id_bytes: [u8; 6] = rand::random();
    commitment.audit_log.push(AuditLogEntry {
        id: format!("audit-{}", hex::encode(id_bytes)),
        timestamp: now,
        action: action.into(),
        actor: actor.into(),
        details,
    });
}

pub fn verify_and_apply_release_token(
    commitment: &mut Commitment,
    token: &SignedReleaseToken,
    now: DateTime<Utc>,
) -> Result<String, String> {
    if token.payload.commitment_id != commitment.id {
        push_audit(
            commitment,
            "invalid_signature_rejected",
            &token.payload.approved_by,
            "Commitment ID mismatch".into(),
            now,
        );
        return Err("Token commitment ID does not match active commitment".into());
    }

    let pub_hex = commitment
        .trusted_public_key_hex
        .as_deref()
        .ok_or_else(|| "No trusted contact public key registered on commitment".to_string())?;
    let pub_bytes = hex::decode(pub_hex).map_err(|_| "Stored public key hex is invalid".to_string())?;
    let pub_arr: [u8; 32] = pub_bytes
        .try_into()
        .map_err(|_| "Stored public key must be 32 bytes".to_string())?;
    let verifying_key = VerifyingKey::from_bytes(&pub_arr).map_err(|_| "Invalid Ed25519 public key".to_string())?;

    let sig_bytes = hex::decode(&token.signature_hex).unwrap_or_default();
    let sig_arr: [u8; 64] = match sig_bytes.try_into() {
        Ok(arr) => arr,
        Err(_) => {
            push_audit(
                commitment,
                "invalid_signature_rejected",
                &token.payload.approved_by,
                "Malformed signature length".into(),
                now,
            );
            return Err("Invalid Ed25519 signature length".into());
        }
    };
    let sig = Signature::from_bytes(&sig_arr);
    let msg = canonicalize(&token.payload);

    if verifying_key.verify(msg.as_bytes(), &sig).is_err() {
        push_audit(
            commitment,
            "invalid_signature_rejected",
            &token.payload.approved_by,
            "Ed25519 signature verification failed".into(),
            now,
        );
        return Err("Invalid Ed25519 cryptographic signature".into());
    }

    if now > token.payload.expires_at {
        push_audit(
            commitment,
            "expired_token_rejected",
            &token.payload.approved_by,
            format!("Expired at {}", token.payload.expires_at.to_rfc3339()),
            now,
        );
        return Err("Release token has expired".into());
    }

    if commitment.used_nonces.contains(&token.payload.nonce) {
        push_audit(
            commitment,
            "replay_blocked",
            &token.payload.approved_by,
            format!("Nonce {} replayed", token.payload.nonce),
            now,
        );
        return Err("Release token nonce already used (replay blocked)".into());
    }

    commitment.used_nonces.push(token.payload.nonce.clone());

    match token.payload.release_type {
        crate::types::ReleaseType::Temporary => {
            let mins = token.payload.duration_minutes.unwrap_or(60).max(1) as i64;
            let until = now + Duration::minutes(mins);
            commitment.temporary_release_until = Some(until);
            let msg = format!("Temporary release granted until {}", until.to_rfc3339());
            push_audit(commitment, "release_applied", &token.payload.approved_by, msg.clone(), now);
            Ok(msg)
        }
        crate::types::ReleaseType::Permanent | crate::types::ReleaseType::Emergency => {
            commitment.active = false;
            commitment.temporary_release_until = None;
            let msg = format!("Commitment released ({:?})", token.payload.release_type);
            push_audit(commitment, "release_applied", &token.payload.approved_by, msg.clone(), now);
            Ok(msg)
        }
    }
}
