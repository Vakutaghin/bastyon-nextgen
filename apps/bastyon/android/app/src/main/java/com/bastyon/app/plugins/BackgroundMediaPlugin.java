package com.bastyon.app.plugins;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

/**
 * Capacitor plugin that exposes the background-media foreground service to JS.
 *
 * JS lifecycle:
 *   - start(options)  — call when playback begins; spins up the service +
 *                       lock-screen notification.
 *   - update(state)   — call on play/pause/position changes; refreshes the
 *                       MediaSession + notification without restarting.
 *   - stop()          — call when playback ends or the player is destroyed;
 *                       tears down the service.
 *
 * Events emitted to JS (notify listeners):
 *   - "play"       — user pressed play from notification / lock screen.
 *   - "pause"      — user pressed pause.
 *   - "seekTo"     — { positionMs } user scrubbed; this is also fired for
 *                    the rewind/forward buttons (delta is resolved in the
 *                    service).
 *   - "stop"       — user dismissed playback.
 *   - "next" / "previous" — кнопки очереди мини-плеера, пока звук играет WebView.
 */
@CapacitorPlugin(
        name = "BackgroundMedia",
        permissions = {
                @Permission(strings = {"android.permission.POST_NOTIFICATIONS"}, alias = "notifications")
        }
)
public class BackgroundMediaPlugin extends Plugin {

    @Override
    public void load() {
        super.load();
        MediaPlaybackService.setCallback(new MediaPlaybackService.Callback() {
            @Override
            public void onPlay() {
                notifyListeners("play", new JSObject());
            }

            @Override
            public void onPause() {
                notifyListeners("pause", new JSObject());
            }

            @Override
            public void onSeekTo(long positionMs) {
                JSObject data = new JSObject();
                data.put("positionMs", positionMs);
                notifyListeners("seekTo", data);
            }

            @Override
            public void onStop() {
                notifyListeners("stop", new JSObject());
            }

            @Override
            public void onNext() {
                notifyListeners("next", new JSObject());
            }

            @Override
            public void onPrevious() {
                notifyListeners("previous", new JSObject());
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        MediaPlaybackService.setCallback(null);
        super.handleOnDestroy();
    }

    @PluginMethod
    public void start(PluginCall call) {
        Context ctx = getContext();
        Intent intent = new Intent(ctx, MediaPlaybackService.class)
                .setAction(MediaPlaybackService.ACTION_START);
        fillIntent(intent, call);
        dispatchService(ctx, intent, call, true);
    }

    @PluginMethod
    public void update(PluginCall call) {
        Context ctx = getContext();
        Intent intent = new Intent(ctx, MediaPlaybackService.class)
                .setAction(MediaPlaybackService.ACTION_UPDATE);
        fillIntent(intent, call);
        // Same call path — startService will deliver onStartCommand and the
        // service updates the notification without re-entering foreground.
        dispatchService(ctx, intent, call, true);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context ctx = getContext();
        Intent intent = new Intent(ctx, MediaPlaybackService.class)
                .setAction(MediaPlaybackService.ACTION_STOP);
        dispatchService(ctx, intent, call, false);
    }

    /** Приложение свернули: звук ролика — ExoPlayer службы с его места. */
    @PluginMethod
    public void playNative(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("url is required");
            return;
        }
        Context ctx = getContext();
        Intent intent = new Intent(ctx, MediaPlaybackService.class)
                .setAction(MediaPlaybackService.ACTION_NATIVE_PLAY);
        fillIntent(intent, call);
        intent.putExtra(MediaPlaybackService.EXTRA_URL, url);
        Float volume = call.getFloat("volume", 1.0f);
        intent.putExtra(MediaPlaybackService.EXTRA_VOLUME, volume == null ? 1.0f : volume);
        for (String key : new String[]{MediaPlaybackService.EXTRA_SLEEP_AT, MediaPlaybackService.EXTRA_SLEEP_POSITION}) {
            Double value = call.getDouble(key);
            if (value != null && Double.isFinite(value)) intent.putExtra(key, Math.round(value));
        }
        JSArray queue = call.getArray("queue", null);
        if (queue != null && queue.length() > 0) {
            intent.putExtra(MediaPlaybackService.EXTRA_QUEUE, queue.toString());
        }
        dispatchService(ctx, intent, call, true);
    }

    /** Приложение снова на экране: где ExoPlayer остановился и играл ли. */
    @PluginMethod
    public void stopNative(PluginCall call) {
        new Handler(Looper.getMainLooper()).post(() -> {
            long[] state = MediaPlaybackService.stopNativePlayback();
            JSObject ret = new JSObject();
            ret.put("active", state != null);
            if (state != null) {
                ret.put("position", state[0] / 1000d);
                ret.put("isPlaying", state[1] == 1L);
                ret.put("index", state[2]);
                ret.put("slept", state[3] == 1L);
            }
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void isSupported(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("supported", true);
        call.resolve(ret);
    }

    private void fillIntent(Intent intent, PluginCall call) {
        String title = call.getString("title", "");
        String artist = call.getString("artist", "");
        String artworkUrl = call.getString("artworkUrl", null);
        Double durationSec = call.getDouble("duration", 0d);
        Double positionSec = call.getDouble("position", 0d);
        Float speed = call.getFloat("playbackSpeed", 1.0f);
        Boolean isPlaying = call.getBoolean("isPlaying", true);
        Boolean hasQueue = call.getBoolean("hasQueue", false);
        intent.putExtra(MediaPlaybackService.EXTRA_HAS_QUEUE, hasQueue != null && hasQueue);

        intent.putExtra(MediaPlaybackService.EXTRA_TITLE, title);
        intent.putExtra(MediaPlaybackService.EXTRA_ARTIST, artist);
        if (artworkUrl != null) {
            intent.putExtra(MediaPlaybackService.EXTRA_ARTWORK_URL, artworkUrl);
        }
        intent.putExtra(MediaPlaybackService.EXTRA_DURATION_MS,
                durationSec == null ? 0L : Math.round(durationSec * 1000d));
        intent.putExtra(MediaPlaybackService.EXTRA_POSITION_MS,
                positionSec == null ? 0L : Math.round(positionSec * 1000d));
        intent.putExtra(MediaPlaybackService.EXTRA_PLAYBACK_SPEED,
                speed == null ? 1.0f : speed);
        intent.putExtra(MediaPlaybackService.EXTRA_IS_PLAYING,
                isPlaying == null ? true : isPlaying);
    }

    // Android can deny a background start. Reject the bridge call so the
    // visible WebView can take playback back instead of waiting for the service.
    private void dispatchService(Context ctx, Intent intent, PluginCall call, boolean foreground) {
        ComponentName service;
        try {
            service = foreground && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? ctx.startForegroundService(intent)
                    : ctx.startService(intent);
        } catch (IllegalStateException | SecurityException denied) {
            call.reject("Media service start denied", denied);
            return;
        }
        if (service == null) {
            call.reject("Media service unavailable");
            return;
        }
        call.resolve();
    }
}
