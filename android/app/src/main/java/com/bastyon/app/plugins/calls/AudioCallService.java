package com.bastyon.app.plugins.calls;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.ResultReceiver;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

import com.bastyon.app.MainActivity;
import com.bastyon.app.R;

/** The WebView owns WebRTC and the microphone. This service keeps an accepted call active. */
public class AudioCallService extends Service {
    static final String INCOMING_CHANNEL = "incoming_audio_calls";
    static final int ACTIVE = 7350;
    static final int INCOMING = 7351;
    private PowerManager.WakeLock wakeLock;

    static Notification notification(Context ctx, boolean incoming, long timeout) {
        String channel = incoming ? INCOMING_CHANNEL : "active_audio_call";
        int importance = incoming ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_LOW;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel nc = new NotificationChannel(channel,
                    ctx.getString(incoming ? R.string.call_incoming : R.string.call_active), importance);
            nc.setShowBadge(false);
            nc.setSound(null, null);
            nc.enableVibration(false);
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(nc);
        }
        Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(ctx, incoming ? INCOMING : ACTIVE, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(ctx, channel)
                .setSmallIcon(android.R.drawable.sym_action_call)
                .setContentTitle(ctx.getString(R.string.app_name))
                .setContentText(ctx.getString(incoming ? R.string.call_incoming : R.string.call_active))
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setPriority(incoming ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_LOW)
                .setSilent(true)
                .setOngoing(true)
                .setShowWhen(false)
                .setOnlyAlertOnce(true)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .setTimeoutAfter(timeout)
                .setContentIntent(tap)
                .build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        ResultReceiver result = intent == null ? null : intent.getParcelableExtra("result");
        if (result == null) {
            stopSelfResult(startId);
            return START_NOT_STICKY;
        }
        try {
            int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0;
            ServiceCompat.startForeground(this, ACTIVE, notification(this, false, 0), type);
            if (wakeLock == null) {
                wakeLock = getSystemService(PowerManager.class).newWakeLock(
                        PowerManager.PARTIAL_WAKE_LOCK, "Bastyon:AudioCall");
                wakeLock.acquire();
            }
            result.send(1, null);
        } catch (RuntimeException unavailable) {
            // Android can revoke while-in-use microphone access as the activity leaves the screen.
            stopSelfResult(startId);
            result.send(0, null);
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
