package com.bastyon.app.plugins.tor;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import androidx.webkit.ProxyConfig;
import androidx.webkit.ProxyController;
import androidx.webkit.WebViewFeature;

import java.io.File;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Proxy;

/** Java и WebView используют HTTP-туннель Tor. До сверки настроек разрешены локальные данные. */
public final class TorNetwork {
    private static final String PREFS = "bastyon_tor";
    private static final String KEY_WANTED = "wanted";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final RouteEpoch ROUTE = new RouteEpoch();
    private static final TorWindow WINDOW = new TorWindow(TorNetwork::install);
    private static volatile Runnable resume;
    private static volatile boolean proxySupported;
    private static volatile boolean available;
    private static volatile boolean wanted;
    private static volatile boolean decided;
    private static volatile boolean storageError;
    private static volatile String status = "off";
    private static volatile int httpPort;
    private static Context app;

    private TorNetwork() {}

    public static synchronized void ensureInitialized(Context context) {
        if (app == null) init(context);
    }

    /** Смена Activity требует нового подтверждения даже у уже работающего Tor. */
    public static synchronized void init(Context context) {
        decided = false;
        ROUTE.change();
        WINDOW.reset();
        app = context.getApplicationContext();
        try {
            proxySupported = WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE);
        } catch (RuntimeException | LinkageError e) {
            proxySupported = false;
        }
        available = proxySupported && TorNative.LOADED
                && new File(app.getApplicationInfo().nativeLibraryDir, "libtor.so").canExecute()
                && new File(app.getApplicationInfo().nativeLibraryDir, "liblyrebird.so").canExecute()
                && hasTorConfig(app);
        try {
            wanted = wanted || prefs().getBoolean(KEY_WANTED, false);
        } catch (RuntimeException e) {
            storageError = true;
        }
        if (proxySupported && (wanted || storageError)) {
            WINDOW.request(TorWindow.BLOCK, error -> {});
        }
    }

    private static boolean hasTorConfig(Context context) {
        try (java.io.InputStream in = context.getAssets().open("tor/pt_config.json")) {
            return in.read() != -1;
        } catch (IOException e) {
            return false;
        }
    }

    public static boolean available() { return available; }
    static boolean wanted() { return wanted; }
    static boolean storageError() { return storageError; }
    static String status() { return status; }

    private static int target() {
        if (!decided || storageError) return TorWindow.BLOCK;
        if (!wanted) return 0;
        return available && "ready".equals(status) && httpPort > 0 ? httpPort : TorWindow.BLOCK;
    }

    public static synchronized boolean routeReady() {
        return WINDOW.permits(target());
    }

    public static void onRouteReady(Runnable listener) {
        resume = listener;
    }

    public static synchronized Proxy proxy() throws IOException {
        int port = target();
        if (!WINDOW.permits(port)) throw new IOException("tor_not_ready: status=" + status);
        if (port == 0) return Proxy.NO_PROXY;
        return new Proxy(Proxy.Type.HTTP, new InetSocketAddress("127.0.0.1", port));
    }

    public static synchronized boolean directRefused() {
        return target() != 0 || !WINDOW.permits(0) || !"off".equals(status);
    }

    public static long epoch() { return ROUTE.current(); }
    public static void check(long captured) throws IOException { ROUTE.check(captured); }
    public static void onChange(Runnable listener) { ROUTE.add(listener); }
    public static void removeOnChange(Runnable listener) { ROUTE.remove(listener); }

    public static synchronized Proxy proxy(long captured) throws IOException {
        ROUTE.check(captured);
        return proxy();
    }

    static synchronized void stopping() {
        decided = false;
        ROUTE.change();
        if (proxySupported) WINDOW.request(TorWindow.BLOCK, error -> {});
    }


    /** Вызывается в потоке плагина. При отказе commit текущий процесс тоже остаётся закрытым. */
    static synchronized void select(boolean enabled, boolean explicit, TorWindow.Reply reply) {
        if (!enabled && !explicit && (wanted || storageError || !"off".equals(status))) {
            reply.finish("tor_storage");
            return;
        }
        decided = false;
        boolean changed = wanted != enabled;
        if (enabled) wanted = true;
        if (changed) ROUTE.change();
        if (changed || storageError || explicit) {
            try {
                storageError = !prefs().edit().putBoolean(KEY_WANTED, enabled).commit();
            } catch (RuntimeException e) {
                storageError = true;
            }
        }
        if (storageError || (enabled && !available)) {
            if (proxySupported) WINDOW.request(TorWindow.BLOCK, error -> {});
            reply.finish(storageError ? "tor_storage" : "tor_unavailable");
            return;
        }
        wanted = enabled;
        decided = true;
        apply(reply);
    }

    static synchronized boolean onState(String newStatus, int newHttpPort, long revision) {
        if (!ROUTE.accept(revision)) return false;
        if ("ready".equals(status) && (!"ready".equals(newStatus) || httpPort != newHttpPort)) {
            ROUTE.change();
        }
        status = newStatus;
        httpPort = newHttpPort;
        if (decided && wanted && !"ready".equals(status)) apply(error -> {});
        return true;
    }

    static synchronized boolean guarded() {
        return decided && wanted && !storageError && WINDOW.confirmed(target());
    }

    static synchronized void whenReady(int port, TorWindow.Reply reply) {
        if (port <= 0 || target() != port) {
            reply.finish(TorWindow.ERROR);
            return;
        }
        apply(reply);
    }

    private static void apply(TorWindow.Reply reply) {
        int port = target();
        WINDOW.request(port, error -> {
            reply.finish(error);
            Runnable listener = resume;
            if (error == null && port >= 0 && listener != null) listener.run();
        });
    }

    private static SharedPreferences prefs() {
        return app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static void install(int port, Runnable done, Runnable fail) {
        if (!proxySupported) {
            if (port == 0) done.run();
            else fail.run();
            return;
        }
        MAIN.post(() -> {
            MAIN.postDelayed(fail, 5000);
            Runnable applied = () -> {
                MAIN.removeCallbacks(fail);
                done.run();
            };
            try {
                ProxyController controller = ProxyController.getInstance();
                if (port == 0) {
                    controller.clearProxyOverride(Runnable::run, applied);
                } else {
                    // Никакого addDirect. До готовности туннеля окно получает закрытый порт.
                    String address = "127.0.0.1:" + (port == TorWindow.BLOCK ? 1 : port);
                    ProxyConfig config = new ProxyConfig.Builder().addProxyRule(address).build();
                    controller.setProxyOverride(config, Runnable::run, applied);
                }
            } catch (RuntimeException | LinkageError e) {
                MAIN.removeCallbacks(fail);
                fail.run();
            }
        });
    }
}
