package com.bastyon.app;

import android.content.res.Configuration;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.view.ActionMode;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.graphics.Color;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import com.bastyon.app.plugins.AppBadgePlugin;
import com.bastyon.app.plugins.AppLockPlugin;
import com.bastyon.app.plugins.AppUpdaterPlugin;
import com.bastyon.app.plugins.BackgroundMediaPlugin;
import com.bastyon.app.plugins.MatrixHttpPlugin;
import com.bastyon.app.plugins.NodeLinkPlugin;
import com.bastyon.app.plugins.calls.AudioCallPlugin;
import com.bastyon.app.plugins.offline.OfflineVideoPlugin;
import com.bastyon.app.plugins.offline.OfflineWebViewClient;
import com.bastyon.app.plugins.radio.MeshRadioPlugin;
import com.bastyon.app.plugins.radio.MeshRnsPlugin;
import com.bastyon.app.plugins.IpfsLanPlugin;
import com.bastyon.app.plugins.save.DeviceSavePlugin;
import com.bastyon.app.plugins.tor.TorNetwork;
import com.bastyon.app.plugins.tor.TorPlugin;
import com.bastyon.app.plugins.voice.VoiceInputPlugin;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    private FullscreenChromeClient fullscreen;
    private LegacyLandscape landscape;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackgroundMediaPlugin.class);
        registerPlugin(AudioCallPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(AppBadgePlugin.class);
        registerPlugin(AppLockPlugin.class);
        registerPlugin(MatrixHttpPlugin.class);
        registerPlugin(NodeLinkPlugin.class);
        registerPlugin(MeshRadioPlugin.class);
        registerPlugin(MeshRnsPlugin.class);
        registerPlugin(VoiceInputPlugin.class);
        registerPlugin(OfflineVideoPlugin.class);
        registerPlugin(DeviceSavePlugin.class);
        registerPlugin(IpfsLanPlugin.class);
        // Политика нужна и без библиотеки Tor, чтобы сохранить выбор и дать его выключить.
        TorNetwork.init(this);
        registerPlugin(TorPlugin.class);
        super.onCreate(savedInstanceState);

        // Процесс отрисовки WebView система убивает в фоне, когда ей не хватает
        // памяти. Без обработчика Android закрывал приложение целиком, а после
        // возврата бывал белый экран. Пересоздаём окно: оно поднимет новый
        // WebView и загрузит приложение заново.
        if (getBridge() != null) {
            // Скачанные ролики (/_offline_/<id>/<файл>) — свой ответ с честным
            // Range, остальное — как у Capacitor (plugins/offline/OfflineWebViewClient).
            getBridge().setWebViewClient(new OfflineWebViewClient(getBridge()));
            if (LegacyLandscape.affected(Build.VERSION.SDK_INT, Build.DEVICE, Build.MODEL)) {
                enableLegacyLandscape();
            }
            fullscreen = new FullscreenChromeClient(getBridge(), this::refreshLandscape);
            getBridge().getWebView().setWebChromeClient(fullscreen);
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView view) {
                    // После смены дизайна у документа новый корень, даже если
                    // размеры окна остались прежними.
                    ViewCompat.requestApplyInsets(getWindow().getDecorView());
                    refreshLandscape();
                }

                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    recreate();
                    return true;
                }
            });
        }

        // Edge-to-edge: WebView рисует под status/navigation barами.
        // На targetSdk 35+ это default, но вызываем явно для совместимости с младшими SDK.
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);

        // Прозрачные системные бары — чтобы под ними был виден контент WebView.
        // На API 35+ задаётся темой автоматически, до этого — здесь.
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        // Прокидываем системные insets в WebView как CSS-переменные.
        // env(safe-area-inset-*) у iOS-style WebView отрабатывают сами, у Android-
        // WebView их нужно установить руками: подписываемся на WindowInsets и пишем
        // CSS custom properties в :root через document.documentElement.style.
        // Вместе с вырезом камеры: с targetSdk 35 окно рисуется и под ним, а
        // телефон боком держит вырез сбоку — там, где у панелей отступа нет.
        View root = window.getDecorView();
        // Edge-to-edge can leave the entire WebView behind the IME. Resize its
        // host, so fixed elements and both chat layouts share the visible height.
        View content = findViewById(android.R.id.content);
        content.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) ->
            fitKeyboard(root, content));
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets safe = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            float density = getResources().getDisplayMetrics().density;
            int topPx = Math.round(safe.top / density);
            // Клавиатура закрывает полосу жестов: снизу отступать не от чего.
            // Иначе панель над клавиатурой получала лишний пустой зазор.
            boolean imeVisible = insets.isVisible(WindowInsetsCompat.Type.ime());
            keyboardBottom = imeVisible ? insets.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0;
            fitKeyboard(root, content);
            int bottomPx = imeVisible ? 0 : Math.round(safe.bottom / density);
            int leftPx = Math.round(safe.left / density);
            int rightPx = Math.round(safe.right / density);

            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            if (wv != null) {
                String js = String.format(
                    "if (document.documentElement) {" +
                    "document.documentElement.style.setProperty('--android-inset-top', '%dpx');" +
                    "document.documentElement.style.setProperty('--android-inset-bottom', '%dpx');" +
                    "document.documentElement.style.setProperty('--android-inset-left', '%dpx');" +
                    "document.documentElement.style.setProperty('--android-inset-right', '%dpx');}",
                    topPx, bottomPx, leftPx, rightPx
                );
                wv.evaluateJavascript(js, null);
                reportViewSize(wv);
            }
            return insets;
        });

        // Светлые иконки в статус-баре (тема Dark).
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController ctrl = window.getInsetsController();
            if (ctrl != null) {
                ctrl.setSystemBarsAppearance(
                    0,
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                      | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                );
            }
        }
    }

    private final PostSelectionMenu postSelection = new PostSelectionMenu();

    @Override
    public void onActionModeStarted(ActionMode mode) {
        super.onActionModeStarted(mode);
        if (getBridge() != null) postSelection.started(mode, getBridge().getWebView());
    }

    @Override
    public void onActionModeFinished(ActionMode mode) {
        postSelection.finished(mode);
        super.onActionModeFinished(mode);
    }

    private int keyboardBottom;

    private void fitKeyboard(View root, View content) {
        // Some versions of Android already shrink the content frame. Only
        // subtract the remaining overlap, including after rotation or resume.
        int[] position = new int[2];
        content.getLocationInWindow(position);
        int bottom = position[1] + content.getHeight();
        int overlap = keyboardBottom == 0 ? 0 :
            Math.min(content.getHeight(), Math.max(0, bottom - (root.getHeight() - keyboardBottom)));
        if (content.getPaddingBottom() != overlap) {
            content.setPadding(content.getPaddingLeft(), content.getPaddingTop(),
                content.getPaddingRight(), overlap);
        }
    }

    void enableLegacyLandscape() {
        if (landscape != null) return;
        WebView view = getBridge().getWebView();
        landscape = new LegacyLandscape(getWindow().getDecorView(), () -> reportViewSize(view));
    }

    private void refreshLandscape() {
        if (landscape != null && fullscreen != null) landscape.schedule(fullscreen.drawingView());
    }

    /** Через сколько после поворота смотреть на окно: к этому времени оно уже встало. */
    private static final long AFTER_ROTATION_MS = 400;

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
        if (wv == null) return;
        ViewCompat.requestApplyInsets(getWindow().getDecorView());
        if (fullscreen != null) fullscreen.refresh();
        refreshLandscape();
        wv.postDelayed(() -> {
            if (isDestroyed() || !wv.isAttachedToWindow()) return;
            if (fullscreen != null) fullscreen.refresh();
            // Keep the inexpensive redraw for other old WebViews as well.
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                wv.requestLayout();
                wv.invalidate();
                getWindow().getDecorView().invalidate();
            }
            reportViewSize(wv);
        }, AFTER_ROTATION_MS);
    }

    /**
     * Размеры WebView, видимой его части и окна — в `data-native-view`, откуда
     * их берут «Сведения о приложении»: страница сама не знает, нарисована ли
     * она целиком.
     */
    private void reportViewSize(WebView wv) {
        Rect visible = new Rect();
        wv.getGlobalVisibleRect(visible);
        View decor = getWindow().getDecorView();
        String size = String.format(
            java.util.Locale.ROOT,
            "web %dx%d, visible %dx%d, window %dx%d",
            wv.getWidth(), wv.getHeight(), visible.width(), visible.height(),
            decor.getWidth(), decor.getHeight()
        );
        if (fullscreen != null) size += fullscreen.bounds();
        if (landscape != null) size += landscape.diagnostic();
        wv.evaluateJavascript("if (document.documentElement) document.documentElement.dataset.nativeView='"
            + size + ", viewport '+innerWidth+'x'+innerHeight", null);
    }

    @Override
    public void onDestroy() {
        if (landscape != null) {
            landscape.close();
            landscape = null;
        }
        if (fullscreen != null) fullscreen.exit();
        super.onDestroy();
    }

    @Override
    public void onPause() {
        super.onPause();
        // WebView's Chromium engine pauses HTML5 media when the activity
        // backgrounds. Force-resume it so video/audio keeps playing while
        // our MediaPlaybackService holds the foreground notification.
        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
        if (wv != null) {
            wv.onResume();
        }
    }
}
