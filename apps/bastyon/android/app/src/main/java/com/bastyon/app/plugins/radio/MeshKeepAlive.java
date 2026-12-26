package com.bastyon.app.plugins.radio;

import android.content.Context;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Одно постоянное уведомление на радио и узел Reticulum: служба
 * MeshRadioService жива, пока её держит хоть кто-то. У каждого держателя
 * (радио-соединения, узел) свои тексты на языке интерфейса и своя подпись;
 * заголовок — радио, если оно держит, иначе первого из держателей.
 */
final class MeshKeepAlive {
    static final String RADIO = "radio";
    static final String RNS = "rns";

    /** Держатель → подпись в уведомлении (имена радио, «Reticulum»). */
    private static final MeshServiceState state = new MeshServiceState();
    /** Держатель → {заголовок, текст, имя канала уведомлений}. */
    private static final Map<String, String[]> texts = new HashMap<>();

    private MeshKeepAlive() {}

    private static final String PREFS = "mesh_service";
    private static final String ENABLED = "enabled";

    static synchronized void load(Context ctx) {
        state.setEnabled(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getBoolean(ENABLED, true));
    }

    static synchronized boolean enabled() {
        return state.enabled();
    }

    static synchronized boolean setEnabled(Context ctx, boolean enabled) {
        // Called on the Capacitor plugin thread. Keep live connections and
        // autoconnect settings independent of the foreground-service option.
        if (!ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putBoolean(ENABLED, enabled).commit()) return false;
        state.setEnabled(enabled);
        refresh(ctx);
        return true;
    }

    static synchronized void setTexts(Context ctx, String key, String title, String text, String channel) {
        texts.put(key, new String[] {title, text, channel});
        if (state.needed()) refresh(ctx);
    }

    static synchronized void hold(Context ctx, String key, String label) {
        state.hold(key, label);
        refresh(ctx);
    }

    static synchronized void release(Context ctx, String key) {
        if (state.release(key)) refresh(ctx);
    }

    // Android can reject a background start or kill a non-sticky service.
    static synchronized void resume(Context ctx) {
        if (state.needsStart()) refresh(ctx);
    }

    static synchronized void stopped() {
        state.stopped();
    }

    static synchronized boolean needed() {
        return state.needed();
    }

    private static void refresh(Context ctx) {
        Map<String, String> holders = state.labels();
        if (!state.needed()) {
            MeshRadioService.stop(ctx);
            return;
        }
        String lead = holders.containsKey(RADIO) ? RADIO : holders.keySet().iterator().next();
        String[] t = texts.get(lead);
        String title = t != null ? t[0] : "Bastyon";
        String text = t != null ? t[1] : "";
        String channel = t != null ? t[2] : "Mesh";
        // Подпись ведущего держателя уже в заголовке у узла («Узел Reticulum
        // работает») — повторять её не нужно; имена радио — нужно.
        List<String> labels = new ArrayList<>();
        for (Map.Entry<String, String> h : holders.entrySet()) {
            if (!(h.getKey().equals(lead) && h.getKey().equals(RNS))) labels.add(h.getValue());
        }
        String joined = String.join(", ", labels);
        try {
            String body = text.isEmpty() ? joined : joined.isEmpty() ? text : text + " · " + joined;
            MeshRadioService.start(ctx, title, body, channel);
            state.started();
        } catch (RuntimeException ignored) {
            state.stopped();
        }
    }
}
