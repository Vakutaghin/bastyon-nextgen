package com.bastyon.app.plugins.tor;

import java.util.ArrayList;
import java.util.List;

/** Один ProxyController на процесс. Порт 0 означает подтверждённый clear. */
final class TorWindow {
    static final int BLOCK = -1;
    static final String ERROR = "tor_webview";
    static final String CANCELLED = "tor_superseded";

    interface Reply { void finish(String error); }
    interface Installer { void install(int port, Runnable done, Runnable fail); }

    private final Installer installer;
    private final List<Reply> pending = new ArrayList<>();
    private int target = BLOCK;
    private long generation;
    private boolean confirmed;

    TorWindow(Installer installer) {
        this.installer = installer;
    }

    synchronized boolean permits(int port) {
        return port >= 0 && confirmed(port);
    }

    synchronized boolean confirmed(int port) {
        return confirmed && target == port;
    }

    synchronized void reset() {
        generation++;
        confirmed = false;
        notifyPending(CANCELLED);
    }

    synchronized void request(int port, Reply reply) {
        if (target == port && confirmed) {
            reply.finish(null);
            return;
        }
        if (target == port && !pending.isEmpty()) {
            pending.add(reply);
            return;
        }
        reset();
        target = port;
        long operation = generation;
        pending.add(reply);
        try {
            installer.install(port, () -> finish(operation, null), () -> finish(operation, ERROR));
        } catch (RuntimeException e) {
            finish(operation, ERROR);
        }
    }

    private synchronized void finish(long operation, String error) {
        if (generation != operation || pending.isEmpty()) return;
        confirmed = error == null;
        notifyPending(error);
    }

    private void notifyPending(String error) {
        List<Reply> replies = new ArrayList<>(pending);
        pending.clear();
        for (Reply reply : replies) reply.finish(error);
    }
}
