package expo.modules.diarynotifications

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.delay
import java.util.UUID

/** Uses only this app's own channel and active notifications. No notification listener access. */
class DiaryNotificationsModule : Module() {
  private val channelId = "diary-invitations-v1"
  private val marker = "antang.local.attempt"
  private val context: Context
    get() = requireNotNull(appContext.reactContext).applicationContext

  private fun state(manager: NotificationManager): String {
    if (!manager.areNotificationsEnabled()) return "app_blocked"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      if (manager.getNotificationChannel(channelId) == null) {
        manager.createNotificationChannel(
          NotificationChannel(channelId, "日记回访", NotificationManager.IMPORTANCE_DEFAULT)
        )
      }
      val channel = manager.getNotificationChannel(channelId) ?: return "channel_missing"
      if (channel.importance == NotificationManager.IMPORTANCE_NONE) return "channel_blocked"
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && channel.group != null &&
        manager.getNotificationChannelGroup(channel.group)?.isBlocked == true) return "channel_blocked"
    }
    return "ready"
  }

  @SuppressLint("MissingPermission")
  @Suppress("DEPRECATION")
  private suspend fun post(test: Boolean): String {
    val ctx = context
    val manager = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val status = state(manager)
    if (status != "ready") return status
    val unique = UUID.randomUUID().toString()
    val id = if (test) 8611 else 8612
    val launch = requireNotNull(ctx.packageManager.getLaunchIntentForPackage(ctx.packageName))
      .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    val pending = PendingIntent.getActivity(ctx, id, launch,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(ctx, channelId)
    } else {
      Notification.Builder(ctx)
    }
    val notice = builder.setContentTitle("安糖心语")
      .setContentText(if (test) "本机通知测试成功。点这里返回安糖心语。" else "糖糖有一条新消息，方便时再看。")
      .setSmallIcon(R.drawable.ic_antang_invitation)
      .setCategory(Notification.CATEGORY_MESSAGE)
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .setContentIntent(pending).setAutoCancel(true)
      .addExtras(Bundle().apply { putString(marker, unique) }).build()
    try {
      manager.notify("antang.diary", id, notice)
    } catch (_: SecurityException) {
      return "app_blocked"
    }
    // A scheduled request is not proof of posting. Verify this attempt, not an old test.
    repeat(6) {
      delay(250)
      if (manager.activeNotifications.any {
          it.id == id && it.tag == "antang.diary" && it.notification.extras.getString(marker) == unique
        }) return "present"
    }
    return "unconfirmed"
  }

  override fun definition() = ModuleDefinition {
    Name("DiaryNotifications")
    AsyncFunction("status") {
      state(context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
    }
    AsyncFunction("post") Coroutine { test: Boolean -> post(test) }
    AsyncFunction("openSettings") {
      val ctx = context
      val manager = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.packageName))
      val page = when {
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O -> fallback
        !manager.areNotificationsEnabled() || manager.getNotificationChannel(channelId) == null ->
          Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
        else -> Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
          .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
          .putExtra(Settings.EXTRA_CHANNEL_ID, channelId)
      }
      try {
        ctx.startActivity(page.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      } catch (_: android.content.ActivityNotFoundException) {
        ctx.startActivity(fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }
  }
}
