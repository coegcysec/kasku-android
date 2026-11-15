package com.kasku.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.security.KeyStore;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Diagnosa penyimpanan lokal KasKu + pemulihan aman.
 *
 * Penyimpanan KasKu memakai SQLCipher (database terenkripsi) dan secret-nya
 * disimpan di EncryptedSharedPreferences. Kuncinya dibuat di Android Keystore
 * milik aplikasi. Saat aplikasi di-uninstall, key Keystore ikut terhapus,
 * sementara file database/preferensi bisa tetap ada (mis. dipulihkan dari
 * backup atau disalin manual). Akibatnya secret tidak bisa dibaca lagi dan
 * plugin SQLite gagal inisialisasi.
 *
 * Plugin ini:
 * - melaporkan diagnosis lengkap (error asli + nama + stack) ke logcat dan JS;
 * - mencadangkan file lama ke `*.corrupt-<timestamp>` sebelum storage
 *   baru dibuat, sehingga data lama tidak hilang diam-diam.
 */
@CapacitorPlugin(name = "StorageRecovery")
public class StorageRecoveryPlugin extends Plugin {

    private static final String TAG = "StorageInit";
    private static final String DATABASE_NAME = "kaskuSQLite.db";
    private static final String PREFS_NAME = "sqlite_encrypted_shared_prefs";
    // Alias master key milik androidx.security (EncryptedSharedPreferences).
    private static final String MASTER_KEY_ALIAS = "__androidx_security_crypto_encrypted_prefs_master_key__";
    private static final String PLAIN_HEADER = "SQLite format 3";

    @PluginMethod
    public void diagnose(PluginCall call) {
        JSObject result = new JSObject();
        Context context = getContext();
        try {
            boolean masterKeyPresent = hasMasterKey(context);
            boolean prefsExists = prefsFile(context).exists();
            boolean prefsReadable = false;
            boolean secretPresent = false;
            String errorName = "";
            String errorMessage = "";
            String errorStack = "";

            try {
                MasterKey masterKey = new MasterKey.Builder(context)
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();
                SharedPreferences preferences = EncryptedSharedPreferences.create(
                    context,
                    PREFS_NAME,
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
                );
                String secret = preferences.getString("secret", "");
                prefsReadable = true;
                secretPresent = secret != null && !secret.isEmpty();
            } catch (Exception error) {
                errorName = error.getClass().getName();
                errorMessage = String.valueOf(error.getMessage());
                errorStack = stackToString(error);
                Log.e(TAG, "gagal membaca secret terenkripsi (masterKeyPresent=" + masterKeyPresent + ")", error);
            }

            File database = context.getDatabasePath(DATABASE_NAME);
            boolean databaseExists = database.exists();
            long databaseSize = databaseExists ? database.length() : 0L;
            boolean databaseEncrypted = databaseExists && isEncryptedDatabase(database);

            String code;
            if (databaseExists && databaseEncrypted && (!masterKeyPresent || !prefsReadable)) {
                code = "STORAGE-KEY-LOST";
            } else if (databaseExists && !databaseEncrypted) {
                code = "STORAGE-DB-UNENCRYPTED";
            } else if (!databaseExists) {
                code = "STORAGE-DB-MISSING";
            } else if (!prefsReadable) {
                code = "STORAGE-SECRET-UNREADABLE";
            } else {
                code = "STORAGE-UNKNOWN";
            }

            result.put("code", code);
            result.put("masterKeyPresent", masterKeyPresent);
            result.put("prefsExists", prefsExists);
            result.put("prefsReadable", prefsReadable);
            result.put("secretPresent", secretPresent);
            result.put("databaseExists", databaseExists);
            result.put("databaseSize", databaseSize);
            result.put("databaseEncrypted", databaseEncrypted);
            result.put("errorName", errorName);
            result.put("errorMessage", errorMessage);
            result.put("errorStack", errorStack);
            Log.i(TAG, "diagnosa storage: code=" + code
                + " masterKey=" + masterKeyPresent
                + " prefsReadable=" + prefsReadable
                + " dbExists=" + databaseExists
                + " dbSize=" + databaseSize
                + " dbEncrypted=" + databaseEncrypted);
            call.resolve(result);
        } catch (Exception error) {
            Log.e(TAG, "diagnosa storage gagal dijalankan", error);
            JSObject failure = new JSObject();
            failure.put("code", "STORAGE-DIAGNOSE-FAILED");
            failure.put("errorName", error.getClass().getName());
            failure.put("errorMessage", String.valueOf(error.getMessage()));
            failure.put("errorStack", stackToString(error));
            call.resolve(failure);
        }
    }

    /**
     * Mencadangkan file database + preferensi terenkripsi ke `*.corrupt-<timestamp>`
     * (salin ke file sementara lalu rename, supaya tidak ada salinan setengah jadi),
     * baru menghapus aslinya agar storage baru dapat dibuat.
     */
    @PluginMethod
    public void resetStorage(PluginCall call) {
        Context context = getContext();
        String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date());
        JSArray backups = new JSArray();
        try {
            File database = context.getDatabasePath(DATABASE_NAME);
            File prefs = prefsFile(context);
            File[] sources = new File[] {
                database,
                new File(database.getAbsolutePath() + "-wal"),
                new File(database.getAbsolutePath() + "-shm"),
                prefs
            };
            for (File source : sources) {
                if (!source.exists()) continue;
                File backup = new File(source.getParentFile(), source.getName() + ".corrupt-" + stamp);
                if (!copyWithRename(source, backup)) {
                    call.reject("Gagal mencadangkan " + source.getName() + ". Data lama tidak dihapus.");
                    return;
                }
                if (!source.delete()) {
                    call.reject("Gagal menghapus " + source.getName() + " setelah dicadangkan.");
                    return;
                }
                backups.put(backup.getAbsolutePath());
                Log.i(TAG, "data lama dicadangkan: " + backup.getAbsolutePath());
            }
            JSObject result = new JSObject();
            result.put("backups", backups);
            result.put("timestamp", stamp);
            call.resolve(result);
        } catch (Exception error) {
            Log.e(TAG, "reset storage gagal", error);
            call.reject("Gagal menyiapkan storage baru: " + String.valueOf(error.getMessage()));
        }
    }

    /**
     * Log diagnosis singkat saat activity dibuat, supaya error asli terlihat di
     * logcat bahkan sebelum JavaScript app sempat berjalan.
     */
    public static void logStartupDiagnosis(Context context) {
        try {
            boolean masterKeyPresent = hasMasterKey(context);
            File prefs = prefsFile(context);
            File database = context.getDatabasePath(DATABASE_NAME);
            Log.i(TAG, "startup: masterKey=" + masterKeyPresent
                + " prefsExists=" + prefs.exists()
                + " dbExists=" + database.exists()
                + " dbSize=" + (database.exists() ? database.length() : 0L)
                + " dbEncrypted=" + (database.exists() && isEncryptedDatabase(database)));
        } catch (Exception error) {
            Log.e(TAG, "startup diagnosis gagal", error);
        }
    }

    private static File prefsFile(Context context) {
        return new File(new File(context.getApplicationInfo().dataDir, "shared_prefs"), PREFS_NAME + ".xml");
    }

    private static boolean hasMasterKey(Context context) {
        try {
            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            return keyStore.containsAlias(MASTER_KEY_ALIAS);
        } catch (Exception error) {
            Log.e(TAG, "gagal memeriksa master key Android Keystore", error);
            return false;
        }
    }

    private static boolean isEncryptedDatabase(File file) {
        try (FileInputStream stream = new FileInputStream(file)) {
            byte[] header = new byte[PLAIN_HEADER.length()];
            int read = stream.read(header);
            if (read < header.length) return true;
            String text = new String(header, "UTF-8");
            return !PLAIN_HEADER.equals(text);
        } catch (Exception error) {
            Log.e(TAG, "gagal memeriksa header database", error);
            return true;
        }
    }

    /** Salin ke file sementara lalu rename (penulisan atomik) dan verifikasi ukurannya. */
    private boolean copyWithRename(File source, File backup) throws IOException {
        File temporary = new File(backup.getAbsolutePath() + ".tmp");
        try (FileInputStream input = new FileInputStream(source);
             FileOutputStream output = new FileOutputStream(temporary)) {
            byte[] buffer = new byte[8192];
            int length;
            while ((length = input.read(buffer)) > 0) {
                output.write(buffer, 0, length);
            }
            output.getFD().sync();
        }
        if (temporary.length() != source.length()) {
            temporary.delete();
            return false;
        }
        if (backup.exists() && !backup.delete()) {
            temporary.delete();
            return false;
        }
        if (!temporary.renameTo(backup)) {
            temporary.delete();
            return false;
        }
        return backup.length() == source.length();
    }

    private String stackToString(Throwable error) {
        java.io.StringWriter writer = new java.io.StringWriter();
        error.printStackTrace(new java.io.PrintWriter(writer));
        return writer.toString();
    }
}
