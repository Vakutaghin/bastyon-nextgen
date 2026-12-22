package com.bastyon.app.plugins.tor;

import android.content.Context;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * Tor, встроенный в APK (src/helpers/tor/tor-bridge.ts). Интерфейс тот же,
 * что у компьютера:
 *
 *   call({ command, args }) → { value } — команда tor_* с JSON аргументов
 *       invoke Tauri; ошибка — текст ошибки Rust ("tor_not_ready: …").
 *   guard() — Tor сейчас включат: WebView больше не ходит напрямую.
 *   событие "event" { event, payload } — tor:state и tor:ws:&lt;id&gt;:*.
 *
 * Чтение политики и явное выключение доступны и без библиотеки Tor.
 */
@CapacitorPlugin(name = "Tor")
public class TorPlugin extends Plugin {
    /** Плагин пересоздаётся вместе с окном, а Tor — один на процесс. */
    private static volatile TorPlugin current;
    @Override
    public void load() {
        super.load();
        current = this;
        if (!TorNetwork.available()) return;
        Context ctx = getContext();
        File root = new File(ctx.getFilesDir(), "tor");
        TorNative.init(
                root.getAbsolutePath(),
                ctx.getApplicationInfo().nativeLibraryDir,
                readAsset(ctx, "tor/pt_config.json"),
                TorPlugin::deliver);
    }

    @Override
    protected void handleOnDestroy() {
        if (current == this) current = null;
        super.handleOnDestroy();
    }

    @PluginMethod
    public void policy(PluginCall call) {
        JSObject policy = new JSObject();
        policy.put("epoch", TorNetwork.epoch());
        policy.put("available", TorNetwork.available());
        policy.put("wanted", TorNetwork.wanted());
        policy.put("storageError", TorNetwork.storageError());
        call.resolve(policy);
    }

    @PluginMethod
    public void guard(PluginCall call) {
        TorNetwork.select(true, false, error -> complete(call, new JSObject(), error));
    }

    /** Чистый старт. Стереть сохранённое включение может только tor_stop. */
    @PluginMethod
    public void direct(PluginCall call) {
        TorNetwork.select(false, false, error -> complete(call, new JSObject(), error));
    }

    private static void complete(PluginCall call, JSObject result, String error) {
        if (error != null) call.reject(error);
        else call.resolve(result);
    }

    @PluginMethod
    public void call(PluginCall call) {
        String command = call.getString("command", "");
        JSObject args = call.getObject("args", new JSObject());
        boolean disable = "tor_stop".equals(command) && !args.optBoolean("restart", false);
        if (!TorNetwork.available()) {
            if (disable) TorNetwork.select(false, true, error -> complete(call, new JSObject(), error));
            else call.reject("tor_unavailable");
            return;
        }
        if ("tor_start".equals(command) && !TorNetwork.guarded()) {
            call.reject(TorWindow.ERROR);
            return;
        }
        if ("tor_stop".equals(command)) TorNetwork.stopping();
        TorNative.call(command, args.toString(), (result, error) -> {
            if (error != null) {
                call.reject(error);
                return;
            }
            try {
                JSObject ret = new JSObject();
                Object value = parse(result);
                ret.put("value", value);
                if (disable) {
                    TorNetwork.select(false, true, problem -> complete(call, ret, problem));
                } else if (value instanceof JSONObject && "ready".equals(((JSONObject) value).optString("status"))) {
                    confirm((JSONObject) value, () -> call.resolve(ret), call::reject);
                } else {
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject(e.toString());
            }
        });
    }

    private static void confirm(JSONObject snap, Runnable ready, TorWindow.Reply failure) {
        TorNetwork.whenReady(snap.optInt("http_tunnel_port", 0), error -> {
            if (error != null) {
                failure.finish(error);
                return;
            }
            try {
                snap.put("webview_ready", true);
            } catch (Exception e) {
                failure.finish(TorWindow.ERROR);
                return;
            }
            ready.run();
        });
    }

    private static void deliver(String name, String json) {
        Object payload;
        try {
            payload = parse(json);
        } catch (Exception e) {
            return;
        }
        if ("tor:state".equals(name) && payload instanceof JSONObject) {
            JSONObject snap = (JSONObject) payload;
            String status = snap.optString("status", "off");
            if (!TorNetwork.onState(status, snap.optInt("http_tunnel_port", 0),
                    snap.optLong("revision", 0))) return;
            if ("ready".equals(status)) {
                confirm(snap, () -> emit(name, snap), error -> {
                    if (TorWindow.CANCELLED.equals(error)) return;
                    try {
                        snap.put("status", "failed");
                        snap.put("message", TorWindow.ERROR);
                        emit(name, snap);
                    } catch (Exception ignored) {}
                });
                return;
            }
        }
        emit(name, payload);
    }

    private static void emit(String name, Object payload) {
        TorPlugin plugin = current;
        if (plugin == null) return;
        JSObject event = new JSObject();
        event.put("event", name);
        event.put("payload", payload);
        plugin.notifyListeners("event", event);
    }

    private static Object parse(String json) throws Exception {
        if (json == null) return JSONObject.NULL;
        return new JSONTokener(json).nextValue();
    }

    private static String readAsset(Context ctx, String name) {
        try (InputStream in = ctx.getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }
}
