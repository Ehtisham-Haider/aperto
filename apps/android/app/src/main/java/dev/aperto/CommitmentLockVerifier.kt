package dev.aperto

import java.math.BigInteger
import java.security.MessageDigest
import java.time.Duration
import java.time.Instant

/**
 * Pure-Kotlin RFC 8032 Ed25519 signature verifier.
 *
 * Works on Android API 26+ (before JCA added native Ed25519 in API 33) and in standalone JVM
 * JUnit tests without external cryptography dependencies.
 *
 * Security note: Verification operates strictly on public values (public key, message, signature).
 * Private keys never touch the locked device.
 */
object Ed25519Verifier {
    private val TWO: BigInteger = BigInteger.valueOf(2)
    private val P: BigInteger = BigInteger.ONE.shiftLeft(255).subtract(BigInteger.valueOf(19))
    private val L: BigInteger = BigInteger.ONE.shiftLeft(252)
        .add(BigInteger("27742317777372353535851937790883648493"))
    private val D: BigInteger = modP(
        BigInteger.valueOf(-121665).multiply(BigInteger.valueOf(121666).modInverse(P))
    )
    private val SQRT_M1: BigInteger = TWO.modPow(P.subtract(BigInteger.ONE).shiftRight(2), P)
    private val EXP_P_PLUS_3_DIV_8: BigInteger = P.add(BigInteger.valueOf(3)).shiftRight(3)

    private data class Point(
        val x: BigInteger,
        val y: BigInteger,
        val z: BigInteger,
        val t: BigInteger
    )

    private val NEUTRAL = Point(BigInteger.ZERO, BigInteger.ONE, BigInteger.ONE, BigInteger.ZERO)

    private val BASE_POINT: Point = run {
        val by = modP(BigInteger.valueOf(4).multiply(BigInteger.valueOf(5).modInverse(P)))
        val bx = recoverX(by, 0) ?: error("Invalid Ed25519 base point")
        Point(bx, by, BigInteger.ONE, modP(bx.multiply(by)))
    }

    fun verify(publicKey: ByteArray, message: ByteArray, signature: ByteArray): Boolean {
        if (publicKey.size != 32 || signature.size != 64) return false

        val rBytes = signature.copyOfRange(0, 32)
        val sBytes = signature.copyOfRange(32, 64)

        val s = decodeLittleEndian(sBytes)
        if (s.signum() < 0 || s >= L) return false

        val aPoint = decodePoint(publicKey) ?: return false
        val rPoint = decodePoint(rBytes) ?: return false

        val sha512 = MessageDigest.getInstance("SHA-512")
        sha512.update(rBytes)
        sha512.update(publicKey)
        sha512.update(message)
        val k = decodeLittleEndian(sha512.digest()).mod(L)

        // Check [S]B == R + [k]A
        val left = scalarMult(s, BASE_POINT)
        val right = pointAdd(rPoint, scalarMult(k, aPoint))
        val leftEnc = encodePoint(left)
        val rightEnc = encodePoint(right)
        return leftEnc.contentEquals(rightEnc)
    }

    private fun modP(value: BigInteger): BigInteger = value.mod(P)

    private fun decodeLittleEndian(bytes: ByteArray): BigInteger {
        val be = ByteArray(bytes.size)
        for (i in bytes.indices) {
            be[bytes.size - 1 - i] = bytes[i]
        }
        return BigInteger(1, be)
    }

    private fun encodeLittleEndian32(value: BigInteger): ByteArray {
        val normalized = value.mod(P)
        val be = normalized.toByteArray()
        val out = ByteArray(32)
        var outIdx = 0
        for (i in be.size - 1 downTo 0) {
            if (outIdx >= 32) break
            out[outIdx++] = be[i]
        }
        return out
    }

    private fun recoverX(y: BigInteger, sign: Int): BigInteger? {
        if (y >= P) return null
        val y2 = modP(y.multiply(y))
        val x2Num = modP(y2.subtract(BigInteger.ONE))
        val x2Den = modP(D.multiply(y2).add(BigInteger.ONE))
        if (x2Den.signum() == 0) return null
        val x2 = modP(x2Num.multiply(x2Den.modInverse(P)))
        if (x2.signum() == 0) {
            return if (sign == 1) null else BigInteger.ZERO
        }
        var x = x2.modPow(EXP_P_PLUS_3_DIV_8, P)
        if (modP(x.multiply(x)).subtract(x2).mod(P).signum() != 0) {
            x = modP(x.multiply(SQRT_M1))
        }
        if (modP(x.multiply(x)).subtract(x2).mod(P).signum() != 0) {
            return null
        }
        val parity = if (x.testBit(0)) 1 else 0
        if (parity != sign) {
            x = modP(P.subtract(x))
        }
        return x
    }

    private fun decodePoint(encoded: ByteArray): Point? {
        if (encoded.size != 32) return null
        val copy = encoded.copyOf()
        val sign = (copy[31].toInt() ushr 7) and 1
        copy[31] = (copy[31].toInt() and 0x7F).toByte()
        val y = decodeLittleEndian(copy)
        if (y >= P) return null
        val x = recoverX(y, sign) ?: return null
        return Point(x, y, BigInteger.ONE, modP(x.multiply(y)))
    }

    private fun encodePoint(point: Point): ByteArray {
        val zInv = point.z.modInverse(P)
        val x = modP(point.x.multiply(zInv))
        val y = modP(point.y.multiply(zInv))
        val out = encodeLittleEndian32(y)
        if (x.testBit(0)) {
            out[31] = (out[31].toInt() or 0x80).toByte()
        }
        return out
    }

    private fun pointAdd(p: Point, q: Point): Point {
        val a = modP(p.y.subtract(p.x).multiply(q.y.subtract(q.x)))
        val b = modP(p.y.add(p.x).multiply(q.y.add(q.x)))
        val c = modP(TWO.multiply(p.t).multiply(q.t).multiply(D))
        val d = modP(TWO.multiply(p.z).multiply(q.z))
        val e = modP(b.subtract(a))
        val f = modP(d.subtract(c))
        val g = modP(d.add(c))
        val h = modP(b.add(a))
        return Point(
            x = modP(e.multiply(f)),
            y = modP(g.multiply(h)),
            z = modP(f.multiply(g)),
            t = modP(e.multiply(h))
        )
    }

    private fun pointDouble(p: Point): Point {
        val a = modP(p.x.multiply(p.x))
        val b = modP(p.y.multiply(p.y))
        val c = modP(TWO.multiply(modP(p.z.multiply(p.z))))
        val h = modP(a.add(b))
        val xy = modP(p.x.add(p.y))
        val e = modP(h.subtract(modP(xy.multiply(xy))))
        val g = modP(a.subtract(b))
        val f = modP(c.add(g))
        return Point(
            x = modP(e.multiply(f)),
            y = modP(g.multiply(h)),
            z = modP(f.multiply(g)),
            t = modP(e.multiply(h))
        )
    }

    private fun scalarMult(scalar: BigInteger, point: Point): Point {
        var result = NEUTRAL
        var addend = point
        var k = scalar
        while (k.signum() > 0) {
            if (k.testBit(0)) {
                result = pointAdd(result, addend)
            }
            addend = pointDouble(addend)
            k = k.shiftRight(1)
        }
        return result
    }
}

enum class ReleaseType(val wireValue: String) {
    TEMPORARY("temporary"),
    PERMANENT("permanent"),
    EMERGENCY("emergency");

    companion object {
        fun fromWire(raw: String): ReleaseType? = entries.firstOrNull { it.wireValue == raw }
    }
}

data class ReleaseTokenPayload(
    val commitmentId: String,
    val nonce: String,
    val releaseType: ReleaseType,
    val issuedAt: String,
    val expiresAt: String,
    val durationMinutes: Int? = null,
    val approvedBy: String
)

data class SignedReleaseToken(
    val payload: ReleaseTokenPayload,
    val signatureHex: String
)

data class CommitmentLockState(
    val commitmentId: String = "",
    val active: Boolean = false,
    val trustedPublicKeyHex: String = "",
    val endsAtIso: String = "",
    val temporaryReleaseUntilIso: String = "",
    val usedNonces: Set<String> = emptySet()
)

data class ReleaseVerificationResult(
    val ok: Boolean,
    val reason: String,
    val updatedState: CommitmentLockState
)

enum class CommitmentLockPhase {
    UNLOCKED,
    ACTIVE,
    TEMPORARY_RELEASE,
    EXPIRED
}

data class CommitmentDurationOption(
    val key: String,
    val label: String,
    val hours: Long?
)

data class CommitmentLockStatus(
    val phase: CommitmentLockPhase,
    val effectivelyLocked: Boolean,
    val remainingText: String?,
    val summary: String
)

/**
 * Cross-platform Commitment Lock token verifier matching `@aperto/core` and `crates/aperto-core`.
 * Enforces: commitment ID binding, Ed25519 signature validity, expiry, and single-use nonce replay protection.
 */
object CommitmentLockVerifier {
    val DURATION_OPTIONS: List<CommitmentDurationOption> = listOf(
        CommitmentDurationOption("1h", "1 hour", 1L),
        CommitmentDurationOption("24h", "24 hours", 24L),
        CommitmentDurationOption("3d", "3 days", 72L),
        CommitmentDurationOption("7d", "7 days", 168L),
        CommitmentDurationOption("14d", "14 days", 336L),
        CommitmentDurationOption("30d", "30 days", 720L),
        CommitmentDurationOption("indefinite", "No expiry (key)", null)
    )

    fun isValidPublicKeyHex(rawHex: String): Boolean {
        val bytes = decodeHex(rawHex.trim()) ?: return false
        return bytes.size == 32
    }

    fun isEffectivelyLocked(state: CommitmentLockState, now: Instant = Instant.now()): Boolean {
        if (!state.active) return false
        if (state.endsAtIso.isNotBlank()) {
            val endsAt = parseInstant(state.endsAtIso)
            if (endsAt != null && !now.isBefore(endsAt)) {
                return false
            }
        }
        if (state.temporaryReleaseUntilIso.isNotBlank()) {
            val until = parseInstant(state.temporaryReleaseUntilIso)
            if (until != null && now.isBefore(until)) {
                return false
            }
        }
        return true
    }

    fun isExpired(state: CommitmentLockState, now: Instant = Instant.now()): Boolean {
        if (!state.active || state.endsAtIso.isBlank()) return false
        val endsAt = parseInstant(state.endsAtIso) ?: return false
        return !now.isBefore(endsAt)
    }

    /**
     * Validates activation inputs and builds an active [CommitmentLockState].
     * Prevents accidental permanent self-lockout when no duration and no Ed25519 public key are supplied.
     */
    fun validateAndBuildActivation(
        publicKeyHex: String,
        durationHours: Long?,
        commitmentId: String,
        now: Instant = Instant.now()
    ): Result<CommitmentLockState> {
        val cleanKey = publicKeyHex.trim().lowercase()
        if (cleanKey.isNotEmpty() && !isValidPublicKeyHex(cleanKey)) {
            return Result.failure(
                IllegalArgumentException("Public key must be exactly 32 bytes (64 hex characters).")
            )
        }
        if (durationHours != null && durationHours <= 0L) {
            return Result.failure(
                IllegalArgumentException("Commitment duration must be positive.")
            )
        }
        if (durationHours == null && cleanKey.isEmpty()) {
            return Result.failure(
                IllegalArgumentException(
                    "Select a duration or provide a trusted contact Ed25519 public key to prevent permanent lockout."
                )
            )
        }
        val cleanId = commitmentId.trim()
        if (cleanId.isEmpty()) {
            return Result.failure(IllegalArgumentException("Commitment ID cannot be empty."))
        }
        val endsAtIso = durationHours?.let { now.plus(Duration.ofHours(it)).toString() } ?: ""
        return Result.success(
            CommitmentLockState(
                commitmentId = cleanId,
                active = true,
                trustedPublicKeyHex = cleanKey,
                endsAtIso = endsAtIso,
                temporaryReleaseUntilIso = "",
                usedNonces = emptySet()
            )
        )
    }

    /**
     * Clears an expired Commitment Lock so the user can return to Flexible Mode or start a new lock.
     * Leaves active, unexpired locks untouched.
     */
    fun clearExpiredLock(
        state: CommitmentLockState,
        now: Instant = Instant.now()
    ): CommitmentLockState {
        if (!isExpired(state, now)) return state
        return state.copy(
            active = false,
            endsAtIso = "",
            temporaryReleaseUntilIso = "",
            usedNonces = emptySet()
        )
    }

    fun formatRemainingDuration(targetIso: String, now: Instant = Instant.now()): String? {
        if (targetIso.isBlank()) return null
        val target = parseInstant(targetIso) ?: return null
        if (!now.isBefore(target)) return null
        val totalMinutes = Duration.between(now, target).toMinutes()
        if (totalMinutes <= 0L) return "<1m"
        val days = totalMinutes / (24L * 60L)
        val hours = (totalMinutes % (24L * 60L)) / 60L
        val minutes = totalMinutes % 60L
        return when {
            days > 0L && hours > 0L -> "${days}d ${hours}h"
            days > 0L -> "${days}d"
            hours > 0L && minutes > 0L -> "${hours}h ${minutes}m"
            hours > 0L -> "${hours}h"
            else -> "${minutes}m"
        }
    }

    fun describeStatus(
        state: CommitmentLockState,
        commitmentName: String = "",
        now: Instant = Instant.now()
    ): CommitmentLockStatus {
        val label = commitmentName.trim().ifEmpty { "Focus Sprint" }
        if (!state.active) {
            return CommitmentLockStatus(
                phase = CommitmentLockPhase.UNLOCKED,
                effectivelyLocked = false,
                remainingText = null,
                summary = "Flexible Mode"
            )
        }
        if (isExpired(state, now)) {
            return CommitmentLockStatus(
                phase = CommitmentLockPhase.EXPIRED,
                effectivelyLocked = false,
                remainingText = null,
                summary = "EXPIRED ($label)"
            )
        }
        val tempRemaining = formatRemainingDuration(state.temporaryReleaseUntilIso, now)
        if (tempRemaining != null) {
            return CommitmentLockStatus(
                phase = CommitmentLockPhase.TEMPORARY_RELEASE,
                effectivelyLocked = false,
                remainingText = tempRemaining,
                summary = "TEMP RELEASE ($tempRemaining left)"
            )
        }
        val lockRemaining = formatRemainingDuration(state.endsAtIso, now)
        val suffix = if (lockRemaining != null) " • $lockRemaining left" else " • until released"
        return CommitmentLockStatus(
            phase = CommitmentLockPhase.ACTIVE,
            effectivelyLocked = true,
            remainingText = lockRemaining,
            summary = "ACTIVE ($label$suffix)"
        )
    }

    fun canonicalize(payload: ReleaseTokenPayload): String {
        val durationPart = payload.durationMinutes?.toString() ?: "null"
        return buildString {
            append("{\"commitmentId\":")
            append(jsonString(payload.commitmentId))
            append(",\"nonce\":")
            append(jsonString(payload.nonce))
            append(",\"releaseType\":")
            append(jsonString(payload.releaseType.wireValue))
            append(",\"issuedAt\":")
            append(jsonString(payload.issuedAt))
            append(",\"expiresAt\":")
            append(jsonString(payload.expiresAt))
            append(",\"durationMinutes\":")
            append(durationPart)
            append(",\"approvedBy\":")
            append(jsonString(payload.approvedBy))
            append('}')
        }
    }

    fun verifyAndApplyReleaseToken(
        state: CommitmentLockState,
        token: SignedReleaseToken,
        now: Instant = Instant.now()
    ): ReleaseVerificationResult {
        if (!state.active) {
            return ReleaseVerificationResult(false, "No active Commitment Lock to release", state)
        }
        if (state.commitmentId.isNotBlank() && token.payload.commitmentId != state.commitmentId) {
            return ReleaseVerificationResult(
                false,
                "Token commitment ID does not match active commitment",
                state
            )
        }
        val pubBytes = decodeHex(state.trustedPublicKeyHex.trim())
        if (pubBytes == null || pubBytes.size != 32) {
            return ReleaseVerificationResult(
                false,
                "No valid 32-byte trusted contact Ed25519 public key registered",
                state
            )
        }
        val sigBytes = decodeHex(token.signatureHex.trim())
        if (sigBytes == null || sigBytes.size != 64) {
            return ReleaseVerificationResult(
                false,
                "Invalid Ed25519 signature length (expected 64 bytes / 128 hex chars)",
                state
            )
        }
        val messageBytes = canonicalize(token.payload).toByteArray(Charsets.UTF_8)
        if (!Ed25519Verifier.verify(pubBytes, messageBytes, sigBytes)) {
            return ReleaseVerificationResult(
                false,
                "Invalid Ed25519 cryptographic signature on release token",
                state
            )
        }
        val expiresAt = parseInstant(token.payload.expiresAt)
            ?: return ReleaseVerificationResult(false, "Release token has invalid expiresAt timestamp", state)
        if (now.isAfter(expiresAt)) {
            return ReleaseVerificationResult(false, "Release token has expired", state)
        }
        if (token.payload.nonce.isBlank()) {
            return ReleaseVerificationResult(false, "Release token nonce is missing", state)
        }
        if (state.usedNonces.contains(token.payload.nonce)) {
            return ReleaseVerificationResult(
                false,
                "Release token nonce already used (replay blocked)",
                state
            )
        }

        val updatedNonces = state.usedNonces + token.payload.nonce
        return when (token.payload.releaseType) {
            ReleaseType.TEMPORARY -> {
                val mins = (token.payload.durationMinutes ?: 60).coerceAtLeast(1).toLong()
                val until = now.plus(Duration.ofMinutes(mins))
                val updated = state.copy(
                    temporaryReleaseUntilIso = until.toString(),
                    usedNonces = updatedNonces
                )
                ReleaseVerificationResult(
                    true,
                    "Temporary release granted until $until",
                    updated
                )
            }
            ReleaseType.PERMANENT, ReleaseType.EMERGENCY -> {
                val updated = state.copy(
                    active = false,
                    temporaryReleaseUntilIso = "",
                    usedNonces = updatedNonces
                )
                ReleaseVerificationResult(
                    true,
                    "Commitment released (${token.payload.releaseType.wireValue})",
                    updated
                )
            }
        }
    }

    /**
     * Parses a signed release token JSON string generated by `@aperto/core` or `aperto-daemon`.
     * Uses a pure-Kotlin parser so it works identically in Android runtime and JVM unit tests.
     */
    fun parseSignedTokenJson(rawJson: String): Result<SignedReleaseToken> {
        return try {
            val root = SimpleJsonParser(rawJson).parseValue() as? Map<*, *>
                ?: return Result.failure(IllegalArgumentException("Token JSON must be an object"))
            val payloadMap = root["payload"] as? Map<*, *>
                ?: return Result.failure(IllegalArgumentException("Missing 'payload' object"))
            val signatureHex = root["signatureHex"] as? String
                ?: root["signature_hex"] as? String
                ?: return Result.failure(IllegalArgumentException("Missing 'signatureHex' field"))

            val commitmentId = payloadMap["commitmentId"] as? String
                ?: payloadMap["commitment_id"] as? String
                ?: return Result.failure(IllegalArgumentException("Missing 'commitmentId'"))
            val nonce = payloadMap["nonce"] as? String
                ?: return Result.failure(IllegalArgumentException("Missing 'nonce'"))
            val releaseTypeRaw = payloadMap["releaseType"] as? String
                ?: payloadMap["release_type"] as? String
                ?: return Result.failure(IllegalArgumentException("Missing 'releaseType'"))
            val releaseType = ReleaseType.fromWire(releaseTypeRaw)
                ?: return Result.failure(IllegalArgumentException("Unsupported releaseType: $releaseTypeRaw"))
            val issuedAt = payloadMap["issuedAt"] as? String
                ?: payloadMap["issued_at"] as? String
                ?: return Result.failure(IllegalArgumentException("Missing 'issuedAt'"))
            val expiresAt = payloadMap["expiresAt"] as? String
                ?: payloadMap["expires_at"] as? String
                ?: return Result.failure(IllegalArgumentException("Missing 'expiresAt'"))
            val durationMinutes = when (val raw = payloadMap["durationMinutes"] ?: payloadMap["duration_minutes"]) {
                null -> null
                is Long -> raw.toInt()
                is Int -> raw
                else -> return Result.failure(IllegalArgumentException("Invalid 'durationMinutes'"))
            }
            val approvedBy = payloadMap["approvedBy"] as? String
                ?: payloadMap["approved_by"] as? String
                ?: return Result.failure(IllegalArgumentException("Missing 'approvedBy'"))

            Result.success(
                SignedReleaseToken(
                    payload = ReleaseTokenPayload(
                        commitmentId = commitmentId,
                        nonce = nonce,
                        releaseType = releaseType,
                        issuedAt = issuedAt,
                        expiresAt = expiresAt,
                        durationMinutes = durationMinutes,
                        approvedBy = approvedBy
                    ),
                    signatureHex = signatureHex
                )
            )
        } catch (e: Exception) {
            Result.failure(IllegalArgumentException(e.message ?: "Malformed release token JSON", e))
        }
    }

    internal fun decodeHex(input: String): ByteArray? {
        if (input.isEmpty() || input.length % 2 != 0) return null
        val out = ByteArray(input.length / 2)
        for (i in out.indices) {
            val hi = hexDigit(input[i * 2])
            val lo = hexDigit(input[i * 2 + 1])
            if (hi < 0 || lo < 0) return null
            out[i] = ((hi shl 4) or lo).toByte()
        }
        return out
    }

    private fun hexDigit(c: Char): Int = when (c) {
        in '0'..'9' -> c - '0'
        in 'a'..'f' -> c - 'a' + 10
        in 'A'..'F' -> c - 'A' + 10
        else -> -1
    }

    private fun parseInstant(iso: String): Instant? = try {
        Instant.parse(iso.trim())
    } catch (_: Exception) {
        null
    }

    private fun jsonString(value: String): String = buildString(value.length + 2) {
        append('"')
        for (ch in value) {
            when (ch) {
                '"' -> append("\\\"")
                '\\' -> append("\\\\")
                '\b' -> append("\\b")
                '\u000C' -> append("\\f")
                '\n' -> append("\\n")
                '\r' -> append("\\r")
                '\t' -> append("\\t")
                else -> if (ch < ' ') {
                    append("\\u")
                    append(ch.code.toString(16).padStart(4, '0'))
                } else {
                    append(ch)
                }
            }
        }
        append('"')
    }

    private class SimpleJsonParser(private val src: String) {
        private var pos = 0

        fun parseValue(): Any? {
            skipWhitespace()
            if (pos >= src.length) throw IllegalArgumentException("Unexpected end of JSON")
            return when (src[pos]) {
                '{' -> parseObject()
                '"' -> parseString()
                't' -> parseLiteral("true", true)
                'f' -> parseLiteral("false", false)
                'n' -> parseLiteral("null", null)
                '-', in '0'..'9' -> parseInteger()
                else -> throw IllegalArgumentException("Unexpected token '${src[pos]}' at index $pos")
            }
        }

        private fun parseObject(): Map<String, Any?> {
            expect('{')
            val map = linkedMapOf<String, Any?>()
            skipWhitespace()
            if (pos < src.length && src[pos] == '}') {
                pos++
                return map
            }
            while (true) {
                skipWhitespace()
                val key = parseString()
                skipWhitespace()
                expect(':')
                val value = parseValue()
                map[key] = value
                skipWhitespace()
                if (pos >= src.length) throw IllegalArgumentException("Unterminated JSON object")
                when (src[pos]) {
                    ',' -> pos++
                    '}' -> {
                        pos++
                        return map
                    }
                    else -> throw IllegalArgumentException("Expected ',' or '}' at index $pos")
                }
            }
        }

        private fun parseString(): String {
            expect('"')
            val sb = StringBuilder()
            while (pos < src.length) {
                val ch = src[pos++]
                if (ch == '"') return sb.toString()
                if (ch == '\\') {
                    if (pos >= src.length) throw IllegalArgumentException("Unterminated escape sequence")
                    when (val esc = src[pos++]) {
                        '"' -> sb.append('"')
                        '\\' -> sb.append('\\')
                        '/' -> sb.append('/')
                        'b' -> sb.append('\b')
                        'f' -> sb.append('\u000C')
                        'n' -> sb.append('\n')
                        'r' -> sb.append('\r')
                        't' -> sb.append('\t')
                        'u' -> {
                            if (pos + 4 > src.length) throw IllegalArgumentException("Invalid unicode escape")
                            val code = src.substring(pos, pos + 4).toInt(16)
                            sb.append(code.toChar())
                            pos += 4
                        }
                        else -> throw IllegalArgumentException("Invalid escape '\\$esc'")
                    }
                } else {
                    sb.append(ch)
                }
            }
            throw IllegalArgumentException("Unterminated JSON string")
        }

        private fun parseInteger(): Long {
            val start = pos
            if (src[pos] == '-') pos++
            if (pos >= src.length || src[pos] !in '0'..'9') {
                throw IllegalArgumentException("Invalid number at index $start")
            }
            while (pos < src.length && src[pos] in '0'..'9') pos++
            return src.substring(start, pos).toLong()
        }

        private fun parseLiteral(literal: String, value: Any?): Any? {
            if (!src.startsWith(literal, pos)) {
                throw IllegalArgumentException("Expected '$literal' at index $pos")
            }
            pos += literal.length
            return value
        }

        private fun expect(expected: Char) {
            if (pos >= src.length || src[pos] != expected) {
                throw IllegalArgumentException("Expected '$expected' at index $pos")
            }
            pos++
        }

        private fun skipWhitespace() {
            while (pos < src.length && (src[pos] == ' ' || src[pos] == '\n' || src[pos] == '\r' || src[pos] == '\t')) {
                pos++
            }
        }
    }
}
