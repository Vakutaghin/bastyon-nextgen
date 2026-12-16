package com.bastyon.app.plugins.radio;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbManager;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.hoho.android.usbserial.driver.UsbSerialDriver;
import com.hoho.android.usbserial.driver.UsbSerialProber;

import java.util.HashMap;
import java.util.Map;
import java.util.function.Consumer;

/** One pending permission request per physical USB port. */
final class MeshUsbPorts {
    static final String ACTION_USB_PERMISSION = "com.bastyon.app.MESH_USB_PERMISSION";
    private final Map<String, PluginCall> usbPending = new HashMap<>();

    private void reject(String path, String error) {
        PluginCall call = usbPending.remove(path);
        if (call == null) return;
        call.setKeepAlive(false);
        call.reject(error, error);
    }

    synchronized void detached(UsbDevice device) {
        reject(device.getDeviceName(), "device_lost");
    }

    synchronized void destroy() {
        for (String path : usbPending.keySet().toArray(new String[0])) reject(path, "cancelled");
    }

    synchronized void result(UsbDevice device, Intent intent, Consumer<PluginCall> openSerial) {
        String path = device.getDeviceName();
        if (!intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)) {
            reject(path, "port_permission");
            return;
        }
        PluginCall call = usbPending.remove(path);
        if (call != null) openSerial.accept(call);
    }

    static UsbManager manager(Context ctx) {
        return (UsbManager) ctx.getSystemService(Context.USB_SERVICE);
    }

    private static String safe(ThrowingSupplier s) {
        try {
            return s.get();
        } catch (RuntimeException e) {
            return null; // имя платы доступно только после разрешения на устройство
        }
    }

    private interface ThrowingSupplier {
        String get();
    }

    void list(Context ctx, PluginCall call) {
        UsbManager usb = manager(ctx);
        if (usb == null) {
            call.resolve(new JSObject().put("ports", new JSArray()));
            return;
        }
        JSArray ports = new JSArray();
        for (UsbSerialDriver driver : UsbSerialProber.getDefaultProber().findAllDrivers(usb)) {
            UsbDevice d = driver.getDevice();
            JSObject p = new JSObject();
            p.put("path", d.getDeviceName());
            p.put("kind", "usb");
            p.put("vid", d.getVendorId());
            p.put("pid", d.getProductId());
            p.put("manufacturer", safe(d::getManufacturerName));
            p.put("product", safe(d::getProductName));
            p.put("serialNumber", usb.hasPermission(d) ? safe(d::getSerialNumber) : null);
            ports.put(p);
        }
        call.resolve(new JSObject().put("ports", ports));
    }

    synchronized void request(Context ctx, PluginCall call, Consumer<PluginCall> openSerial) {
        String path = call.getString("path");
        UsbManager usb = manager(ctx);
        UsbSerialDriver driver = usb == null ? null : findDriver(usb, path);
        if (driver == null) {
            call.reject("port_not_found: " + path, "port_not_found");
            return;
        }
        if (usb.hasPermission(driver.getDevice())) {
            openSerial.accept(call);
            return;
        }
        // Разрешение даёт пользователь в системном окне; ответ — в receiver.
        call.setKeepAlive(true);
        if (usbPending.putIfAbsent(path, call) != null) {
            call.setKeepAlive(false);
            call.reject("port_busy", "port_busy");
            return;
        }
        Intent intent = new Intent(ACTION_USB_PERMISSION).setPackage(ctx.getPackageName());
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0;
        try {
            usb.requestPermission(driver.getDevice(), PendingIntent.getBroadcast(ctx, driver.getDevice().getDeviceId(), intent, flags));
        } catch (RuntimeException denied) {
            reject(path, "port_permission");
        }
    }

    static UsbSerialDriver findDriver(UsbManager usb, String path) {
        if (usb == null || path == null) return null;
        for (UsbSerialDriver d : UsbSerialProber.getDefaultProber().findAllDrivers(usb)) {
            if (path.equals(d.getDevice().getDeviceName())) return d;
        }
        return null;
    }
}
