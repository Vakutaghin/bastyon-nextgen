package com.bastyon.app.plugins.tor;

import org.junit.Test;
import java.util.ArrayList;
import java.util.List;
import static org.junit.Assert.*;

public class TorWindowTest {
    private final List<Runnable> replies = new ArrayList<>();
    private final List<Runnable> failures = new ArrayList<>();
    private final List<String> results = new ArrayList<>();
    private final TorWindow window = new TorWindow((port, done, fail) -> {
        replies.add(done);
        failures.add(fail);
    });

    @Test public void delayedGuardAndTunnelAreSeparate() {
        assertFalse(window.permits(0));
        window.request(TorWindow.BLOCK, results::add);
        assertTrue(results.isEmpty());
        replies.get(0).run();
        assertNull(results.get(0));
        assertFalse(window.permits(TorWindow.BLOCK));
        window.request(9251, results::add);
        window.request(9251, results::add);
        assertEquals(2, replies.size());
        assertFalse(window.permits(9251));
        replies.get(1).run();
        assertTrue(window.permits(9251));
        assertFalse(window.permits(9252));
        assertEquals(3, results.size());
    }

    @Test public void lateClearCannotOpenWindowAfterEnable() {
        window.request(0, results::add);
        window.request(TorWindow.BLOCK, results::add);
        replies.get(1).run();
        replies.get(0).run();
        assertFalse(window.permits(0));
        assertEquals(TorWindow.CANCELLED, results.get(0));
        assertEquals(2, results.size());
    }

    @Test public void lateEnableCannotReplaceConfirmedClear() {
        window.request(9251, results::add);
        window.request(0, results::add);
        replies.get(1).run();
        replies.get(0).run();
        assertTrue(window.permits(0));
        assertFalse(window.permits(9251));
    }

    @Test public void timeoutAndRetrySamePortRequireNewConfirmation() {
        window.request(9251, results::add);
        failures.get(0).run();
        window.request(9251, results::add);
        replies.get(0).run();
        assertFalse(window.permits(9251));
        replies.get(1).run();
        assertTrue(window.permits(9251));
        assertEquals(TorWindow.ERROR, results.get(0));
        assertNull(results.get(1));
    }

    @Test public void newActivityForgetsOldConfirmation() {
        window.request(9251, results::add);
        replies.get(0).run();
        window.reset();
        window.request(9251, results::add);
        assertFalse(window.permits(9251));
        replies.get(1).run();
        assertTrue(window.permits(9251));
    }

    @Test public void controllerFailureDoesNotGrantDirect() {
        TorWindow broken = new TorWindow((port, done, fail) -> { throw new IllegalStateException(); });
        broken.request(0, results::add);
        assertEquals(TorWindow.ERROR, results.get(0));
        assertFalse(broken.permits(0));
    }
}
