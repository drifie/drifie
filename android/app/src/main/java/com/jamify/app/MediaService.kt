package com.jamify.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

/** JS bridge: the Capacitor plugin registers a listener here. */
object MediaBridge {
    var listener: ((String, Long) -> Unit)? = null
    fun dispatch(action: String, positionMs: Long = 0L) {
        listener?.invoke(action, positionMs)
    }
}

/**
 * Foreground media-playback service. Owns the framework [MediaSession]
 * that drives the lock-screen card, the quick-settings media player
 * and Bluetooth/headset buttons, plus the ongoing media notification.
 * Playback itself stays in the WebView audio element; this service
 * only mirrors state and forwards transport actions back to JS.
 */
class MediaService : Service() {

    companion object {
        const val ACTION_UPDATE = "com.jamify.app.MEDIA_UPDATE"
        const val ACTION_STOP = "com.jamify.app.MEDIA_STOP"
        const val ACTION_TOGGLE = "com.jamify.app.MEDIA_TOGGLE"
        const val ACTION_PLAY = "com.jamify.app.MEDIA_PLAY"
        const val ACTION_PAUSE = "com.jamify.app.MEDIA_PAUSE"
        const val ACTION_NEXT = "com.jamify.app.MEDIA_NEXT"
        const val ACTION_PREV = "com.jamify.app.MEDIA_PREV"
        const val ACTION_LIKE = "com.jamify.app.MEDIA_LIKE"
        private const val CHANNEL_ID = "playback"
        private const val NOTIF_ID = 1001
    }

    private lateinit var session: MediaSession
    private val mainHandler = Handler(Looper.getMainLooper())

    private var title: String = ""
    private var artist: String = ""
    private var artworkUrl: String = ""
    private var durationMs: Long = 0L
    private var positionMs: Long = 0L
    private var playing: Boolean = false
    private var artwork: Bitmap? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID, "Playback", NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Now playing controls"
                setShowBadge(false)
            }
            (getSystemService(NOTIFICATION_SERVICE) as NotificationManager)
                .createNotificationChannel(channel)
        }
        session = MediaSession(this, "drifie").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = MediaBridge.dispatch("play")
                override fun onPause() = MediaBridge.dispatch("pause")
                override fun onSkipToNext() = MediaBridge.dispatch("next")
                override fun onSkipToPrevious() = MediaBridge.dispatch("prev")
                override fun onSeekTo(pos: Long) = MediaBridge.dispatch("seek", pos)
                override fun onStop() = MediaBridge.dispatch("stop")
            })
            @Suppress("DEPRECATION")
            setFlags(
                MediaSession.FLAG_HANDLES_MEDIA_BUTTONS or
                    MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS
            )
            isActive = true
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_TOGGLE -> { MediaBridge.dispatch("toggle"); return START_STICKY }
            ACTION_PLAY -> { MediaBridge.dispatch("play"); return START_STICKY }
            ACTION_PAUSE -> { MediaBridge.dispatch("pause"); return START_STICKY }
            ACTION_NEXT -> { MediaBridge.dispatch("next"); return START_STICKY }
            ACTION_PREV -> { MediaBridge.dispatch("prev"); return START_STICKY }
            ACTION_LIKE -> { MediaBridge.dispatch("like"); return START_STICKY }
        }
        val newTitle = intent?.getStringExtra("title") ?: title
        val newArtist = intent?.getStringExtra("artist") ?: artist
        val newArtworkUrl = intent?.getStringExtra("artworkUrl") ?: artworkUrl
        title = newTitle
        artist = newArtist
        durationMs = intent?.getLongExtra("durationMs", durationMs) ?: durationMs
        positionMs = intent?.getLongExtra("positionMs", positionMs) ?: positionMs
        playing = intent?.getBooleanExtra("playing", playing) ?: playing

        updatePlaybackState()
        if (newArtworkUrl != artworkUrl) {
            artworkUrl = newArtworkUrl
            artwork = null
            loadArtworkAsync(newArtworkUrl)
        }
        updateMetadata()
        postNotification()
        return START_STICKY
    }

    private fun updatePlaybackState() {
        val actions = PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or
            PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_SKIP_TO_NEXT or
            PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_SEEK_TO or
            PlaybackState.ACTION_STOP
        val state = PlaybackState.Builder()
            .setActions(actions)
            .addCustomAction(
                PlaybackState.CustomAction.Builder(
                    ACTION_LIKE, "Like", R.drawable.ic_widget_like
                ).build()
            )
            .setState(
                if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
                positionMs,
                if (playing) 1.0f else 0.0f,
                SystemClock.elapsedRealtime()
            )
            .build()
        session.setPlaybackState(state)
    }

    private fun updateMetadata() {
        val builder = MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, "drifie")
            .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE, artist)
        if (durationMs > 0) builder.putLong(MediaMetadata.METADATA_KEY_DURATION, durationMs)
        artwork?.let { bmp ->
            builder.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, bmp)
            builder.putBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON, bmp)
        }
        session.setMetadata(builder.build())
    }

    private fun servicePendingIntent(action: String, requestCode: Int): PendingIntent {
        val intent = Intent(this, MediaService::class.java).setAction(action)
        return PendingIntent.getService(
            this, requestCode, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun postNotification() {
        val openIntent = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val playPauseAction = if (playing) {
            Notification.Action.Builder(
                R.drawable.ic_widget_pause, "Pause",
                servicePendingIntent(ACTION_PAUSE, 11)
            ).build()
        } else {
            Notification.Action.Builder(
                R.drawable.ic_widget_play, "Play",
                servicePendingIntent(ACTION_PLAY, 11)
            ).build()
        }
        val builder = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title.ifEmpty { "drifie" })
            .setContentText(artist)
            .setLargeIcon(artwork)
            .setContentIntent(openIntent)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(playing)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .addAction(
                Notification.Action.Builder(
                    R.drawable.ic_widget_prev, "Previous",
                    servicePendingIntent(ACTION_PREV, 10)
                ).build()
            )
            .addAction(playPauseAction)
            .addAction(
                Notification.Action.Builder(
                    R.drawable.ic_widget_next, "Next",
                    servicePendingIntent(ACTION_NEXT, 12)
                ).build()
            )
            .addAction(
                Notification.Action.Builder(
                    R.drawable.ic_widget_like, "Like",
                    servicePendingIntent(ACTION_LIKE, 14)
                ).build()
            )
            .setStyle(
                Notification.MediaStyle()
                    .setMediaSession(session.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2)
            )
            .setDeleteIntent(servicePendingIntent(ACTION_STOP, 13))

        val notification = builder.build()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIF_ID, notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                )
            } else {
                startForeground(NOTIF_ID, notification)
            }
        } catch (e: Exception) {
            // Background FGS start can be rejected after process death;
            // fall back to a plain notification for this update.
            try {
                (getSystemService(NOTIFICATION_SERVICE) as NotificationManager)
                    .notify(NOTIF_ID, notification)
            } catch (_: Exception) {
            }
        }
        session.isActive = true
    }

    private fun loadArtworkAsync(url: String) {
        Thread {
            val bmp = loadArtwork(url) ?: return@Thread
            // Cache a copy for the home-screen widget.
            try {
                val out = File(cacheDir, "np_cover.jpg")
                FileOutputStream(out).use { bmp.compress(Bitmap.CompressFormat.JPEG, 85, it) }
            } catch (_: Exception) {
            }
            mainHandler.post {
                if (url == artworkUrl) {
                    artwork = bmp
                    updateMetadata()
                    postNotification()
                }
            }
        }.start()
    }

    private fun loadArtwork(url: String): Bitmap? {
        if (url.isEmpty()) return null
        val decoded: Bitmap = try {
            when {
                url.startsWith("http") -> {
                    val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                        connectTimeout = 6000
                        readTimeout = 6000
                        setRequestProperty("User-Agent", "drifie/0.1")
                    }
                    conn.inputStream.use { BitmapFactory.decodeStream(it) }
                }
                url.contains("cheema", ignoreCase = true) -> {
                    assets.open("public/custom/cheema-y-leak-cover.jpg")
                        .use { BitmapFactory.decodeStream(it) }
                }
                url.startsWith("/") -> {
                    assets.open("public" + url).use { BitmapFactory.decodeStream(it) }
                }
                else -> null
            }
        } catch (_: Exception) {
            null
        } ?: return null
        val maxSide = maxOf(decoded.width, decoded.height)
        return if (maxSide > 512) {
            val scale = 512f / maxSide
            Bitmap.createScaledBitmap(
                decoded,
                (decoded.width * scale).toInt().coerceAtLeast(1),
                (decoded.height * scale).toInt().coerceAtLeast(1),
                true
            )
        } else {
            decoded
        }
    }

    override fun onDestroy() {
        try {
            session.release()
        } catch (_: Exception) {
        }
        super.onDestroy()
    }
}
