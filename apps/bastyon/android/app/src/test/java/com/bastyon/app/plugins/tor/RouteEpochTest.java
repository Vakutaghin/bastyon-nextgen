package com.bastyon.app.plugins.tor;

import static org.junit.Assert.*;
import org.junit.Test;
import java.io.IOException;
import java.util.concurrent.atomic.AtomicInteger;

public class RouteEpochTest {
    @Test public void downloadCannotSilentlySwitchPolicy() throws Exception {
        java.net.Proxy direct = java.net.Proxy.NO_PROXY;
        java.net.Proxy tunnel = new java.net.Proxy(java.net.Proxy.Type.HTTP,
                new java.net.InetSocketAddress("127.0.0.1", 9200));
        RoutedDownload.requireMode(direct, false);
        RoutedDownload.requireMode(tunnel, true);
        assertThrows(IOException.class, () -> RoutedDownload.requireMode(direct, true));
        assertThrows(IOException.class, () -> RoutedDownload.requireMode(tunnel, false));
    }
    @Test public void delayedReadAndHandshakeCannotResumeAfterRoundTrip() throws Exception {
        RouteEpoch route = new RouteEpoch();
        AtomicInteger calls = new AtomicInteger();
        Runnable cancel = calls::incrementAndGet;
        route.add(() -> { throw new IllegalStateException(); });
        route.add(cancel);
        route.add(cancel);
        long old = route.current();
        route.change();
        route.remove(cancel);
        route.change();
        assertEquals(1, calls.get());
        assertThrows(IOException.class, () -> route.check(old));
        route.check(route.current());
    }

    @Test public void staleReadyAndDuplicateOffDoNotChangeWindow() {
        RouteEpoch route = new RouteEpoch();
        assertTrue(route.accept(4));
        assertFalse(route.accept(3));
        assertFalse(route.accept(4));
        assertFalse(route.accept(0));
        assertTrue(route.accept(5));
    }
}
