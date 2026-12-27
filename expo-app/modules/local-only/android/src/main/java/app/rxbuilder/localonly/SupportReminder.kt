package app.rxbuilder.localonly

import android.Manifest
import android.app.Activity
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

/** One reminder that the phone itself shows, about once a month, for whoever asked for it. No push service is used. */
object SupportReminder {
  private const val CHANNEL = "support"
  private const val TAPPED = "app.rxbuilder.support"
  private const val LAST_HOUR = 19

  private fun notes(context: Context) = context.getSharedPreferences("support-reminder", Context.MODE_PRIVATE)
  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)
  private fun alarm(context: Context) =
    PendingIntent.getBroadcast(context, 1, Intent(context, ReminderTime::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  fun state(context: Context): String {
    // Android 7 has no channels.
    if (Build.VERSION.SDK_INT < 26) return "none"
    val granted = Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    if (!granted) return "ask"
    val muted = manager(context).getNotificationChannel(CHANNEL)?.importance == NotificationManager.IMPORTANCE_NONE
    return if (manager(context).areNotificationsEnabled() && !muted) "on" else "off"
  }

  // One at a time: a reminder that is being shown cannot come after it was turned off.
  @Synchronized
  fun plan(context: Context, day: String, hour: Int, title: String, text: String) {
    if (Build.VERSION.SDK_INT < 26) return
    notes(context).edit().putString("day", LocalDate.parse(day).toString()).putInt("hour", hour).putString("title", title).putString("text", text).apply()
    manager(context).createNotificationChannel(NotificationChannel(CHANNEL, "Support reminders", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
    set(context)
  }

  fun planned(context: Context): String? = notes(context).getString("day", null)

  @Synchronized
  fun cancel(context: Context) {
    notes(context).edit().clear().apply()
    context.getSystemService(AlarmManager::class.java).cancel(alarm(context))
    manager(context).cancel(CHANNEL, 1)
  }

  /** By the clock of wherever the phone is now. A time that passed while the phone was off is made up for in the daytime. */
  private fun due(context: Context): LocalDateTime? {
    val notes = notes(context)
    val day = notes.getString("day", null) ?: return null
    val hour = notes.getInt("hour", 10)
    val wanted = LocalDate.parse(day).atTime(hour, 0)
    val now = LocalDateTime.now()
    if (now < wanted) return wanted
    return if (now.toLocalTime() < LocalTime.of(hour, 0)) now.toLocalDate().atTime(hour, 0) else if (now.hour < LAST_HOUR) now else now.toLocalDate().plusDays(1).atTime(hour, 0)
  }

  @Synchronized
  fun set(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val at = due(context)?.atZone(ZoneId.systemDefault())?.toInstant()?.toEpochMilli() ?: return
    // Neither exact nor waking the phone, so that no permission is needed for it.
    context.getSystemService(AlarmManager::class.java).set(AlarmManager.RTC, at, alarm(context))
  }

  @Synchronized
  fun show(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    if (due(context)?.isAfter(LocalDateTime.now()) != false) return set(context)
    val notes = notes(context)
    val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.putExtra(TAPPED, true)
    if (state(context) == "on" && open != null) {
      manager(context).notify(
        CHANNEL, 1,
        Notification.Builder(context, CHANNEL)
          .setSmallIcon(R.drawable.support_reminder)
          .setContentTitle(notes.getString("title", ""))
          .setContentText(notes.getString("text", ""))
          .setStyle(Notification.BigTextStyle().bigText(notes.getString("text", "")))
          .setContentIntent(PendingIntent.getActivity(context, 2, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
          .setAutoCancel(true)
          .build(),
      )
    }
    notes.edit().clear().apply()
  }

  /** Whether the app was opened by a tap on it. Asked once, and not again when it comes back from the list of open apps. */
  fun tapped(activity: Activity?): Boolean {
    val intent = activity?.intent ?: return false
    val yes = intent.getBooleanExtra(TAPPED, false) && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0
    intent.removeExtra(TAPPED)
    return yes
  }
}

/** The time has come, or the phone was started, or its clock or time zone changed. */
class ReminderTime : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == null) SupportReminder.show(context) else SupportReminder.set(context)
  }
}
