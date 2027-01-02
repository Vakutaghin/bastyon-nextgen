package com.bastyon.app;

import android.content.res.Configuration;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.view.Display;
import android.view.View;
import android.view.ViewGroup;

import static android.view.ViewGroup.LayoutParams.MATCH_PARENT;

/**
 * POCO F1 on Android 8.1 can keep the portrait drawing area even after
 * WebView and its window report landscape bounds. Invalidation alone (0.53)
 * did not help. Give the active surface a real size change after rotation.
 */
final class LegacyLandscape implements DisplayManager.DisplayListener {
    static boolean affected(int sdk, String device, String model) {
        return sdk == Build.VERSION_CODES.O_MR1 && ("beryllium".equalsIgnoreCase(device)
            || "POCOPHONE F1".equalsIgnoreCase(model) || "POCO F1".equalsIgnoreCase(model));
    }

    private final DisplayManager displays;
    private final View decor;
    private final Runnable report;
    private final Runnable resize = this::resize;
    private final Runnable restore = this::restore;
    private final Runnable nextFrame;
    private View target;
    private View resized;
    private int rotation = -1;
    private int count;

    LegacyLandscape(View decor, Runnable report) {
        this.decor = decor;
        this.report = report;
        nextFrame = () -> decor.postOnAnimation(restore);
        displays = decor.getContext().getSystemService(DisplayManager.class);
        displays.registerDisplayListener(this, null);
    }

    // Turning from left to right may not change the Configuration or dimensions.
    @Override public void onDisplayChanged(int id) {
        Display display = decor.getDisplay();
        if (display != null && display.getDisplayId() == id && rotation != display.getRotation()) {
            schedule(target);
        }
    }

    @Override public void onDisplayAdded(int id) {}
    @Override public void onDisplayRemoved(int id) {}

    void schedule(View active) {
        decor.removeCallbacks(resize);
        restore();
        target = active;
        Display display = decor.getDisplay();
        if (display != null) rotation = display.getRotation();
        if (target != null) decor.postDelayed(resize, 400);
    }

    private void resize() {
        if (!target.isAttachedToWindow() || !target.isShown()
            || target.getResources().getConfiguration().orientation != Configuration.ORIENTATION_LANDSCAPE
            || target.getWidth() <= target.getHeight() || target.getHeight() == 0) return;
        ViewGroup.LayoutParams params = target.getLayoutParams();
        if (params.width != MATCH_PARENT) return;
        resized = target;
        params.width = target.getWidth() - 1;
        target.setLayoutParams(params);
        // Leave one traversal for onSizeChanged before restoring MATCH_PARENT.
        decor.postOnAnimation(nextFrame);
        decor.postDelayed(restore, 200);
    }

    private void restore() {
        decor.removeCallbacks(nextFrame);
        decor.removeCallbacks(restore);
        if (resized == null) return;
        View view = resized;
        resized = null;
        ViewGroup.LayoutParams params = view.getLayoutParams();
        params.width = MATCH_PARENT;
        view.setLayoutParams(params);
        view.postInvalidateOnAnimation();
        count++;
        decor.postOnAnimation(report);
    }

    String diagnostic() {
        return ", rotation " + rotation * 90 + ", resize " + count;
    }

    void close() {
        displays.unregisterDisplayListener(this);
        schedule(null);
        decor.removeCallbacks(report);
    }
}
