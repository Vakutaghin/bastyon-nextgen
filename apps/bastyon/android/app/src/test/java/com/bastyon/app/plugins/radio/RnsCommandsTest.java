package com.bastyon.app.plugins.radio;

import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import org.junit.Test;

import static org.junit.Assert.*;

public class RnsCommandsTest {
    @Test public void deliveryUsesDistinctCapacitorAndJniNames() throws Exception {
        for (String name : new String[] {"syncConfirmed", "stored"}) {
            assertNotNull(MeshRnsPlugin.class.getMethod(name, PluginCall.class).getAnnotation(PluginMethod.class));
            Class<?> arg = name.equals("stored") ? String.class : int.class;
            assertEquals(String.class, RnsNative.class.getDeclaredMethod(name, arg).getReturnType());
        }
        for (Class<?> type : new Class<?>[] {MeshRnsPlugin.class, RnsNative.class}) {
            for (var method : type.getDeclaredMethods()) assertNotEquals("sync", method.getName());
        }
    }
}
