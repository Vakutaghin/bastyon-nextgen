package com.bastyon.app.plugins.radio;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.util.Base64;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.hoho.android.usbserial.driver.UsbSerialDriver;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Радио для mesh-сетей на Android — то же, что команды `radio_*` десктопа
 * (модуль mesh-сетей, src-tauri/crates/bastyon-mesh/src/radio): список USB-портов, соединения USB / TCP (только LAN) /
 * Bluetooth LE и события `radio` с байтами. Протоколы Meshtastic и MeshCore —
 * в JS (src/mesh), одинаковые для всех платформ.
 *
 * Пока открыто хоть одно соединение, работает MeshRadioService: без него
 * Android усыпил бы приложение в фоне.
 */
@SuppressLint("MissingPermission")
@CapacitorPlugin(
        name = "MeshRadio",
        permissions = {
                @Permission(
                        strings = {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT},
                        alias = "bluetooth"),
                @Permission(strings = {Manifest.permission.ACCESS_FINE_LOCATION}, alias = "location"),
                @Permission(strings = {Manifest.permission.POST_NOTIFICATIONS}, alias = "notifications")
        })
public class MeshRadioPlugin extends Plugin {
    private static final int MAX_LINKS = 8;
    private static final int MAX_WRITE = 4096;
    private static final int DEFAULT_BAUD = 115_200;

    private boolean destroyed;
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Map<Integer, RadioLink> links = new ConcurrentHashMap<>();
    private final AtomicInteger nextId = new AtomicInteger(1);
    private final MeshUsbPorts ports = new MeshUsbPorts();

    private final RadioLink.Sink sink = new RadioLink.Sink() {
        @Override
        public void data(int link, byte[] bytes) {
            JSObject ev = event(link, "data");
            ev.put("bytes", Base64.encodeToString(bytes, Base64.NO_WRAP));
            notifyListeners("radio", ev);
        }

        @Override
        public void gattValue(int link, String characteristic, byte[] bytes) {
            JSObject ev = event(link, "notify");
            ev.put("characteristic", characteristic);
            ev.put("bytes", Base64.encodeToString(bytes, Base64.NO_WRAP));
            notifyListeners("radio", ev);
        }

        @Override
        public void closed(int link, String reason) {
            if (links.remove(link) == null) return;
            JSObject ev = event(link, "closed");
            ev.put("reason", reason);
            notifyListeners("radio", ev);
            updateService();
        }
    };

    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context ctx, Intent intent) {
            String action = intent.getAction();
            if (MeshUsbPorts.ACTION_USB_PERMISSION.equals(action)) {
                UsbDevice device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
                if (device == null) return;
                ports.result(device, intent, MeshRadioPlugin.this::openSerial);
            } else if (UsbManager.ACTION_USB_DEVICE_DETACHED.equals(action)) {
                UsbDevice device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
                if (device == null) return;
                ports.detached(device);
                for (RadioLink link : links.values()) {
                    if (link instanceof SerialRadioLink
                            && ((SerialRadioLink) link).device.getDeviceName().equals(device.getDeviceName())) {
                        link.lost("device_lost");
                    }
                }
            } else if (BluetoothAdapter.ACTION_STATE_CHANGED.equals(action)) {
                int state = intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.STATE_OFF);
                if (state == BluetoothAdapter.STATE_OFF) {
                    for (RadioLink link : links.values()) {
                        if (link instanceof BleRadioLink) link.lost("ble_off");
                    }
                }
            }
        }
    };

    @Override
    public void load() {
        super.load();
        MeshKeepAlive.load(getContext());
        IntentFilter filter = new IntentFilter();
        filter.addAction(MeshUsbPorts.ACTION_USB_PERMISSION);
        filter.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        filter.addAction(BluetoothAdapter.ACTION_STATE_CHANGED);
        ContextCompat.registerReceiver(getContext(), receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        MeshKeepAlive.resume(getContext());
    }

    @Override
    protected synchronized void handleOnDestroy() {
        destroyed = true;
        ports.destroy();
        // Приложение закрыто: без JS радио некому слушать — отпускаем всё.
        try {
            getContext().unregisterReceiver(receiver);
        } catch (IllegalArgumentException ignored) {
            // не был зарегистрирован
        }
        for (RadioLink link : links.values()) link.close();
        links.clear();
        MeshKeepAlive.release(getContext(), MeshKeepAlive.RADIO);
        executor.shutdown();
        super.handleOnDestroy();
    }

    private static JSObject event(int link, String kind) {
        JSObject ev = new JSObject();
        ev.put("link", link);
        ev.put("kind", kind);
        return ev;
    }

    private static void reject(PluginCall call, Exception e) {
        if (e instanceof RadioException) call.reject(e.getMessage(), ((RadioException) e).code);
        else call.reject("radio_error: " + e.getMessage(), "radio_error");
    }

    private synchronized int register(RadioLink link) throws RadioException {
        if (destroyed || link.isClosed()) {
            link.close();
            throw new RadioException("device_lost", "closed");
        }
        links.put(link.id, link);
        updateService();
        return link.id;
    }

    private int newLinkId() throws RadioException {
        if (links.size() >= MAX_LINKS) throw new RadioException("too_many_links", String.valueOf(MAX_LINKS));
        return nextId.getAndIncrement();
    }

    /** Служба жива, пока есть соединения (или работает узел Reticulum). */
    private synchronized void updateService() {
        if (destroyed) return;
        Context ctx = getContext();
        if (links.isEmpty()) {
            MeshKeepAlive.release(ctx, MeshKeepAlive.RADIO);
            return;
        }
        StringBuilder names = new StringBuilder();
        for (RadioLink link : links.values()) {
            if (names.length() > 0) names.append(", ");
            names.append(link.label);
        }
        MeshKeepAlive.hold(ctx, MeshKeepAlive.RADIO, names.toString());
    }

    // ─── Тексты уведомлений ─────────────────────────────────────────────────

    /** Тексты постоянного уведомления на языке интерфейса. */
    @PluginMethod
    public void setNotice(PluginCall call) {
        MeshKeepAlive.setTexts(getContext(), MeshKeepAlive.RADIO, call.getString("title", "Bastyon"),
                call.getString("text", ""), call.getString("channel", "Mesh"));
        call.resolve();
    }

    @PluginMethod
    public void backgroundService(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (enabled != null && !MeshKeepAlive.setEnabled(getContext(), enabled)) {
            call.reject("mesh_service_save_failed");
            return;
        }
        call.resolve(new JSObject().put("enabled", MeshKeepAlive.enabled()));
    }

    @PluginMethod
    public void notificationStatus(PluginCall call) {
        MeshNotifications.status(getContext(), call);
    }

    @PluginMethod
    public void cancelMessage(PluginCall call) {
        MeshNotifications.cancel(getContext(), call);
    }

    @PluginMethod
    public void showMessage(PluginCall call) {
        MeshNotifications.show(getContext(), call);
    }

    /** Разрешение на уведомления (Android 13+): о сообщениях в фоне. */
    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || getPermissionState("notifications") == PermissionState.GRANTED) {
            notificationStatus(call);
            return;
        }
        requestPermissionForAlias("notifications", call, "afterNotificationsPermission");
    }

    @PermissionCallback
    private void afterNotificationsPermission(PluginCall call) {
        notificationStatus(call);
    }

    // ─── USB ────────────────────────────────────────────────────────────────

    @PluginMethod
    public void serialPorts(PluginCall call) {
        ports.list(getContext(), call);
    }

    @PluginMethod
    public void serialOpen(PluginCall call) {
        ports.request(getContext(), call, this::openSerial);
    }

    private void openSerial(PluginCall call) {
        executor.execute(() -> {
            try {
                String path = call.getString("path");
                int baud = call.getInt("baud", DEFAULT_BAUD);
                if (baud < 1_200 || baud > 3_000_000) baud = DEFAULT_BAUD;
                UsbManager usb = MeshUsbPorts.manager(getContext());
                UsbSerialDriver driver = MeshUsbPorts.findDriver(usb, path);
                if (driver == null) throw new RadioException("port_not_found", path);
                int id = register(SerialRadioLink.open(newLinkId(), usb, driver, baud, sink));
                call.setKeepAlive(false);
                call.resolve(new JSObject().put("link", id));
            } catch (Exception e) {
                call.setKeepAlive(false);
                reject(call, e);
            }
        });
    }

    // ─── TCP ────────────────────────────────────────────────────────────────

    @PluginMethod
    public void tcpOpen(PluginCall call) {
        String host = call.getString("host", "");
        int port = call.getInt("port", 0);
        executor.execute(() -> {
            try {
                int id = register(TcpRadioLink.open(newLinkId(), host, port, sink));
                call.resolve(new JSObject().put("link", id));
            } catch (Exception e) {
                reject(call, e);
            }
        });
    }

    // ─── Общее ──────────────────────────────────────────────────────────────

    private RadioLink link(PluginCall call) throws RadioException {
        Integer id = call.getInt("link");
        RadioLink link = id == null ? null : links.get(id);
        if (link == null) throw new RadioException("link_not_found", String.valueOf(id));
        return link;
    }

    private static byte[] bytes(PluginCall call) throws RadioException {
        String data = call.getString("data", "");
        byte[] bytes;
        try {
            bytes = Base64.decode(data, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            throw new RadioException("write_failed", "bad base64");
        }
        if (bytes.length > MAX_WRITE) throw new RadioException("write_failed", "too large");
        return bytes;
    }

    @PluginMethod
    public void write(PluginCall call) {
        executor.execute(() -> {
            try {
                link(call).write(bytes(call));
                call.resolve();
            } catch (Exception e) {
                reject(call, e);
            }
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        Integer id = call.getInt("link");
        RadioLink link = id == null ? null : links.remove(id);
        if (link != null) {
            updateService();
            executor.execute(() -> {
                link.close();
                call.resolve();
            });
            return;
        }
        call.resolve();
    }

    // ─── Bluetooth LE ───────────────────────────────────────────────────────

    /** Какие разрешения нужны для Bluetooth на этой версии Android. */
    private String bluetoothAlias() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? "bluetooth" : "location";
    }

    private boolean withBluetoothPermission(PluginCall call, String callback) {
        String alias = bluetoothAlias();
        if (getPermissionState(alias) == PermissionState.GRANTED) return true;
        requestPermissionForAlias(alias, call, callback);
        return false;
    }

    private BluetoothAdapter adapter() throws RadioException {
        BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = bm == null ? null : bm.getAdapter();
        if (adapter == null) throw new RadioException("ble_unavailable", "no adapter");
        if (!adapter.isEnabled()) throw new RadioException("ble_off", "");
        return adapter;
    }

    @PluginMethod
    public void bleScan(PluginCall call) {
        if (withBluetoothPermission(call, "afterScanPermission")) scan(call);
    }

    @PermissionCallback
    private void afterScanPermission(PluginCall call) {
        if (getPermissionState(bluetoothAlias()) == PermissionState.GRANTED) scan(call);
        else call.reject("ble_unavailable: permission denied", "ble_unavailable");
    }

    private void scan(PluginCall call) {
        try {
            MeshBleScan.start(adapter(), executor, call);
        } catch (RadioException e) {
            reject(call, e);
        } catch (SecurityException e) {
            call.reject("ble_unavailable: permission denied", "ble_unavailable");
        }
    }

    @PluginMethod
    public void bleConnect(PluginCall call) {
        if (withBluetoothPermission(call, "afterConnectPermission")) connect(call);
    }

    @PermissionCallback
    private void afterConnectPermission(PluginCall call) {
        if (getPermissionState(bluetoothAlias()) == PermissionState.GRANTED) connect(call);
        else call.reject("ble_unavailable: permission denied", "ble_unavailable");
    }

    private void connect(PluginCall call) {
        String address = call.getString("id", "");
        executor.execute(() -> {
            try {
                if (!BluetoothAdapter.checkBluetoothAddress(address)) {
                    throw new RadioException("ble_device_not_found", address);
                }
                BluetoothDevice device = adapter().getRemoteDevice(address);
                int id = register(BleRadioLink.open(newLinkId(), getContext(), device, sink));
                call.resolve(new JSObject().put("link", id));
            } catch (Exception e) {
                reject(call, e);
            }
        });
    }

    private BleRadioLink bleLink(PluginCall call) throws RadioException {
        RadioLink link = link(call);
        if (!(link instanceof BleRadioLink)) throw new RadioException("link_not_found", "not bluetooth");
        return (BleRadioLink) link;
    }

    private static UUID uuid(PluginCall call) throws RadioException {
        String s = call.getString("characteristic", "");
        try {
            // Короткий 16-битный UUID — в базе Bluetooth SIG, как на десктопе.
            if (s.matches("(?i)^(0x)?[0-9a-f]{4}$")) {
                String hex = s.replaceFirst("(?i)^0x", "");
                return UUID.fromString("0000" + hex + "-0000-1000-8000-00805f9b34fb");
            }
            return UUID.fromString(s);
        } catch (IllegalArgumentException e) {
            throw new RadioException("characteristic_not_found", s);
        }
    }

    @PluginMethod
    public void bleSubscribe(PluginCall call) {
        executor.execute(() -> {
            try {
                bleLink(call).subscribe(uuid(call));
                call.resolve();
            } catch (Exception e) {
                reject(call, e);
            }
        });
    }

    @PluginMethod
    public void bleWrite(PluginCall call) {
        executor.execute(() -> {
            try {
                bleLink(call).writeCharacteristic(uuid(call), bytes(call), call.getBoolean("withResponse", true));
                call.resolve();
            } catch (Exception e) {
                reject(call, e);
            }
        });
    }

    @PluginMethod
    public void bleRead(PluginCall call) {
        executor.execute(() -> {
            try {
                byte[] value = bleLink(call).readCharacteristic(uuid(call));
                call.resolve(new JSObject().put("data", Base64.encodeToString(value, Base64.NO_WRAP)));
            } catch (Exception e) {
                reject(call, e);
            }
        });
    }
}
