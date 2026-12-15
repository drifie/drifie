package com.jamify.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Home-screen widget. While a song is playing it shows the current
 * track with transport buttons; otherwise it lists the last 5 played
 * songs, each tappable to play. State lives in the "media_prefs"
 * SharedPreferences written by MediaControlsPlugin.
 */
class DrifieWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        for (id in appWidgetIds) {
            appWidgetManager.updateAppWidget(id, buildViews(context))
        }
    }

    companion object {
        fun refreshAll(context: Context) {
            try {
                val manager = AppWidgetManager.getInstance(context)
                val ids = manager.getAppWidgetIds(
                    ComponentName(context, DrifieWidgetProvider::class.java)
                )
                if (ids.isNotEmpty()) {
                    val views = buildViews(context)
                    for (id in ids) manager.updateAppWidget(id, views)
                }
            } catch (_: Exception) {
            }
        }

        private fun serviceIntent(context: Context, action: String, requestCode: Int): PendingIntent {
            val intent = Intent(context, MediaService::class.java).setAction(action)
            return PendingIntent.getService(
                context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        private fun openAppIntent(context: Context): PendingIntent {
            val intent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            return PendingIntent.getActivity(
                context, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        private fun trackIntent(context: Context, requestCode: Int, trackJson: String): PendingIntent {
            val intent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra("drifieTrack", trackJson)
            }
            return PendingIntent.getActivity(
                context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        private fun buildViews(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_drifie)
            val prefs = context.getSharedPreferences("media_prefs", Context.MODE_PRIVATE)
            val playing = prefs.getBoolean("np_playing", false)
            val hasNowPlaying = prefs.contains("np_trackJson")

            views.setOnClickPendingIntent(R.id.widget_root, openAppIntent(context))

            if (playing && hasNowPlaying) {
                views.setViewVisibility(R.id.np_container, View.VISIBLE)
                views.setViewVisibility(R.id.list_container, View.GONE)
                views.setTextViewText(R.id.widget_status, "Now playing")
                views.setTextViewText(R.id.widget_np_title, prefs.getString("np_title", "") ?: "")
                views.setTextViewText(R.id.widget_np_artist, prefs.getString("np_artist", "") ?: "")
                views.setImageViewResource(R.id.widget_toggle, R.drawable.ic_widget_pause)
                val cached = File(context.cacheDir, "np_cover.jpg")
                if (cached.exists()) {
                    try {
                        views.setImageViewBitmap(
                            R.id.widget_cover, BitmapFactory.decodeFile(cached.absolutePath)
                        )
                    } catch (_: Exception) {
                        views.setImageViewResource(R.id.widget_cover, R.drawable.custom_cover)
                    }
                } else {
                    views.setImageViewResource(R.id.widget_cover, R.drawable.custom_cover)
                }
                views.setOnClickPendingIntent(
                    R.id.widget_toggle, serviceIntent(context, MediaService.ACTION_TOGGLE, 21)
                )
                views.setOnClickPendingIntent(
                    R.id.widget_next, serviceIntent(context, MediaService.ACTION_NEXT, 22)
                )
                views.setOnClickPendingIntent(
                    R.id.widget_prev, serviceIntent(context, MediaService.ACTION_PREV, 23)
                )
                return views
            }

            views.setViewVisibility(R.id.np_container, View.GONE)
            views.setViewVisibility(R.id.list_container, View.VISIBLE)
            views.setTextViewText(R.id.widget_status, "Recently played")

            val historyJson = prefs.getString("history_json", "[]") ?: "[]"
            val history = try {
                JSONArray(historyJson)
            } catch (_: Exception) {
                JSONArray()
            }
            val rowIds = intArrayOf(R.id.row0, R.id.row1, R.id.row2, R.id.row3, R.id.row4)
            val titleIds = intArrayOf(
                R.id.row_title_0, R.id.row_title_1, R.id.row_title_2,
                R.id.row_title_3, R.id.row_title_4
            )
            val artistIds = intArrayOf(
                R.id.row_artist_0, R.id.row_artist_1, R.id.row_artist_2,
                R.id.row_artist_3, R.id.row_artist_4
            )
            val count = minOf(history.length(), 5)
            for (i in 0 until 5) {
                if (i < count) {
                    val raw = history.optString(i, "")
                    val track = try {
                        JSONObject(raw)
                    } catch (_: Exception) {
                        JSONObject()
                    }
                    views.setViewVisibility(rowIds[i], View.VISIBLE)
                    views.setTextViewText(titleIds[i], track.optString("title", "Unknown"))
                    views.setTextViewText(artistIds[i], track.optString("artist", ""))
                    if (raw.isNotEmpty()) {
                        views.setOnClickPendingIntent(rowIds[i], trackIntent(context, 30 + i, raw))
                    }
                } else {
                    views.setViewVisibility(rowIds[i], View.GONE)
                }
            }
            views.setViewVisibility(
                R.id.widget_empty,
                if (count == 0) View.VISIBLE else View.GONE
            )
            return views
        }
    }
}
