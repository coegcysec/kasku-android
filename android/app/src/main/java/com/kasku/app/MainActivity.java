package com.kasku.app;

import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;

import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // Mirror preferensi tema yang ditulis aplikasi lewat plugin Preferences.
    private static final String THEME_PREFS_GROUP = "CapacitorStorage";
    private static final String THEME_PREFS_KEY = "kasku.theme.native.v1";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FileDownloadPlugin.class);
        registerPlugin(StorageRecoveryPlugin.class);
        registerPlugin(NfcDiagnosticPlugin.class);
        // Tema harus diketahui sebelum window digambar: splash/window background
        // dan system bar mengikuti pilihan user, bukan default terang.
        boolean darkTheme = resolveAppThemeIsDark();
        applyLaunchTheme(darkTheme);
        super.onCreate(savedInstanceState);
        // Diagnosa storage dicatat lebih awal supaya error asli (nama + stack)
        // tersedia di logcat walaupun WebView belum sempat memuat app.
        StorageRecoveryPlugin.logStartupDiagnosis(this);
        disableWebViewAutofill();
        applySystemBars(darkTheme);
    }

    private String readThemePreference() {
        try {
            SharedPreferences preferences = getSharedPreferences(THEME_PREFS_GROUP, MODE_PRIVATE);
            return preferences.getString(THEME_PREFS_KEY, null);
        } catch (Exception error) {
            return null;
        }
    }

    private boolean isSystemDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;
    }

    private boolean resolveAppThemeIsDark() {
        String preference = readThemePreference();
        if ("dark".equals(preference)) return true;
        if ("light".equals(preference)) return false;
        return isSystemDark();
    }

    private void applyLaunchTheme(boolean darkTheme) {
        try {
            if (darkTheme != isSystemDark()) {
                setTheme(darkTheme
                    ? R.style.AppTheme_NoActionBarLaunchDark
                    : R.style.AppTheme_NoActionBarLaunchLight);
            }
        } catch (Exception error) {
            // Tema bawaan (night mode sistem) tetap dipakai bila gagal.
        }
    }

    private void applySystemBars(boolean darkTheme) {
        int color = ContextCompat.getColor(this, darkTheme
            ? R.color.kasku_window_background_dark
            : R.color.kasku_window_background_light);
        try {
            getWindow().setStatusBarColor(color);
            getWindow().setNavigationBarColor(color);
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
                getWindow(),
                getWindow().getDecorView()
            );
            // Ikon terang pada bar gelap, ikon gelap pada bar terang.
            controller.setAppearanceLightStatusBars(!darkTheme);
        } catch (Exception error) {
            // System bar tetap memakai warna tema bila API tidak tersedia.
        }
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) webView.setBackgroundColor(color);
    }

    // Android Autofill pada WebView kadang menggambar highlight (mis. border kuning)
    // pada kolom input. Matikan agar tampilan form konsisten dengan desain aplikasi.
    private void disableWebViewAutofill() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        webView.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    }
}
