package dev.aperto

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class CommitmentLockVerifierTest {
    private fun hex(s: String): ByteArray = CommitmentLockVerifier.decodeHex(s)
        ?: error("Invalid hex in test vector")

    // RFC 8032 Section 7.1 Test Vector 1 (empty message)
    private val rfcTest1Pub = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"
    private val rfcTest1Sig =
        "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155" +
            "5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"

    // RFC 8032 Section 7.1 Test Vector 2 (1-byte message 0x72)
    private val rfcTest2Pub = "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c"
    private val rfcTest2Sig =
        "92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da" +
            "085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00"

    // Cross-platform parity tokens generated with node:crypto Ed25519 (matching @aperto/core & crates/aperto-core)
    private val tempTokenJson = """
        {
          "payload": {
            "commitmentId": "cmt-android-parity-01",
            "nonce": "0123456789abcdef0123456789abcdef",
            "releaseType": "temporary",
            "issuedAt": "2026-12-29T00:00:00.000Z",
            "expiresAt": "2026-12-29T01:00:00.000Z",
            "durationMinutes": 45,
            "approvedBy": "trusted-mentor@example.com"
          },
          "signatureHex": "6294075bb068fb2d73f7e4115b8f66ff389c374836927721353dca67ef350a7094beca69f4dd0a2f64ec508b0b2edbcf3bf84a56df60ab800eaae6fbeb0b6103"
        }
    """.trimIndent()

    private val permTokenEscapedJson = """
        {
          "payload": {
            "commitmentId": "cmt-android-parity-01",
            "nonce": "fedcba9876543210fedcba9876543210",
            "releaseType": "permanent",
            "issuedAt": "2026-12-29T00:00:00.000Z",
            "expiresAt": "2026-12-29T02:00:00.000Z",
            "durationMinutes": null,
            "approvedBy": "A \"Trusted\" Friend\\Mentor"
          },
          "signatureHex": "56568f771b9ebe4a3b00885b392aa96380aab12014c220b8b3f0129c63c938490db3574d169f2c8a9248c1a8c6648dcb415a726495cdb443a2cb4c4c8882470a"
        }
    """.trimIndent()

    @Test
    fun verifiesRfc8032TestVectors() {
        assertTrue(Ed25519Verifier.verify(hex(rfcTest1Pub), ByteArray(0), hex(rfcTest1Sig)))
        assertTrue(Ed25519Verifier.verify(hex(rfcTest2Pub), byteArrayOf(0x72), hex(rfcTest2Sig)))

        // Tampered message must fail
        assertFalse(Ed25519Verifier.verify(hex(rfcTest1Pub), byteArrayOf(0x01), hex(rfcTest1Sig)))
        assertFalse(Ed25519Verifier.verify(hex(rfcTest2Pub), byteArrayOf(0x73), hex(rfcTest2Sig)))

        // Wrong public key must fail
        assertFalse(Ed25519Verifier.verify(hex(rfcTest2Pub), ByteArray(0), hex(rfcTest1Sig)))

        // Tampered signature byte must fail
        val badSig = hex(rfcTest1Sig)
        badSig[0] = (badSig[0].toInt() xor 0x01).toByte()
        assertFalse(Ed25519Verifier.verify(hex(rfcTest1Pub), ByteArray(0), badSig))
    }

    @Test
    fun rejectsMalformedPublicKeyAndSignatureLengths() {
        assertFalse(CommitmentLockVerifier.isValidPublicKeyHex("abcd"))
        assertFalse(CommitmentLockVerifier.isValidPublicKeyHex("z".repeat(64)))
        assertTrue(CommitmentLockVerifier.isValidPublicKeyHex(rfcTest1Pub))

        assertFalse(Ed25519Verifier.verify(ByteArray(31), ByteArray(0), hex(rfcTest1Sig)))
        assertFalse(Ed25519Verifier.verify(hex(rfcTest1Pub), ByteArray(0), ByteArray(63)))
    }

    @Test
    fun appliesValidTemporaryReleaseAndBlocksReplay() {
        val state = CommitmentLockState(
            commitmentId = "cmt-android-parity-01",
            active = true,
            trustedPublicKeyHex = rfcTest1Pub
        )
        val token = CommitmentLockVerifier.parseSignedTokenJson(tempTokenJson).getOrThrow()
        val now = Instant.parse("2026-12-29T00:10:00.000Z")

        val res = CommitmentLockVerifier.verifyAndApplyReleaseToken(state, token, now)
        assertTrue(res.ok)
        assertTrue(res.updatedState.active)
        assertFalse(CommitmentLockVerifier.isEffectivelyLocked(res.updatedState, now.plusSeconds(60)))
        assertTrue(CommitmentLockVerifier.isEffectivelyLocked(res.updatedState, now.plusSeconds(46 * 60L)))
        assertTrue(res.updatedState.usedNonces.contains(token.payload.nonce))

        // Replaying the same token must be blocked
        val replay = CommitmentLockVerifier.verifyAndApplyReleaseToken(res.updatedState, token, now.plusSeconds(120))
        assertFalse(replay.ok)
        assertTrue(replay.reason.contains("replay", ignoreCase = true))
    }

    @Test
    fun appliesPermanentReleaseWithJsonEscapedApprovedBy() {
        val state = CommitmentLockState(
            commitmentId = "cmt-android-parity-01",
            active = true,
            trustedPublicKeyHex = rfcTest1Pub
        )
        val token = CommitmentLockVerifier.parseSignedTokenJson(permTokenEscapedJson).getOrThrow()
        assertEquals("A \"Trusted\" Friend\\Mentor", token.payload.approvedBy)

        val res = CommitmentLockVerifier.verifyAndApplyReleaseToken(
            state,
            token,
            Instant.parse("2026-12-29T00:30:00.000Z")
        )
        assertTrue(res.ok)
        assertFalse(res.updatedState.active)
        assertFalse(CommitmentLockVerifier.isEffectivelyLocked(res.updatedState))
    }

    @Test
    fun rejectsExpiredMismatchedAndTamperedTokens() {
        val state = CommitmentLockState(
            commitmentId = "cmt-android-parity-01",
            active = true,
            trustedPublicKeyHex = rfcTest1Pub
        )
        val token = CommitmentLockVerifier.parseSignedTokenJson(tempTokenJson).getOrThrow()

        // Expired token
        val expired = CommitmentLockVerifier.verifyAndApplyReleaseToken(
            state,
            token,
            Instant.parse("2026-12-29T01:00:01.000Z")
        )
        assertFalse(expired.ok)
        assertTrue(expired.reason.contains("expired", ignoreCase = true))

        // Tampered payload
        val tampered = token.copy(payload = token.payload.copy(durationMinutes = 999))
        val badSig = CommitmentLockVerifier.verifyAndApplyReleaseToken(
            state,
            tampered,
            Instant.parse("2026-12-29T00:10:00.000Z")
        )
        assertFalse(badSig.ok)
        assertTrue(badSig.reason.contains("signature", ignoreCase = true))

        // Commitment ID mismatch
        val wrongState = state.copy(commitmentId = "cmt-different")
        val mismatch = CommitmentLockVerifier.verifyAndApplyReleaseToken(
            wrongState,
            token,
            Instant.parse("2026-12-29T00:10:00.000Z")
        )
        assertFalse(mismatch.ok)
        assertTrue(mismatch.reason.contains("does not match", ignoreCase = true))
    }

    @Test
    fun validateAndBuildActivationPreventsPermanentSelfLockout() {
        val now = Instant.parse("2027-01-02T00:00:00.000Z")

        // No duration and no public key must be rejected
        val selfLock = CommitmentLockVerifier.validateAndBuildActivation(
            publicKeyHex = "",
            durationHours = null,
            commitmentId = "cmt-self-lock",
            now = now
        )
        assertTrue(selfLock.isFailure)
        assertTrue(selfLock.exceptionOrNull()?.message?.contains("lockout", ignoreCase = true) == true)

        // Invalid public key must be rejected even with a duration
        val badKey = CommitmentLockVerifier.validateAndBuildActivation(
            publicKeyHex = "not-a-hex-key",
            durationHours = 24L,
            commitmentId = "cmt-bad-key",
            now = now
        )
        assertTrue(badKey.isFailure)

        // Non-positive duration must be rejected
        val zeroDuration = CommitmentLockVerifier.validateAndBuildActivation(
            publicKeyHex = "",
            durationHours = 0L,
            commitmentId = "cmt-zero",
            now = now
        )
        assertTrue(zeroDuration.isFailure)

        // Duration-only activation succeeds and sets endsAtIso
        val timed = CommitmentLockVerifier.validateAndBuildActivation(
            publicKeyHex = "",
            durationHours = 72L,
            commitmentId = "cmt-timed",
            now = now
        ).getOrThrow()
        assertTrue(timed.active)
        assertEquals("2027-01-05T00:00:00Z", timed.endsAtIso)
        assertTrue(CommitmentLockVerifier.isEffectivelyLocked(timed, now.plusSeconds(3600)))

        // Indefinite activation succeeds when valid Ed25519 public key is provided
        val keyed = CommitmentLockVerifier.validateAndBuildActivation(
            publicKeyHex = rfcTest1Pub.uppercase(),
            durationHours = null,
            commitmentId = "cmt-keyed",
            now = now
        ).getOrThrow()
        assertTrue(keyed.active)
        assertEquals("", keyed.endsAtIso)
        assertEquals(rfcTest1Pub, keyed.trustedPublicKeyHex)
    }

    @Test
    fun tracksExpiryFormatsRemainingAndClearsExpiredLocks() {
        val now = Instant.parse("2027-01-02T00:00:00.000Z")
        val state = CommitmentLockState(
            commitmentId = "cmt-expiry-01",
            active = true,
            endsAtIso = "2027-01-04T04:30:00Z"
        )

        assertFalse(CommitmentLockVerifier.isExpired(state, now))
        assertEquals("2d 4h", CommitmentLockVerifier.formatRemainingDuration(state.endsAtIso, now))
        assertEquals("45m", CommitmentLockVerifier.formatRemainingDuration("2027-01-02T00:45:00Z", now))
        assertEquals("<1m", CommitmentLockVerifier.formatRemainingDuration("2027-01-02T00:00:30Z", now))

        val activeStatus = CommitmentLockVerifier.describeStatus(state, "Deep Study", now)
        assertEquals(CommitmentLockPhase.ACTIVE, activeStatus.phase)
        assertTrue(activeStatus.effectivelyLocked)
        assertTrue(activeStatus.summary.contains("2d 4h left"))

        // Calling clearExpiredLock before expiry must not unlock
        val unchanged = CommitmentLockVerifier.clearExpiredLock(state, now.plusSeconds(60))
        assertTrue(unchanged.active)

        // Temporary release status
        val tempState = state.copy(temporaryReleaseUntilIso = "2027-01-02T01:15:00Z")
        val tempStatus = CommitmentLockVerifier.describeStatus(tempState, "Deep Study", now)
        assertEquals(CommitmentLockPhase.TEMPORARY_RELEASE, tempStatus.phase)
        assertFalse(tempStatus.effectivelyLocked)
        assertEquals("1h 15m", tempStatus.remainingText)

        // After expiry, status is EXPIRED and clearExpiredLock resets to unlocked
        val afterExpiry = Instant.parse("2027-01-04T04:30:00Z")
        assertTrue(CommitmentLockVerifier.isExpired(state, afterExpiry))
        assertFalse(CommitmentLockVerifier.isEffectivelyLocked(state, afterExpiry))
        val expiredStatus = CommitmentLockVerifier.describeStatus(state, "Deep Study", afterExpiry)
        assertEquals(CommitmentLockPhase.EXPIRED, expiredStatus.phase)
        assertFalse(expiredStatus.effectivelyLocked)

        val cleared = CommitmentLockVerifier.clearExpiredLock(state, afterExpiry)
        assertFalse(cleared.active)
        assertEquals("", cleared.endsAtIso)
        assertEquals(CommitmentLockPhase.UNLOCKED, CommitmentLockVerifier.describeStatus(cleared, "Deep Study", afterExpiry).phase)
    }
}
