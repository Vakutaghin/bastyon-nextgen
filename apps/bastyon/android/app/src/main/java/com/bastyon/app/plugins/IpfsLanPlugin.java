package com.bastyon.app.plugins;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Handler;
import android.os.Looper;

import com.bastyon.app.plugins.tor.TorNetwork;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.LinkedHashSet;

// Only browse service metadata. File names, CIDs and keys never enter NSD.
@CapacitorPlugin(name = "IpfsLan")
public class IpfsLanPlugin extends Plugin {
    private static final String TYPE = "_bst-ipfs._udp.";
    private final Handler main = new Handler(Looper.getMainLooper());
    private Scan active;
    private boolean destroyed;

    private Network wifi() {
        ConnectivityManager cm = getContext().getSystemService(ConnectivityManager.class);
        Network net = cm.getActiveNetwork();
        NetworkCapabilities caps = net == null ? null : cm.getNetworkCapabilities(net);
        return caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN) ? net : null;
    }

    @PluginMethod
    public void discover(PluginCall call) {
        main.post(() -> {
            try {
                Network net = destroyed || TorNetwork.directRefused() ? null : wifi();
                if (net != null) {
                    if (active != null && !active.valid()) active.finish(false);
                    if (active != null) {
                        active.calls.add(call);
                        return;
                    }
                    active = new Scan(net, call);
                    active.start();
                    return;
                }
            } catch (RuntimeException unavailable) {
                if (active != null) active.finish(false);
                if (call.isReleased()) return;
            }
            reply(call, new JSArray());
        });
    }

    private static void reply(PluginCall call, JSArray addresses) {
        JSObject result = new JSObject();
        result.put("addresses", addresses);
        call.resolve(result);
    }

    @Override
    protected void handleOnDestroy() {
        main.post(() -> {
            destroyed = true;
            if (active != null) active.finish(false);
        });
    }

    // Older Android versions allow only one resolveService at a time.
    @SuppressWarnings("deprecation")
    private final class Scan implements NsdManager.DiscoveryListener {
        final NsdManager nsd = (NsdManager) getContext().getSystemService(Context.NSD_SERVICE);
        final Network net;
        final long epoch = TorNetwork.epoch();
        final ArrayList<PluginCall> calls = new ArrayList<>();
        final ArrayDeque<NsdServiceInfo> queue = new ArrayDeque<>();
        final LinkedHashSet<String> found = new LinkedHashSet<>();
        final Runnable cancel = () -> main.post(() -> finish(false));
        final Runnable timeout = () -> finish(true);
        boolean resolving;
        int seen;

        Scan(Network net, PluginCall call) {
            this.net = net;
            calls.add(call);
        }

        boolean valid() {
            try {
                return this == active && epoch == TorNetwork.epoch()
                        && !TorNetwork.directRefused() && net.equals(wifi());
            } catch (RuntimeException unavailable) { return false; }
        }

        void start() {
            TorNetwork.onChange(cancel);
            main.postDelayed(timeout, 2200);
            if (!valid()) { finish(false); return; }
            try { nsd.discoverServices(TYPE, NsdManager.PROTOCOL_DNS_SD, this); }
            catch (RuntimeException unavailable) { finish(false); }
        }

        void finish(boolean success) {
            if (active != this) return;
            main.removeCallbacks(timeout);
            TorNetwork.removeOnChange(cancel);
            try { nsd.stopServiceDiscovery(this); } catch (RuntimeException ignored) {}
            JSArray result = new JSArray();
            if (success && valid()) for (String addr : found) result.put(addr);
            active = null;
            for (PluginCall call : calls) reply(call, result);
        }

        @Override public void onDiscoveryStarted(String type) {}
        @Override public void onDiscoveryStopped(String type) {}
        @Override public void onStopDiscoveryFailed(String type, int error) {}
        @Override public void onStartDiscoveryFailed(String type, int error) { cancel.run(); }
        @Override public void onServiceLost(NsdServiceInfo service) {}
        @Override public void onServiceFound(NsdServiceInfo service) {
            main.post(() -> {
                if (!valid() || seen >= 8 || !service.getServiceName().startsWith("bst-")) return;
                seen++;
                queue.add(service);
                next();
            });
        }

        private void next() {
            if (!valid() || resolving || queue.isEmpty()) return;
            resolving = true;
            try {
                nsd.resolveService(queue.remove(), new NsdManager.ResolveListener() {
                    @Override public void onResolveFailed(NsdServiceInfo service, int error) {
                        main.post(() -> resolved(null));
                    }
                    @Override public void onServiceResolved(NsdServiceInfo service) {
                        main.post(() -> resolved(service));
                    }
                });
            } catch (RuntimeException unavailable) { finish(true); }
        }

        private void resolved(NsdServiceInfo service) {
            if (!valid()) return;
            resolving = false;
            try {
                if (service != null) {
                    InetAddress host = service.getHost();
                    LinkProperties links = getContext().getSystemService(ConnectivityManager.class)
                            .getLinkProperties(net);
                    if (links != null) for (LinkAddress local : links.getLinkAddresses()) {
                        if (!sameSubnet(local.getAddress(), local.getPrefixLength(), host)) continue;
                        byte[] id = service.getAttributes().get("id");
                        byte[] cert = service.getAttributes().get("cert");
                        int port = service.getPort();
                        if (id == null || cert == null || port < 1024 || port > 65535) break;
                        String peer = new String(id, StandardCharsets.US_ASCII);
                        String hash = new String(cert, StandardCharsets.US_ASCII);
                        if (peer.matches("[1-9A-HJ-NP-Za-km-z]{32,64}") && hash.matches("uEi[A-Za-z0-9_-]{44}")) {
                            found.add("/ip4/" + host.getHostAddress() + "/udp/" + port
                                    + "/webrtc-direct/certhash/" + hash + "/p2p/" + peer);
                        }
                        break;
                    }
                }
            } catch (RuntimeException ignored) { /* network or service disappeared */ }
            if (found.size() >= 4) finish(true);
            else next();
        }
    }

    static boolean sameSubnet(InetAddress local, int prefix, InetAddress remote) {
        if (remote == null || !local.isSiteLocalAddress() || !remote.isSiteLocalAddress()
                || local.equals(remote) || prefix < 8 || prefix > 32) return false;
        byte[] a = local.getAddress(), b = remote.getAddress();
        if (a.length != 4 || b.length != 4) return false;
        for (int i = 0; i < prefix; i++) {
            if (((a[i / 8] ^ b[i / 8]) & (128 >> (i % 8))) != 0) return false;
        }
        return true;
    }
}
