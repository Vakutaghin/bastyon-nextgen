package com.bastyon.app.plugins.radio;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;

public class TcpRadioLinkTest {
    @Test public void refusesNonLanLiteralsBeforeOpeningASocket() {
        for (String host : new String[] {"192.0.2.1", "2001:db8::1", "::ffff:192.0.2.1"}) {
            try {
                TcpRadioLink.open(1, host, 4403, null);
                fail("Expected LAN-only radio address");
            } catch (RadioException error) {
                assertEquals("address_not_allowed", error.code);
            }
        }
    }
}
