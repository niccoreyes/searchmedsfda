package app.rxbuilder.localonly

import android.app.Activity
import android.graphics.Color
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.view.inspector.WindowInspector

/** Hides what is on screen, open sheets too, whenever the app is not the one in use. */
object Cover {
  private val covers = mutableListOf<View>()
  /** Then the app first decides whether to lock. */
  private var left = false

  fun onLeave(activity: Activity) {
    left = true
    show(activity)
  }

  fun onTop(activity: Activity, top: Boolean) {
    // Side by side with another app, the page has to stay readable.
    if (!top && !activity.isInMultiWindowMode) show(activity)
    else if (top && !left) lift()
  }

  fun back() {
    left = false
    lift()
  }

  private fun show(activity: Activity) {
    if (covers.isNotEmpty()) return
    val windows = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) WindowInspector.getGlobalWindowViews() else listOf(activity.window.decorView)
    for (window in windows.filterIsInstance<ViewGroup>()) {
      val cover = View(activity).apply { setBackgroundColor(Color.rgb(0x0f, 0x76, 0x6e)) }
      window.addView(cover, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
      covers += cover
    }
  }

  private fun lift() {
    for (cover in covers) (cover.parent as? ViewGroup)?.removeView(cover)
    covers.clear()
  }
}
