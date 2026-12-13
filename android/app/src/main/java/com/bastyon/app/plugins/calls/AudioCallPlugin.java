package com.bastyon.app.plugins.calls;

import android.Manifest;
import android.app.NotificationManager;
import android.app.NotificationChannel;
import android.os.Build;
import com.getcapacitor.JSObject;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ResultReceiver;
import android.webkit.WebView;

import androidx.lifecycle.Lifecycle;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.WebViewListener;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AudioCall")
public class AudioCallPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private CallAudioOutputs outputs;
    private PluginCall pending;
    private boolean started;
    private long expiresAt;
    private final Runnable clearIncoming = () -> {
        expiresAt = 0;
        manager().cancel(AudioCallService.INCOMING);
    };

    private NotificationManager manager() {
        return getContext().getSystemService(NotificationManager.class);
    }

    @Override
    public void load() {
        outputs = new CallAudioOutputs(getContext(), main, () ->
                notifyListeners("outputsChanged", outputs.snapshot()));
        manager().cancel(AudioCallService.INCOMING);
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageStarted(WebView view) {
                reset();
            }
        });
    }

    @PluginMethod
    public void openOutputs(PluginCall call) {
        main.post(() -> {
            String session = call.getString("session");
            if (session == null || session.isEmpty()) {
                call.reject("Missing call session");
                return;
            }
            try {
                outputs.open(session);
                call.resolve(outputs.snapshot());
            } catch (RuntimeException unavailable) {
                outputs.close();
                call.reject("Audio routing unavailable");
            }
        });
    }

    @PluginMethod
    public void selectOutput(PluginCall call) {
        main.post(() -> {
            String session = call.getString("session");
            try {
                if (session != null && session.equals(outputs.session()) && outputs.select(call.getString("id"))) {
                    call.resolve(outputs.snapshot());
                    return;
                }
            } catch (RuntimeException unavailable) {
                // The system can remove a device while the picker is open.
            }
            call.reject("Audio output unavailable");
        });
    }

    @PluginMethod
    public void closeOutputs(PluginCall call) {
        main.post(() -> {
            String session = call.getString("session");
            if (session != null && session.equals(outputs.session())) outputs.close();
            call.resolve();
        });
    }

    @PluginMethod
    public void startActive(PluginCall call) {
        main.post(() -> {
            if (started || !getActivity().getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.STARTED)
                    || getContext().checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                call.reject("Microphone service unavailable");
                return;
            }
            ResultReceiver result = new ResultReceiver(main) {
                @Override
                protected void onReceiveResult(int code, Bundle data) {
                    if (pending != call) return;
                    pending = null;
                    if (code == 1) call.resolve();
                    else {
                        started = false;
                        call.reject("Microphone service unavailable");
                    }
                }
            };
            try {
                // Only requested from a visible activity. A regular start allows immediate cancellation
                // even before onStartCommand has run, without a pending startForeground deadline.
                getContext().startService(new Intent(getContext(), AudioCallService.class).putExtra("result", result));
                pending = call;
                started = true;
            } catch (RuntimeException unavailable) {
                call.reject("Microphone service unavailable");
            }
        });
    }

    private void stopActiveService() {
        if (pending != null) pending.reject("Call ended");
        pending = null;
        if (started) getContext().stopService(new Intent(getContext(), AudioCallService.class));
        started = false;
    }

    @PluginMethod
    public void stopActive(PluginCall call) {
        main.post(() -> {
            stopActiveService();
            call.resolve();
        });
    }

    @PluginMethod
    public void incomingPermission(PluginCall call) {
        NotificationManager manager = manager();
        boolean enabled = manager.areNotificationsEnabled();
        if (enabled && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = manager.getNotificationChannel(AudioCallService.INCOMING_CHANNEL);
            enabled = channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
        }
        JSObject result = new JSObject();
        result.put("enabled", enabled);
        call.resolve(result);
    }

    @PluginMethod
    public void setRinging(PluginCall call) {
        main.post(() -> {
            expiresAt = Math.min(call.getLong("expiresAt", 0L), System.currentTimeMillis() + 120_000);
            refreshIncoming(!getActivity().getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED));
            call.resolve();
        });
    }

    private void refreshIncoming(boolean background) {
        main.removeCallbacks(clearIncoming);
        long remaining = expiresAt - System.currentTimeMillis();
        if (remaining <= 0) {
            clearIncoming.run();
            return;
        }
        if (background && manager().areNotificationsEnabled()) {
            try {
                manager().notify(AudioCallService.INCOMING, AudioCallService.notification(getContext(), true, remaining));
            } catch (SecurityException ignored) {
                // Notifications may have been disabled since the check.
            }
        } else manager().cancel(AudioCallService.INCOMING);
        main.postDelayed(clearIncoming, remaining);
    }

    @Override
    protected void handleOnPause() {
        refreshIncoming(true);
    }

    @Override
    protected void handleOnResume() {
        refreshIncoming(false);
    }

    private void reset() {
        outputs.close();
        main.removeCallbacks(clearIncoming);
        clearIncoming.run();
        stopActiveService();
    }

    @Override
    protected void handleOnDestroy() {
        reset();
    }
}
