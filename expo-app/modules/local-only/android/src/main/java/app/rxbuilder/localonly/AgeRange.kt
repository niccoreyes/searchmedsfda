package app.rxbuilder.localonly

import android.app.Activity
import android.content.Context
import com.google.android.gms.tasks.Task
import com.google.android.play.agesignals.AgeSignalsAccessRequest
import com.google.android.play.agesignals.AgeSignalsManagerFactory
import com.google.android.play.agesignals.AgeSignalsRequest
import com.google.android.play.agesignals.ApplicableAgeFeaturesRequest
import com.google.android.play.agesignals.model.AgeSignalsStatus
import com.google.android.play.agesignals.model.ApplicableAgeFeature
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** The age range from Google Play, where a law wants apps to ask for it. */
object AgeRange {
  /** Google Play goes by the place and the account. A phone without Google Play needs no answer. */
  suspend fun needed(context: Context): Boolean = try {
    AgeSignalsManagerFactory.create(context).getApplicableAgeFeatures(ApplicableAgeFeaturesRequest.builder().build()).answer()
      .features().contains(ApplicableAgeFeature.MANDATORY_SHARING)
  } catch (_: Exception) {
    false
  }

  suspend fun ask(activity: Activity): Map<String, Any?> {
    val play = AgeSignalsManagerFactory.create(activity.applicationContext)
    return when (val status = play.requestAgeSignalsAccess(AgeSignalsAccessRequest.builder().setActivity(activity).build()).answer().ageSignalsStatus()) {
      AgeSignalsStatus.SHARED -> play.checkAgeSignals(AgeSignalsRequest.builder().build()).answer().let {
        mapOf("answer" to "shared", "lowest" to it.ageLower(), "highest" to it.ageUpper())
      }
      AgeSignalsStatus.NOT_SHARED -> mapOf("answer" to "declined", "lowest" to null, "highest" to null)
      // Such as an age that Google Play still has to check, which it asks for itself. The app asks again when it opens the next time.
      else -> throw Trouble("AGE", "Google Play has no answer yet ($status).")
    }
  }

  private suspend fun <T> Task<T>.answer(): T = suspendCancellableCoroutine { waiting ->
    addOnSuccessListener { waiting.resume(it) }
    addOnFailureListener { waiting.resumeWithException(it) }
    addOnCanceledListener { waiting.cancel() }
  }
}
