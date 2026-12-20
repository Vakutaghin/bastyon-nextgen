package com.bastyon.app.plugins.radio;

import java.util.Arrays;

// Run in separate JVMs for each library. No Android runtime or network required.
public final class DeliveryCheck {
    private static void expect(String code, Runnable run) {
        try {
            run.run();
        } catch (UnsatisfiedLinkError missing) {
            if (code.equals("missing")) return;
            throw missing;
        } catch (RuntimeException error) {
            if (error.getMessage().split(":")[0].equals(code)) return;
            throw error;
        }
        throw new AssertionError("Expected " + code);
    }

    public static void main(String[] args) {
        if (!RnsNative.LOADED) throw new AssertionError("JNI library not loaded");
        String receipt = "ab".repeat(32);
        if (args[0].equals("legacy")) {
            expect("missing", () -> RnsNative.syncConfirmed(7));
            expect("missing", () -> RnsNative.stored(receipt));
            System.out.println("Legacy JNI has no matching receipt-aware methods");
            return;
        }
        expect("rns_not_running", () -> RnsNative.syncConfirmed(7));
        expect("rns_not_running", () -> RnsNative.stored(receipt));
        int[] identity = new int[64];
        Arrays.setAll(identity, i -> i);
        String options = "{\"identity\":" + Arrays.toString(identity)
                + ",\"displayName\":\"Test\",\"interfaces\":[],\"propagationNode\":null}";
        RnsNative.start(options, args[0], json -> {});
        try {
            expect("rns_no_propagation_node", () -> RnsNative.syncConfirmed(9));
            expect("bad_address", () -> RnsNative.stored("bad"));
            if (!RnsNative.stored(receipt).isEmpty()) throw new AssertionError("Unexpected result");
        } finally {
            RnsNative.stop();
        }
        System.out.println("Confirmed sync and stored passed");
    }
}
