package com.bastyon.app.plugins.tor;

import java.io.IOException;
import java.util.concurrent.CopyOnWriteArrayList;

/** Меняется до вызова слушателей. Два переключения не оживляют старую задачу. */
final class RouteEpoch {
    private final CopyOnWriteArrayList<Runnable> listeners = new CopyOnWriteArrayList<>();
    private volatile long current;
    private long revision;

    long current() { return current; }
    void add(Runnable listener) { listeners.addIfAbsent(listener); }
    void remove(Runnable listener) { listeners.remove(listener); }

    void check(long captured) throws IOException {
        if (current != captured) throw new IOException("tor_route_changed");
    }

    synchronized boolean accept(long next) {
        if (next == 0) return revision == 0;
        if (next <= revision) return false;
        revision = next;
        return true;
    }

    synchronized void change() {
        current++;
        for (Runnable listener : listeners) {
            try {
                listener.run();
            } catch (RuntimeException ignored) {
                // Остальные соединения тоже нужно закрыть.
            }
        }
    }
}
