package com.finanzameta.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final String CAPACITOR_PREFS_GROUP = "CapacitorStorage";
    private static final String PREFERENCES_KEY_V1 = "finanzameta_preferences_v1";
    private static final String LEGACY_UNIFIED_KEY_V4 = "finanzameta_mobile_v4";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BiometricAuthPlugin.class);
        super.onCreate(savedInstanceState);
        // Apply persisted theme colors immediately after Capacitor plugins initialize
        // to prevent a bright white flash before the WebView renders its first frame.
        applyInitialThemeChrome();
    }

    private boolean isPersistedThemeDark() {
        SharedPreferences prefs = getSharedPreferences(CAPACITOR_PREFS_GROUP, Context.MODE_PRIVATE);
        String raw = prefs.getString(PREFERENCES_KEY_V1, null);
        if (raw == null || raw.isEmpty()) {
            raw = prefs.getString(LEGACY_UNIFIED_KEY_V4, null);
        }
        if (raw == null || raw.isEmpty()) {
            return false;
        }
        try {
            JSONObject json = new JSONObject(raw);
            return "dark".equals(json.optString("theme", ""));
        } catch (Exception ignored) {
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private void applyInitialThemeChrome() {
        boolean isDark = isPersistedThemeDark();
        int bgColor = Color.parseColor(isDark ? "#111310" : "#f6f5f0");
        int statusBarColor = Color.parseColor(isDark ? "#181b17" : "#ffffff");

        Window window = getWindow();
        View decorView = window.getDecorView();
        decorView.setBackgroundColor(bgColor);

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(bgColor);
        }

        window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS);
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(statusBarColor);
        WindowCompat.getInsetsController(window, decorView).setAppearanceLightStatusBars(!isDark);
    }
}
