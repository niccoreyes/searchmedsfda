package app.rxbuilder.localonly

import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/** Android's own implementations: PBKDF2, HMAC, AES-256-GCM and ECDH on P-256. */
object Sealing {
  fun stretch(passphrase: String, salt: ByteArray, iterations: Int): ByteArray =
    SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(PBEKeySpec(passphrase.toCharArray(), salt, iterations, 256)).encoded

  private fun hmac(key: ByteArray, data: ByteArray) = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(key, "HmacSHA256")) }.doFinal(data)
  /** RFC 5869. The first block is all that 32 bytes need. */
  fun hkdf(secret: ByteArray, salt: ByteArray, purpose: String) = hmac(hmac(salt, secret), purpose.toByteArray() + 1)

  private fun gcm(mode: Int, key: ByteArray, context: String, nonce: ByteArray? = null) = Cipher.getInstance("AES/GCM/NoPadding").apply {
    val secret = SecretKeySpec(key, "AES")
    if (nonce == null) init(mode, secret) else init(mode, secret, GCMParameterSpec(128, nonce))
    updateAAD(context.toByteArray())
  }
  /** A new random nonce, the ciphertext and the tag, in one. */
  fun seal(key: ByteArray, data: ByteArray, context: String): ByteArray = gcm(Cipher.ENCRYPT_MODE, key, context).let { it.iv + it.doFinal(data) }
  fun unseal(key: ByteArray, sealed: ByteArray, context: String): ByteArray = try {
    gcm(Cipher.DECRYPT_MODE, key, context, sealed.copyOf(12)).doFinal(sealed, 12, sealed.size - 12)
  } catch (error: Exception) {
    throw Trouble("ERR_WRONG_KEY", "It does not open.")
  }

  /** RFC 3394. */
  fun wrap(key: ByteArray, inner: ByteArray): ByteArray =
    Cipher.getInstance("AESWrap").apply { init(Cipher.WRAP_MODE, SecretKeySpec(key, "AES")) }.wrap(SecretKeySpec(inner, "AES"))
  fun unwrap(key: ByteArray, wrapped: ByteArray): ByteArray = try {
    Cipher.getInstance("AESWrap").apply { init(Cipher.UNWRAP_MODE, SecretKeySpec(key, "AES")) }.unwrap(wrapped, "AES", Cipher.SECRET_KEY).encoded
  } catch (error: Exception) {
    throw Trouble("ERR_WRONG_KEY", "It does not open.")
  }

  /** The public key and then the private one. */
  fun newPair(): List<ByteArray> = pair().let { listOf(it.public.encoded, it.private.encoded) }
  private fun pair() = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()

  private fun shared(mine: PrivateKey, theirs: ByteArray, sender: ByteArray): ByteArray {
    val secret = KeyAgreement.getInstance("ECDH").apply {
      init(mine)
      doPhase(KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(theirs)), true)
    }.generateSecret()
    return hkdf(secret, sender, "form")
  }
  /** Anyone can close it. Only the private key opens it. */
  fun sealFor(publicKey: ByteArray, data: ByteArray, context: String): ByteArray {
    val once = pair()
    val sender = once.public.encoded
    return byteArrayOf(sender.size.toByte()) + sender + seal(shared(once.private, publicKey, sender), data, context)
  }
  fun unsealWith(privateKey: ByteArray, sealed: ByteArray, context: String): ByteArray {
    val end = 1 + sealed[0]
    val sender = sealed.copyOfRange(1, end)
    val mine = KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(privateKey))
    return unseal(shared(mine, sender, sender), sealed.copyOfRange(end, sealed.size), context)
  }
}
