package com.bastyon.app.plugins.radio;

import java.util.LinkedHashMap;
import java.util.Map;

/** Called under the MeshKeepAlive lock. Service lifetime and connection lifetime differ. */
final class MeshServiceState {
    private final Map<String, String> holders = new LinkedHashMap<>();
    private boolean started;
    private boolean enabled = true;

    boolean enabled() { return enabled; }

    void setEnabled(boolean value) {
        enabled = value;
        if (!enabled) stopped();
    }

    void hold(String key, String label) {
        holders.put(key, label);
    }

    boolean release(String key) {
        boolean removed = holders.remove(key) != null;
        if (!needed()) stopped();
        return removed;
    }

    Map<String, String> labels() {
        return new LinkedHashMap<>(holders);
    }

    boolean needed() { return enabled && !holders.isEmpty(); }
    boolean needsStart() { return needed() && !started; }
    void started() { started = needed(); }
    void stopped() { started = false; }
}
