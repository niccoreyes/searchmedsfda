package app.rxbuilder.localonly

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.spec.MGF1ParameterSpec
import java.security.spec.X509EncodedKeySpec
import javax.crypto.Cipher
import javax.crypto.spec.OAEPParameterSpec
import javax.crypto.spec.PSource
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext

/**
 * Secrets that open only with a private key in the Android Keystore, which the phone lets work only
 * after a face or fingerprint was recognised. Closing one needs no question.
 */
class Biometrics(private val context: Context) {
  private val kept = context.getSharedPreferences("rx-builder-unlock", Context.MODE_PRIVATE)
  private val keys = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
  private val padding = OAEPParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA1, PSource.PSpecified.DEFAULT)
  private fun cipher() = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding")

  fun kind(): String {
    if (BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG) != BiometricManager.BIOMETRIC_SUCCESS) return "none"
    fun has(feature: String) = context.packageManager.hasSystemFeature(feature)
    val face = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && has(PackageManager.FEATURE_FACE)
    return if (!face) "fingerprint" else if (has(PackageManager.FEATURE_FINGERPRINT)) "either" else "face unlock"
  }

  fun put(name: String, secret: ByteArray, strict: Boolean) {
    remove(name)
    val spec = KeyGenParameterSpec.Builder(name, KeyProperties.PURPOSE_DECRYPT)
      .setKeySize(2048)
      .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA1)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_RSA_OAEP)
      .setUserAuthenticationRequired(true)
      .setInvalidatedByBiometricEnrollment(strict)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
    val pair = try {
      KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, "AndroidKeyStore").apply { initialize(spec.build()) }.generateKeyPair()
    } catch (error: Exception) {
      throw Trouble("ERR_UNAVAILABLE", "The Keystore made no key: ${error.message}")
    }
    // Outside the Keystore the public key asks for nothing.
    val open = KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(pair.public.encoded))
    val closed = cipher().apply { init(Cipher.ENCRYPT_MODE, open, padding) }.doFinal(secret)
    if (!kept.edit().putString(name, Base64.encodeToString(closed, Base64.NO_WRAP)).commit()) throw Trouble("ERR_UNAVAILABLE", "Not written.")
  }

  suspend fun take(name: String, reason: String, activity: FragmentActivity): ByteArray {
    val closed = kept.getString(name, null)?.let { Base64.decode(it, Base64.NO_WRAP) } ?: throw Trouble("ERR_GONE", "Nothing is kept.")
    val cipher = try {
      cipher().apply { init(Cipher.DECRYPT_MODE, keys.getKey(name, null) as? PrivateKey ?: throw Trouble("ERR_GONE", "The key is gone."), padding) }
    } catch (error: KeyPermanentlyInvalidatedException) {
      throw Trouble("ERR_GONE", "A face or fingerprint was added.")
    }
    val answer = withContext(Dispatchers.Main) { ask(activity, reason, cipher) }
    return answer.cryptoObject!!.cipher!!.doFinal(closed)
  }

  private suspend fun ask(activity: FragmentActivity, reason: String, cipher: Cipher) = suspendCancellableCoroutine<BiometricPrompt.AuthenticationResult> { waiting ->
    val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(context), object : BiometricPrompt.AuthenticationCallback() {
      override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = waiting.resume(result)
      override fun onAuthenticationError(code: Int, text: CharSequence) = waiting.resumeWithException(
        when (code) {
          BiometricPrompt.ERROR_USER_CANCELED, BiometricPrompt.ERROR_NEGATIVE_BUTTON, BiometricPrompt.ERROR_CANCELED, BiometricPrompt.ERROR_TIMEOUT -> Trouble("ERR_CANCELLED", "$text")
          BiometricPrompt.ERROR_LOCKOUT, BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> Trouble("ERR_LOCKED_OUT", "$text")
          BiometricPrompt.ERROR_NO_BIOMETRICS, BiometricPrompt.ERROR_HW_NOT_PRESENT, BiometricPrompt.ERROR_HW_UNAVAILABLE -> Trouble("ERR_UNAVAILABLE", "$text")
          else -> Trouble("ERR_NOT_RECOGNISED", "$text")
        },
      )
    })
    // No device credential: the passphrase of the app is the other way in, never the PIN of the phone.
    prompt.authenticate(
      BiometricPrompt.PromptInfo.Builder().setTitle(reason).setNegativeButtonText(context.getString(android.R.string.cancel))
        .setAllowedAuthenticators(BIOMETRIC_STRONG).setConfirmationRequired(false).build(),
      BiometricPrompt.CryptoObject(cipher),
    )
    waiting.invokeOnCancellation { prompt.cancelAuthentication() }
  }

  fun remove(name: String) {
    if (keys.containsAlias(name)) keys.deleteEntry(name)
    kept.edit().remove(name).commit()
  }
}
