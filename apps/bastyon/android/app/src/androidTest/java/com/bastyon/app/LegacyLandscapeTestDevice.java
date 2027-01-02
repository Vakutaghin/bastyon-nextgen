package com.bastyon.app;

import static android.content.pm.ActivityInfo.*;
import static android.view.ViewGroup.LayoutParams.MATCH_PARENT;
import static org.junit.Assert.*;

import android.view.View;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.filters.SdkSuppress;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Run on a dedicated phone emulator. The MIUI compositor itself is not emulated. */
@RunWith(AndroidJUnit4.class)
@SdkSuppress(minSdkVersion = 27, maxSdkVersion = 27)
public class LegacyLandscapeTestDevice {
    private static CountDownLatch observe(View view) {
        CountDownLatch done = new CountDownLatch(1);
        view.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            boolean narrowed;
            @Override public void onLayoutChange(View v, int l, int t, int r, int b,
                    int oldL, int oldT, int oldR, int oldB) {
                int w = v.getRootView().getWidth();
                if (w <= v.getRootView().getHeight()) return;
                if (v.getWidth() == w - 1) narrowed = true;
                if (narrowed && v.getWidth() == w && v.getLayoutParams().width == MATCH_PARENT) {
                    v.removeOnLayoutChangeListener(this);
                    done.countDown();
                }
            }
        });
        return done;
    }

    @Test public void bothSidesAndFullscreenReturnToWindowWidth() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            CountDownLatch[] done = new CountDownLatch[1];
            scenario.onActivity(a -> {
                a.enableLegacyLandscape();
                done[0] = observe(a.getBridge().getWebView());
                a.setRequestedOrientation(SCREEN_ORIENTATION_LANDSCAPE);
            });
            assertTrue("landscape", done[0].await(8, TimeUnit.SECONDS));
            scenario.onActivity(a -> {
                done[0] = observe(a.getBridge().getWebView());
                a.setRequestedOrientation(SCREEN_ORIENTATION_REVERSE_LANDSCAPE);
            });
            assertTrue("reverse", done[0].await(8, TimeUnit.SECONDS));
            scenario.onActivity(a -> {
                FrameLayout surface = new FrameLayout(a);
                done[0] = observe(surface);
                a.getBridge().getWebView().getWebChromeClient().onShowCustomView(surface, () -> {});
            });
            assertTrue("fullscreen", done[0].await(8, TimeUnit.SECONDS));
            scenario.onActivity(a -> {
                WebView view = a.getBridge().getWebView();
                done[0] = observe(view);
                view.getWebChromeClient().onHideCustomView();
            });
            assertTrue("back to page", done[0].await(8, TimeUnit.SECONDS));
            scenario.onActivity(a -> a.setRequestedOrientation(SCREEN_ORIENTATION_PORTRAIT));
        }
    }
}
