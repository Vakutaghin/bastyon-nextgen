package com.bastyon.app.plugins.radio;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.os.ParcelUuid;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;

import org.json.JSONArray;
import org.json.JSONException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;

@SuppressLint("MissingPermission")
final class MeshBleScan {
    private MeshBleScan() {}

    static void start(BluetoothAdapter adapter, Executor executor, PluginCall call) throws RadioException {
        int timeoutMs = Math.max(1_000, Math.min(call.getInt("timeoutMs", 4_000), 30_000));
        List<ScanFilter> filters = new ArrayList<>();
        try {
            JSONArray services = call.getArray("services", new JSArray());
            for (int i = 0; i < services.length(); i++) {
                filters.add(new ScanFilter.Builder()
                        .setServiceUuid(ParcelUuid.fromString(services.getString(i)))
                        .build());
            }
        } catch (JSONException | IllegalArgumentException e) {
            call.reject("scan_failed: bad service uuid", "scan_failed");
            return;
        }
        BluetoothLeScanner scanner = adapter.getBluetoothLeScanner();
        if (scanner == null) throw new RadioException("ble_off", "");
        boolean all = filters.isEmpty();
        Map<String, JSObject> found = new LinkedHashMap<>();
        AtomicBoolean done = new AtomicBoolean(false);
        ScanCallback cb = new ScanCallback() {
            @Override
            public void onScanResult(int type, ScanResult r) {
                BluetoothDevice d = r.getDevice();
                String name = r.getScanRecord() != null ? r.getScanRecord().getDeviceName() : null;
                try {
                    if (name == null) name = d.getName();
                } catch (SecurityException denied) {
                    if (done.compareAndSet(false, true)) call.reject("ble_unavailable", "ble_unavailable");
                    return;
                }
                // «Все устройства» — только с именем: безымянный шум не нужен.
                if (all && name == null) return;
                JSObject o = new JSObject();
                o.put("id", d.getAddress());
                o.put("name", name);
                o.put("rssi", r.getRssi());
                JSArray uuids = new JSArray();
                if (r.getScanRecord() != null && r.getScanRecord().getServiceUuids() != null) {
                    for (ParcelUuid u : r.getScanRecord().getServiceUuids()) {
                        uuids.put(u.getUuid().toString().toLowerCase(Locale.ROOT));
                    }
                }
                o.put("services", uuids);
                synchronized (found) {
                    found.put(d.getAddress(), o);
                }
            }

            @Override
            public void onScanFailed(int errorCode) {
                if (done.compareAndSet(false, true)) call.reject("scan_failed: " + errorCode, "scan_failed");
            }
        };
        ScanSettings settings = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
        scanner.startScan(all ? null : filters, settings, cb);
        executor.execute(() -> {
            try {
                Thread.sleep(timeoutMs);
            } catch (InterruptedException ignored) {
                // закрываемся
            }
            try {
                scanner.stopScan(cb);
            } catch (RuntimeException ignored) {
                // адаптер выключили во время поиска
            }
            if (!done.compareAndSet(false, true)) return;
            JSArray devices = new JSArray();
            synchronized (found) {
                for (JSObject o : found.values()) devices.put(o);
            }
            call.resolve(new JSObject().put("devices", devices));
        });
    }
}
