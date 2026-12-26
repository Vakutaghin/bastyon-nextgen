package com.bastyon.app.plugins.radio;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.NotificationManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.bastyon.app.R;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;


@SuppressLint("MissingPermission")
final class MeshNotifications {
    private MeshNotifications() {}
    // Tag is an opaque per-message digest. The same pair works after a restart.
    private static final int MESSAGE_ID = 9000;

    static void cancel(Context ctx, PluginCall call) {
        NotificationManagerCompat.from(ctx).cancel(call.getString("tag", "mesh"), MESSAGE_ID);
        call.resolve();
    }

    private static boolean canNotify(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) return false;
        NotificationManagerCompat manager = NotificationManagerCompat.from(ctx);
        if (!manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        android.app.NotificationChannel channel = manager.getNotificationChannel(MeshRadioService.MESSAGES_CHANNEL_ID);
        return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static void status(Context ctx, PluginCall call) {
        call.resolve(new JSObject().put("enabled", canNotify(ctx)));
    }

    static void show(Context ctx, PluginCall call) {
        if (!canNotify(ctx)) {
            call.resolve();
            return;
        }
        MeshRadioService.ensureChannel(ctx, MeshRadioService.MESSAGES_CHANNEL_ID,
                call.getString("channel", "Mesh"), NotificationManager.IMPORTANCE_HIGH);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, MeshRadioService.MESSAGES_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_bastyon)
                .setContentTitle(call.getString("title", "Bastyon"))
                .setContentText(call.getString("body", ""))
                .setStyle(new NotificationCompat.BigTextStyle().bigText(call.getString("body", "")))
                .setAutoCancel(true)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(MeshRadioService.openApp(ctx));
        try {
            NotificationManagerCompat.from(ctx).notify(call.getString("tag", "mesh"),
                    MESSAGE_ID, b.build());
        } catch (SecurityException ignored) {
            // Permission revoked between check and notify.
        }
        call.resolve();
    }
}
