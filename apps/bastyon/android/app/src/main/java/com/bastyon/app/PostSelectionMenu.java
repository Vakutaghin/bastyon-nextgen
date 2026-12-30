package com.bastyon.app;

import android.view.ActionMode;
import android.view.Menu;
import android.webkit.WebView;

import org.json.JSONException;
import org.json.JSONTokener;

/** Extend WebView's floating text toolbar without replacing system actions. */
final class PostSelectionMenu {
    private ActionMode active;

    void started(ActionMode mode, WebView web) {
        if (mode.getType() != ActionMode.TYPE_FLOATING || web == null || !web.hasFocus()) return;
        active = mode;
        web.evaluateJavascript("window.bastyonSelectToEnd && window.bastyonSelectToEnd(false)", json -> {
            if (active != mode || json == null) return;
            try {
                Object label = new JSONTokener(json).nextValue();
                if (!(label instanceof String) || ((String) label).isEmpty()) return;
                mode.getMenu().add(Menu.NONE, Menu.NONE, 0, (String) label)
                    .setOnMenuItemClickListener(item -> {
                        if (active == mode) {
                            web.evaluateJavascript(
                                "window.bastyonSelectToEnd && window.bastyonSelectToEnd(true)", null);
                        }
                        return true;
                    });
                mode.invalidateContentRect();
            } catch (JSONException ignored) {
                // The page was replaced before WebView returned a label.
            }
        });
    }

    void finished(ActionMode mode) {
        if (active == mode) active = null;
    }
}
