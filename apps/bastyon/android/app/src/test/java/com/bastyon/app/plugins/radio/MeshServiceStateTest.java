package com.bastyon.app.plugins.radio;

import org.junit.Test;
import static org.junit.Assert.*;

public class MeshServiceStateTest {
    @Test public void resumeOnlyRestoresAnInterruptedServiceWithLiveLinks() {
        MeshServiceState state = new MeshServiceState();
        assertFalse(state.needsStart());
        state.hold("radio", "USB");
        state.started();
        assertFalse(state.needsStart());
        state.stopped();
        assertTrue(state.needsStart());
        state.started();
        state.release("radio");
        state.started(); // late callback after disconnect
        assertFalse(state.needsStart());
        assertFalse(state.needed());
    }

    @Test public void nodeAndRadiosShareOneServiceAcrossDenialAndResume() {
        MeshServiceState state = new MeshServiceState();
        state.hold("rns", "Reticulum");
        state.hold("radio", "BLE");
        state.hold("radio", "BLE, USB");
        assertEquals(2, state.labels().size());
        state.stopped();
        state.release("radio");
        assertTrue(state.needsStart());
        state.started();
        assertFalse(state.needsStart());
        state.release("rns");
        state.stopped();
        assertFalse(state.needsStart());
    }

    @Test public void disablingIsStickyAcrossResumeAndNewConnections() {
        MeshServiceState state = new MeshServiceState();
        assertTrue(state.enabled());
        state.hold("radio", "BLE");
        state.started();
        state.setEnabled(false);
        state.stopped();
        state.hold("rns", "Reticulum");
        state.started(); // delayed service callback
        assertFalse(state.needed());
        assertFalse(state.needsStart());
        state.release("radio");
        state.setEnabled(true);
        assertEquals(1, state.labels().size());
        assertTrue(state.needsStart());
        state.started();
        state.release("rns");
        assertFalse(state.needed());
    }

    @Test public void coldStartRestoresPreferenceWithoutInventingConnections() {
        MeshServiceState state = new MeshServiceState();
        state.setEnabled(false);
        state.hold("rns", "Reticulum");
        assertFalse(state.needsStart());
        state.release("rns");
        state.setEnabled(true);
        assertFalse(state.needsStart());
    }
}
