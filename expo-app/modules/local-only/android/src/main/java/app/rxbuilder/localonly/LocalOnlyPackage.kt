package app.rxbuilder.localonly

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.io.File

class LocalOnlyPackage : Package {
  /** Answers of servers, which can be about patients, are never written to the phone. */
  override fun createApplicationLifecycleListeners(context: Context) = listOf(object : ApplicationLifecycleListener {
    override fun onCreate(application: Application) {
      OkHttpClientProvider.setOkHttpClientFactory(OkHttpClientFactory { OkHttpClientProvider.createClientBuilder().build() })
      File(application.cacheDir, "http-cache").deleteRecursively()
    }
  })

  /** From its first moment, the list of open apps shows no patient. */
  override fun createReactActivityLifecycleListeners(activityContext: Context) = listOf(object : ReactActivityLifecycleListener {
    override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
      // Older versions of Android can only do that by refusing screenshots too.
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) activity.setRecentsScreenshotEnabled(false)
      else activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
  })
}
