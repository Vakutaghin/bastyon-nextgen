package com.bastyon.app.plugins;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Proxy;
import org.junit.Test;

public class NodeLinkPluginTest {
    @Test public void onlyLocalHttpTunnelIsAccepted() {
        InetSocketAddress local = new InetSocketAddress("127.0.0.1", 8888);
        assertTrue(NodeLinkPlugin.isLocalTunnel(new Proxy(Proxy.Type.HTTP, local)));
        assertFalse(NodeLinkPlugin.isLocalTunnel(Proxy.NO_PROXY));
        assertFalse(NodeLinkPlugin.isLocalTunnel(new Proxy(Proxy.Type.SOCKS, local)));
        assertFalse(NodeLinkPlugin.isLocalTunnel(new Proxy(Proxy.Type.HTTP,
                new InetSocketAddress("192.0.2.1", 8888))));
    }

    @Test public void cancellationSurvivesLateStartAndRetry() {
        NodeLinkPlugin.Exchange exchange = new NodeLinkPlugin.Exchange();
        exchange.cancel();
        for (int i = 0; i < 2; i++) {
            try {
                exchange.bind(null);
                fail("cancelled operation was allowed to continue");
            } catch (IOException expected) {
                // Neither the initial attempt nor a retry may connect.
            }
        }
    }
}
