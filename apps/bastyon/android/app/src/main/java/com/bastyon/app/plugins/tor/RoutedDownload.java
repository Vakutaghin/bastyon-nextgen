package com.bastyon.app.plugins.tor;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;

/** Один и тот же маршрут для открытия, перенаправлений и всех блоков файла. */
public final class RoutedDownload implements AutoCloseable {
    private final long epoch;
    public final HttpURLConnection connection;
    private final Runnable abort;

    public RoutedDownload(String url, long epoch, boolean throughTor) throws IOException {
        this.epoch = epoch;
        Proxy proxy = TorNetwork.proxy(epoch);
        requireMode(proxy, throughTor);
        connection = (HttpURLConnection) new URL(url).openConnection(proxy);
        abort = connection::disconnect;
        TorNetwork.onChange(abort);
        try {
            check();
        } catch (IOException e) {
            close();
            throw e;
        }
    }

    static void requireMode(Proxy proxy, boolean throughTor) throws IOException {
        if ((proxy.type() != Proxy.Type.DIRECT) != throughTor) throw new IOException("tor_route_changed");
    }

    public void check() throws IOException { TorNetwork.check(epoch); }

    @Override public void close() {
        TorNetwork.removeOnChange(abort);
        connection.disconnect();
    }
}
