package com.bastyon.app.plugins;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.net.InetAddress;
import org.junit.Test;

public class IpfsLanTest {
    @Test public void onlyOtherPrivateAddressesOnTheSameWifi() throws Exception {
        InetAddress local = InetAddress.getByName("192.168.1.40");
        assertTrue(IpfsLanPlugin.sameSubnet(local, 25, InetAddress.getByName("192.168.1.81")));
        for (String addr : new String[]{"192.168.1.155", "192.168.2.40", "127.0.0.1",
                "192.168.1.40", "8.8.8.8", "::1", "169.254.1.2"}) {
            assertFalse(IpfsLanPlugin.sameSubnet(local, 25, InetAddress.getByName(addr)));
        }
        assertFalse(IpfsLanPlugin.sameSubnet(local, 0, InetAddress.getByName("10.1.2.3")));
    }
}
