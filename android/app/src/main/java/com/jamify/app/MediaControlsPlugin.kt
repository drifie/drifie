package com.jamify.app

import android.content.Context
import android.content.Intent
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject

/**
 * Capacitor bridge for the native media session / foreground service
 * and the home-screen widget. JS calls setNowPlaying() whenever the
 * track or play state changes; transport actions from the lock
 * screen, notification, headset buttons and widget come back as
 * "mediaAction" events. Widget row taps arrive as "widgetPlay"
 * events (or via consumePending() if JS was not listening yet).
 */
@CapacitorPlugin(name = "MediaControls")
class MediaControlsPlugin : Plugin() {

    companion object {
        @JvmStatic
        var instance: MediaControlsPlugin? = null
    }

    private var pendingWidgetTrack: String? = null

    override fun load() {
        instance = this
        MediaBridge.listener = { action, positionMs ->
            val data = JSObject()
            data.put("action", action)
            data.put("positionMs", positionMs)
            notifyListeners("mediaAction", data)
        }
        // Cold start from a widget row tap.
        try {
            val extra = bridge.activity.intent?.getStringExtra("drifieTrack")
            if (!extra.isNullOrEmpty()) {
                pendingWidgetTrack = extra
                bridge.activity.intent.removeExtra("drifieTrack")
            }
        } catch (_: Exception) {
        }
    }

    fun onWidgetIntent(intent: Intent?) {
        val extra = intent?.getStringExtra("drifieTrack") ?: return
        intent.removeExtra("drifieTrack")
        if (hasListeners("widgetPlay")) {
            val data = JSObject()
            data.put("trackJson", extra)
            notifyListeners("widgetPlay", data)
        } else {
            pendingWidgetTrack = extra
        }
    }

    @PluginMethod
    fun setNowPlaying(call: PluginCall) {
        val title = call.getString("title") ?: ""
        val artist = call.getString("artist") ?: ""
        val artworkUrl = call.getString("artworkUrl") ?: ""
        val durationMs = call.getLong("durationMs") ?: 0L
        val positionMs = call.getLong("positionMs") ?: 0L
        val playing = call.getBoolean("playing") ?: false
        val trackJson = call.getString("trackJson") ?: ""

        val context = bridge.activity.applicationContext

        // Persist now-playing + history (max 5, newest first) for the widget.
        try {
            val prefs = context.getSharedPreferences("media_prefs", Context.MODE_PRIVATE)
            val editor = prefs.edit()
            editor.putString("np_title", title)
            editor.putString("np_artist", artist)
            editor.putString("np_artworkUrl", artworkUrl)
            editor.putBoolean("np_playing", playing)
            if (trackJson.isNotEmpty()) {
                editor.putString("np_trackJson", trackJson)
                val newId = try {
                    JSONObject(trackJson).optString("id", "")
                } catch (_: Exception) {
                    ""
                }
                val existing = try {
                    JSONArray(prefs.getString("history_json", "[]") ?: "[]")
                } catch (_: Exception) {
                    JSONArray()
                }
                val merged = JSONArray()
                merged.put(trackJson)
                for (i in 0 until existing.length()) {
                    val raw = existing.optString(i, "")
                    val id = try {
                        JSONObject(raw).optString("id", "")
                    } catch (_: Exception) {
                        ""
                    }
                    if (id.isNotEmpty() && id == newId) continue
                    if (merged.length() >= 5) break
                    merged.put(raw)
                }
                editor.putString("history_json", merged.toString())
            }
            editor.apply()
        } catch (_: Exception) {
        }

        // Mirror state into the media session / notification service.
        try {
            val intent = Intent(context, MediaService::class.java).apply {
                action = MediaService.ACTION_UPDATE
                putExtra("title", title)
                putExtra("artist", artist)
                putExtra("artworkUrl", artworkUrl)
                putExtra("durationMs", durationMs)
                putExtra("positionMs", positionMs)
                putExtra("playing", playing)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        } catch (_: Exception) {
        }

        DrifieWidgetProvider.refreshAll(context)
        call.resolve()
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        try {
            val context = bridge.activity.applicationContext
            val intent = Intent(context, MediaService::class.java).apply {
                action = MediaService.ACTION_STOP
            }
            context.startService(intent)
            context.getSharedPreferences("media_prefs", Context.MODE_PRIVATE).edit()
                .putBoolean("np_playing", false)
                .apply()
            DrifieWidgetProvider.refreshAll(context)
        } catch (_: Exception) {
        }
        call.resolve()
    }

    @PluginMethod
    fun consumePending(call: PluginCall) {
        val data = JSObject()
        pendingWidgetTrack?.let { data.put("trackJson", it) }
        pendingWidgetTrack = null
        call.resolve(data)
    }
}
