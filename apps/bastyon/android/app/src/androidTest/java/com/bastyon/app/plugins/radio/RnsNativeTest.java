package com.bastyon.app.plugins.radio;

import static org.junit.Assert.*;

import android.content.Context;
import android.os.Build;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.util.Arrays;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Run on a dedicated emulator with the RNS-enabled APK. No radio or network. */
@RunWith(AndroidJUnit4.class)
public class RnsNativeTest {
    @Test
    public void startsAndStopsAnIsolatedNode() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.bastyon.app", context.getPackageName());
        assertTrue("Missing JNI for " + Arrays.toString(Build.SUPPORTED_ABIS), RnsNative.LOADED);
        assertFalse(new JSONObject(RnsNative.status()).getBoolean("running"));
        int[] identity = new int[64];
        Arrays.setAll(identity, i -> i);
        String options = "{\"identity\":" + Arrays.toString(identity)
                + ",\"displayName\":\"Example\",\"interfaces\":[],\"propagationNode\":null}";
        File base = new File(context.getCacheDir(), "rns-test-" + System.nanoTime());
        assertTrue(base.mkdir());
        try {
            String result = RnsNative.start(options, base.getAbsolutePath(), json -> {});
            JSONObject started = new JSONObject(result);
            assertEquals(32, started.getString("address").length());
            // v0.48.0 lacks the Codec2 flag and the NomadNet command.
            if (!"true".equals(InstrumentationRegistry.getArguments().getString("previousMesh"))) {
                assertTrue(started.getBoolean("codec2"));
                JSONObject space = new JSONObject()
                        .put("owner", started.getString("identityHash"))
                        .put("op", "space");
                JSONObject storage = new JSONObject(RnsNative.nomad(space.toString()));
                assertTrue(storage.getLong("free") >= 0);
            }
            assertTrue(new JSONObject(RnsNative.status()).getBoolean("running"));
            assertEquals("[]", RnsNative.paths());
            try {
                RnsNative.syncConfirmed(1);
                fail("Unexpected sync without a propagation node");
            } catch (RuntimeException e) {
                assertTrue(e.getMessage().startsWith("rns_no_propagation_node"));
            }
        } finally {
            RnsNative.stop();
            clean(base);
        }
        assertFalse(new JSONObject(RnsNative.status()).getBoolean("running"));
    }

    private static void clean(File file) {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) clean(child);
        assertTrue(file.delete());
    }
}
