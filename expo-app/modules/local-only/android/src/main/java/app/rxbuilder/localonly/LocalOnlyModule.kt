package app.rxbuilder.localonly

import android.content.res.Resources
import android.net.Uri
import androidx.fragment.app.DialogFragment
import androidx.fragment.app.FragmentActivity
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.TimeZone

/** Its code tells the app what to say. */
class Trouble(code: String, what: String) : CodedException(code, what, null)

class LocalOnlyModule : Module() {
  private val biometrics by lazy { Biometrics(appContext.reactContext ?: throw Exceptions.ReactContextLost()) }

  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  /** How often the app was locked. What was about to be saved then is dropped. */
  @Volatile private var locks = 0
  private lateinit var place: AppContextActivityResultLauncher<FileToSave, Uri?>

  override fun definition() = ModuleDefinition {
    Name("LocalOnly")

    OnNewIntent { appContext.currentActivity?.intent = it }
    OnActivityEntersBackground { appContext.currentActivity?.let(Cover::onLeave) }

    RegisterActivityContracts {
      // The app was closed while the question was open, and what was to be saved is gone.
      place = registerForActivityResult(SaveFile()) { _, chosen -> chosen?.let { SaveFile.remove(context, it) } }
    }

    // Android makes no backups of the app at all (`allowBackup` in app.json).
    Function("keepOutOfBackups") { _: String -> }

    // From the settings of the phone, not from where it is.
    Function("country") { mapOf("region" to Resources.getSystem().configuration.locales[0].country, "zone" to TimeZone.getDefault().id) }

    Function("biometrics") { biometrics.kind() }
    AsyncFunction("putSecret") { name: String, secret: ByteArray, strict: Boolean -> biometrics.put(name, secret, strict) }
    AsyncFunction("takeSecret") Coroutine { name: String, reason: String ->
      biometrics.take(name, reason, appContext.currentActivity as? FragmentActivity ?: throw Exceptions.MissingActivity())
    }
    AsyncFunction("removeSecret") { name: String -> biometrics.remove(name) }

    AsyncFunction("stretch") { passphrase: String, salt: ByteArray, iterations: Int -> Sealing.stretch(passphrase, salt, iterations) }
    Function("derive") { key: ByteArray, purpose: String -> Sealing.hkdf(key, ByteArray(32), purpose) }
    AsyncFunction("wrap") { key: ByteArray, inner: ByteArray -> Sealing.wrap(key, inner) }
    AsyncFunction("unwrap") { key: ByteArray, wrapped: ByteArray -> Sealing.unwrap(key, wrapped) }
    AsyncFunction("seal") { key: ByteArray, data: ByteArray, context: String -> Sealing.seal(key, data, context) }
    AsyncFunction("unseal") { key: ByteArray, sealed: ByteArray, context: String -> Sealing.unseal(key, sealed, context) }
    AsyncFunction("newPair") { -> Sealing.newPair() }
    AsyncFunction("sealFor") { publicKey: ByteArray, data: ByteArray, context: String -> Sealing.sealFor(publicKey, data, context) }
    AsyncFunction("unsealWith") { privateKey: ByteArray, sealed: ByteArray, context: String -> Sealing.unsealWith(privateKey, sealed, context) }

    // The reminder to support the app. "ask": without the permission, "off": turned off in the settings of the phone.
    AsyncFunction("reminderState") { -> SupportReminder.state(context) }
    AsyncFunction("planReminder") { day: String, hour: Int, title: String, text: String -> SupportReminder.plan(context, day, hour, title, text) }
    AsyncFunction("plannedReminder") { -> SupportReminder.planned(context) }
    Function("cancelReminder") { -> SupportReminder.cancel(context) }
    Function("reminderTapped") { -> SupportReminder.tapped(appContext.currentActivity) }

    // See `src/age/age.ts`.
    AsyncFunction("ageNeeded") Coroutine { -> AgeRange.needed(context) }
    AsyncFunction("ageRange") Coroutine { -> AgeRange.ask(appContext.currentActivity ?: throw Exceptions.MissingActivity()) }

    // Whether the clinician chose a place for it.
    AsyncFunction("saveFile") Coroutine { name: String, content: ByteArray, type: String ->
      val mine = locks
      val chosen = place.launch(FileToSave(name, type)) ?: return@Coroutine false
      if (locks != mine) {
        SaveFile.remove(context, chosen)
        return@Coroutine false
      }
      withContext(Dispatchers.IO) { SaveFile.write(context, chosen, content) }
      true
    }

    // Once the app has decided whether to lock, what is on screen may be seen again.
    AsyncFunction("uncover") { ->
      Cover.back()
    }.runOnQueue(Queues.MAIN)

    // A question that is still open can name a patient.
    AsyncFunction("closeQuestions") { ->
      locks++
      val fragments = (appContext.currentActivity as? FragmentActivity)?.supportFragmentManager
      (fragments?.findFragmentByTag("com.facebook.catalyst.react.dialog.DialogModule") as? DialogFragment)?.dismissAllowingStateLoss()
      Unit
    }.runOnQueue(Queues.MAIN)
  }
}
