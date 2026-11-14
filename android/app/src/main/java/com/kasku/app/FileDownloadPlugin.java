package com.kasku.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Menyimpan berkas (base64) ke folder Download publik perangkat.
 * Android 10+ memakai MediaStore; Android 9 ke bawah memakai path langsung
 * dengan izin WRITE_EXTERNAL_STORAGE.
 */
@CapacitorPlugin(
    name = "FileDownload",
    permissions = @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
)
public class FileDownloadPlugin extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        String filename = call.getString("filename");
        String data = call.getString("data");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (filename == null || filename.trim().isEmpty() || data == null || data.isEmpty()) {
            call.reject("filename dan data wajib diisi");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
            && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "storagePermissionCallback");
            return;
        }
        doSave(call, filename, data, mimeType);
    }

    @PermissionCallback
    private void storagePermissionCallback(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) {
            doSave(call, call.getString("filename"), call.getString("data"),
                call.getString("mimeType", "application/octet-stream"));
        } else {
            call.reject("Izin penyimpanan diperlukan untuk menyimpan berkas di folder Download");
        }
    }

    private void doSave(PluginCall call, String filename, String data, String mimeType) {
        String safeName = filename.replaceAll("[\\\\/:*?\"<>|]", "_");
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            Uri uri = writeToDownloads(safeName, bytes, mimeType);
            JSObject result = new JSObject();
            result.put("location", "download");
            result.put("filename", safeName);
            result.put("displayPath", "Download/" + safeName);
            result.put("uri", uri == null ? "" : uri.toString());
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Gagal menyimpan berkas ke folder Download", error);
        }
    }

    private Uri writeToDownloads(String filename, byte[] bytes, String mimeType) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver resolver = getContext().getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) {
                throw new Exception("MediaStore menolak membuat file tujuan");
            }
            try (OutputStream output = resolver.openOutputStream(uri)) {
                if (output == null) {
                    throw new Exception("Tidak dapat membuka file tujuan");
                }
                output.write(bytes);
                output.flush();
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(uri, done, null, null);
            return uri;
        }

        File directory = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!directory.exists() && !directory.mkdirs()) {
            throw new Exception("Folder Download tidak dapat dibuat");
        }
        File file = new File(directory, filename);
        try (FileOutputStream output = new FileOutputStream(file)) {
            output.write(bytes);
        }
        return Uri.fromFile(file);
    }
}
