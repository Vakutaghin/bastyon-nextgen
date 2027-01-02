package com.bastyon.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class LegacyLandscapeTest {
    @Test public void onlyPocoF1OnOreoMr1() {
        assertTrue(LegacyLandscape.affected(27, "beryllium", "unknown"));
        assertTrue(LegacyLandscape.affected(27, "unknown", "POCOPHONE F1"));
        assertTrue(LegacyLandscape.affected(27, "unknown", "POCO F1"));
        assertFalse(LegacyLandscape.affected(28, "beryllium", "POCO F1"));
        assertFalse(LegacyLandscape.affected(27, "generic_arm64", "Other"));
    }
}
