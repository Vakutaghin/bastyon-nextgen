package com.bastyon.app.plugins.calls;

import android.content.Context;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;

import androidx.annotation.RequiresApi;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

/** All methods and Android callbacks run on the main thread. */
final class CallAudioOutputs {
    private final AudioManager audio;
    private final Handler main;
    private final Runnable changed;
    private final AudioDeviceCallback devices = new AudioDeviceCallback() {
        @Override public void onAudioDevicesAdded(AudioDeviceInfo[] added) { devicesChanged(); }
        @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] removed) { devicesChanged(); }
    };
    private String session;
    private boolean changedMode;
    private boolean previousSpeaker;
    private boolean choseSpeaker;
    private int manualDevice;
    private int requestedDevice;
    private Runnable removeRouteListener;
    private Runnable removeModeListener;
    private boolean interrupted;
    private boolean resumeScheduled;
    private boolean legacySpeaker;
    private final Runnable resumeAfterModeChange = this::resumeIfAvailable;
    private final Runnable pollMode = new Runnable() {
        @Override public void run() {
            if (session == null) return;
            observeMode(audio.getMode());
            main.postDelayed(this, 500);
        }
    };

    CallAudioOutputs(Context context, Handler main, Runnable changed) {
        this.audio = context.getSystemService(AudioManager.class);
        this.main = main;
        this.changed = changed;
    }

    String session() { return session; }

    void open(String id) {
        if (id.equals(session)) return;
        close();
        session = id;
        previousSpeaker = audio.isSpeakerphoneOn();
        audio.registerAudioDeviceCallback(devices, main);
        if (Build.VERSION.SDK_INT >= 31) observeRoute();
        interrupted = isTelephoneMode(audio.getMode());
        if (!interrupted) configureRoute();
        if (Build.VERSION.SDK_INT < 31) main.post(pollMode);
    }

    private static boolean isTelephoneMode(int mode) {
        return mode == AudioManager.MODE_RINGTONE || mode == AudioManager.MODE_IN_CALL
                || mode == AudioManager.MODE_CALL_SCREENING || mode == AudioManager.MODE_CALL_REDIRECT;
    }

    private void observeMode(int mode) {
        if (session == null) return;
        if (isTelephoneMode(mode)) {
            resumeScheduled = false;
            main.removeCallbacks(resumeAfterModeChange);
            if (!interrupted) {
                interrupted = true;
                publish();
            }
        } else if (interrupted && !resumeScheduled) {
            // Telecom can briefly switch modes between ringing and answering.
            resumeScheduled = true;
            main.postDelayed(resumeAfterModeChange, 350);
        }
    }

    private void resumeIfAvailable() {
        resumeScheduled = false;
        if (session == null || isTelephoneMode(audio.getMode())) return;
        interrupted = false;
        configureRoute();
        publish();
    }

    private void configureRoute() {
        if (audio.getMode() == AudioManager.MODE_NORMAL) {
            audio.setMode(AudioManager.MODE_IN_COMMUNICATION);
            changedMode = true;
        }
        if (Build.VERSION.SDK_INT >= 31) {
            if (manualDevice != 0 && select(Integer.toString(manualDevice))) return;
            requestedDevice = 0;
            chooseDefault();
        } else if (audio.isSpeakerphoneOn() != legacySpeaker) {
            audio.setSpeakerphoneOn(legacySpeaker);
            choseSpeaker = true;
        }
    }

    @RequiresApi(31)
    private void observeRoute() {
        String observedSession = session;
        AudioManager.OnModeChangedListener modeListener = mode -> {
            if (observedSession.equals(session)) observeMode(mode);
        };
        audio.addOnModeChangedListener(main::post, modeListener);
        removeModeListener = () -> audio.removeOnModeChangedListener(modeListener);
        AudioManager.OnCommunicationDeviceChangedListener listener = device -> publish();
        audio.addOnCommunicationDeviceChangedListener(main::post, listener);
        removeRouteListener = () -> audio.removeOnCommunicationDeviceChangedListener(listener);
    }

    private void devicesChanged() {
        if (session == null) return;
        if (!interrupted && Build.VERSION.SDK_INT >= 31) chooseDefault();
        publish();
    }

    @RequiresApi(31)
    private void chooseDefault() {
        AudioDeviceInfo active = audio.getCommunicationDevice();
        AudioDeviceInfo headset = null;
        AudioDeviceInfo earpiece = null;
        for (AudioDeviceInfo device : audio.getAvailableCommunicationDevices()) {
            if (device.getId() == manualDevice) return;
            String kind = kind(device.getType());
            if (kind.equals("earpiece")) earpiece = device;
            if (kind.equals("wired") || kind.equals("bluetooth")) {
                if (headset == null || (active != null && active.getId() == device.getId())) {
                    headset = device;
                }
            }
        }
        manualDevice = 0;
        AudioDeviceInfo preferred = headset != null ? headset : earpiece;
        if (preferred != null && preferred.getId() != requestedDevice
                && audio.setCommunicationDevice(preferred)) {
            requestedDevice = preferred.getId();
        }
    }

    private void publish() {
        if (session != null) changed.run();
    }

    private static String kind(int type) {
        switch (type) {
            case AudioDeviceInfo.TYPE_BUILTIN_EARPIECE: return "earpiece";
            case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER: return "speaker";
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
            case AudioDeviceInfo.TYPE_BLE_HEADSET:
            case AudioDeviceInfo.TYPE_BLE_SPEAKER:
            case AudioDeviceInfo.TYPE_HEARING_AID: return "bluetooth";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:
            case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
            case AudioDeviceInfo.TYPE_USB_DEVICE:
            case AudioDeviceInfo.TYPE_USB_HEADSET: return "wired";
            default: return "otherOutput";
        }
    }

    private static JSObject option(String id, String kind) {
        JSObject item = new JSObject();
        item.put("id", id);
        item.put("kind", kind);
        return item;
    }

    JSObject snapshot() {
        JSArray options = new JSArray();
        String selected;
        if (Build.VERSION.SDK_INT >= 31) {
            for (AudioDeviceInfo d : audio.getAvailableCommunicationDevices()) {
                options.put(option(Integer.toString(d.getId()), kind(d.getType())));
            }
            AudioDeviceInfo active = audio.getCommunicationDevice();
            selected = active == null ? "" : Integer.toString(active.getId());
        } else {
            // Earlier versions expose a speaker override, but no reliable per-device VoIP route.
            options.put(option("system", "systemOutput"));
            options.put(option("speaker", "speaker"));
            selected = audio.isSpeakerphoneOn() ? "speaker" : "system";
        }
        JSObject state = new JSObject();
        state.put("session", session);
        state.put("interrupted", interrupted);
        state.put("outputs", options);
        state.put("selected", selected);
        return state;
    }

    boolean select(String id) {
        if (interrupted || isTelephoneMode(audio.getMode())) return false;
        if (Build.VERSION.SDK_INT >= 31) {
            for (AudioDeviceInfo device : audio.getAvailableCommunicationDevices()) {
                if (Integer.toString(device.getId()).equals(id)) {
                    if (!audio.setCommunicationDevice(device)) return false;
                    manualDevice = device.getId();
                    requestedDevice = manualDevice;
                    return true;
                }
            }
            return false;
        }
        if (!"system".equals(id) && !"speaker".equals(id)) return false;
        legacySpeaker = "speaker".equals(id);
        audio.setSpeakerphoneOn(legacySpeaker);
        choseSpeaker = true;
        return true;
    }

    void close() {
        if (session == null) return;
        session = null;
        main.removeCallbacks(pollMode);
        main.removeCallbacks(resumeAfterModeChange);
        resumeScheduled = false;
        if (removeModeListener != null) removeModeListener.run();
        removeModeListener = null;
        audio.unregisterAudioDeviceCallback(devices);
        if (removeRouteListener != null) removeRouteListener.run();
        removeRouteListener = null;
        if (Build.VERSION.SDK_INT >= 31 && requestedDevice != 0) audio.clearCommunicationDevice();
        if (choseSpeaker && !isTelephoneMode(audio.getMode())) audio.setSpeakerphoneOn(previousSpeaker);
        // Release our own mode request even if Telecom currently owns the effective mode.
        if (changedMode) audio.setMode(AudioManager.MODE_NORMAL);
        legacySpeaker = false;
        interrupted = false;
        choseSpeaker = false;
        manualDevice = 0;
        requestedDevice = 0;
        changedMode = false;
    }
}
