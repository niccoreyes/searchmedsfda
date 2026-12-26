package app.rxbuilder.localonly

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import java.io.Serializable

data class FileToSave(val name: String, val type: String) : Serializable

/** The system's own question where a file should go. The clinician picks the place, and the app keeps no copy. */
class SaveFile : AppContextActivityResultContract<FileToSave, Uri?> {
  override fun createIntent(context: Context, input: FileToSave): Intent =
    Intent(Intent.ACTION_CREATE_DOCUMENT)
      .addCategory(Intent.CATEGORY_OPENABLE)
      .setType(input.type)
      .putExtra(Intent.EXTRA_TITLE, input.name)

  override fun parseResult(input: FileToSave, resultCode: Int, intent: Intent?): Uri? =
    intent?.data.takeIf { resultCode == Activity.RESULT_OK }

  companion object {
    /** Leaves no half or empty file behind that looks like a backup. */
    fun write(context: Context, place: Uri, content: ByteArray) {
      try {
        (context.contentResolver.openOutputStream(place, "wt") ?: throw Trouble("ERR_WRITE", "No stream")).use { it.write(content) }
      } catch (error: Throwable) {
        remove(context, place)
        throw Trouble("ERR_WRITE", error.message ?: "The file could not be written")
      }
    }

    fun remove(context: Context, place: Uri) {
      runCatching { DocumentsContract.deleteDocument(context.contentResolver, place) }
    }
  }
}
