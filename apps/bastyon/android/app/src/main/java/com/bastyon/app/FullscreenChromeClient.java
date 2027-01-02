package com.bastyon.app;

import android.graphics.Color;
import android.graphics.Rect;
import android.view.View;
import android.view.Window;
import android.widget.FrameLayout;

import androidx.activity.OnBackPressedCallback;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;

import static android.view.ViewGroup.LayoutParams.MATCH_PARENT;

/**
 * Capacitor normally dismisses WebView's fullscreen surface on arrival.
 * Keep it attached directly to the window, outside the keyboard-resized
 * content frame. WebView still owns the DOM, controls and playback.
 */
final class FullscreenChromeClient extends BridgeWebChromeClient {
    private final Bridge host;
    private final Runnable onDrawingViewChanged;
    private final FrameLayout decor;
    private final WindowInsetsControllerCompat bars;
    private View surface;
    private CustomViewCallback callback;
    private int previousBehavior;
    private int restoreBars;
    private final OnBackPressedCallback back = new OnBackPressedCallback(true) {
        @Override public void handleOnBackPressed() {
            exit();
        }
    };

    FullscreenChromeClient(Bridge bridge, Runnable onDrawingViewChanged) {
        super(bridge);
        host = bridge;
        this.onDrawingViewChanged = onDrawingViewChanged;
        Window window = bridge.getActivity().getWindow();
        decor = (FrameLayout) window.getDecorView();
        bars = WindowCompat.getInsetsController(window, decor);
    }

    @Override
    public void onShowCustomView(View view, CustomViewCallback result) {
        if (surface != null || host.getActivity().isFinishing()) {
            result.onCustomViewHidden();
            return;
        }
        surface = view;
        callback = result;
        previousBehavior = bars.getSystemBarsBehavior();
        WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(decor);
        int status = WindowInsetsCompat.Type.statusBars();
        int navigation = WindowInsetsCompat.Type.navigationBars();
        restoreBars = (insets == null || insets.isVisible(status) ? status : 0)
            | (insets == null || insets.isVisible(navigation) ? navigation : 0);

        view.setBackgroundColor(Color.BLACK);
        decor.addView(view, new FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT));
        host.getActivity().getOnBackPressedDispatcher().addCallback(back);
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(status | navigation);
        view.requestFocus();
        onDrawingViewChanged.run();
    }

    @Override
    public void onHideCustomView() {
        if (surface == null) return;
        back.remove();
        View old = surface;
        surface = null;
        callback = null;
        decor.removeView(old);
        bars.setSystemBarsBehavior(previousBehavior);
        if (restoreBars != 0) bars.show(restoreBars);
        ViewCompat.requestApplyInsets(decor);
        host.getWebView().requestFocus();
        onDrawingViewChanged.run();
    }

    void exit() {
        CustomViewCallback result = callback;
        if (result == null) return;
        onHideCustomView();
        result.onCustomViewHidden();
    }

    View drawingView() {
        return surface != null ? surface : host.getWebView();
    }

    void refresh() {
        if (surface == null) return;
        surface.requestLayout();
        surface.postInvalidateOnAnimation();
    }

    String bounds() {
        if (surface == null) return "";
        Rect rect = new Rect();
        surface.getGlobalVisibleRect(rect);
        return ", fullscreen " + surface.getWidth() + "x" + surface.getHeight()
            + ", visible " + rect.width() + "x" + rect.height();
    }
}
