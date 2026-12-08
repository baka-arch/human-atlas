package com.drriya.bhmsatlas;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import androidx.activity.BackEventCompat;
import androidx.activity.ComponentActivity;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.SystemBarStyle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.regex.Pattern;

/**
 * Native presentation and predictive Back for the shared web application.
 *
 * Back: the web layer reports whether it has something to dismiss. While it does, this
 * callback is enabled and forwards the predictive gesture (start, progress, cancel, invoke)
 * so the surface that will close can preview it. With nothing to dismiss and no WebView
 * history the callback is disabled, so Android plays its own back-to-home animation and
 * moves the task to the background. The Capacitor App plugin's Back handler is disabled in
 * capacitor.config.json so exactly one callback owns the gesture.
 *
 * Appearance: edge-to-edge on every API level with transparent bars, icon contrast and
 * window/WebView background matched to the app's Day or Night theme (not the system theme).
 */
@CapacitorPlugin(name = "AtlasNativeUi")
public class AtlasNativeUiPlugin extends Plugin {
    private static final Pattern COLOR = Pattern.compile("^#[0-9a-fA-F]{6}$");
    private OnBackPressedCallback callback;
    private boolean webWantsBack = false;
    private boolean dark = false;
    private int background = Color.parseColor("#f6f7f8");
    private float lastProgress = -1f;

    @Override
    public void load() {
        dark = (getActivity().getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        if (dark) background = Color.parseColor("#0e1317");
        callback = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackStarted(BackEventCompat event) {
                lastProgress = event.getProgress();
                notifyListeners("backStarted", progress(event), false);
            }

            @Override
            public void handleOnBackProgressed(BackEventCompat event) {
                // Forward at most one event per 1% of progress to keep the bridge quiet at 120Hz+.
                if (Math.abs(event.getProgress() - lastProgress) < 0.01f && event.getProgress() < 1f) return;
                lastProgress = event.getProgress();
                notifyListeners("backProgressed", progress(event), false);
            }

            @Override
            public void handleOnBackCancelled() {
                lastProgress = -1f;
                notifyListeners("backCancelled", new JSObject(), false);
            }

            @Override
            public void handleOnBackPressed() {
                lastProgress = -1f;
                JSObject data = new JSObject();
                data.put("canGoBack", getBridge().getWebView().canGoBack());
                notifyListeners("backInvoked", data, true);
            }
        };
        getActivity().getOnBackPressedDispatcher().addCallback(getActivity(), callback);
        getBridge().executeOnMainThread(() -> {
            applyAppearance();
            syncBack();
        });
    }

    private static JSObject progress(BackEventCompat event) {
        JSObject data = new JSObject();
        data.put("progress", event.getProgress());
        data.put("edge", event.getSwipeEdge() == BackEventCompat.EDGE_RIGHT ? "right" : event.getSwipeEdge() == BackEventCompat.EDGE_LEFT ? "left" : "none");
        return data;
    }

    private void syncBack() {
        if (callback == null) return;
        boolean history = getBridge().getWebView() != null && getBridge().getWebView().canGoBack();
        callback.setEnabled(webWantsBack || history);
    }

    /** The web layer has (true) or no longer has (false) a surface or state that Back dismisses. */
    @PluginMethod
    public void setBackEnabled(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (enabled == null) {
            call.reject("enabled is required");
            return;
        }
        getBridge().executeOnMainThread(() -> {
            webWantsBack = enabled;
            syncBack();
            call.resolve();
        });
    }

    /** Match the system bars and window background to the app theme. */
    @PluginMethod
    public void setAppearance(PluginCall call) {
        Boolean isDark = call.getBoolean("dark");
        String color = call.getString("background", "");
        if (isDark == null || color == null || !COLOR.matcher(color).matches()) {
            call.reject("dark and a #rrggbb background are required");
            return;
        }
        getBridge().executeOnMainThread(() -> {
            dark = isDark;
            background = Color.parseColor(color);
            applyAppearance();
            call.resolve();
        });
    }

    private void applyAppearance() {
        ComponentActivity activity = getActivity();
        if (activity == null || activity.isFinishing()) return;
        // Transparent bars in both styles; no contrast scrim on three-button navigation, the
        // page paints its own surfaces behind the bars. Also selects the cutout mode that lets
        // content reach the display cutout in landscape (no black letterbox band).
        SystemBarStyle style = dark ? SystemBarStyle.dark(Color.TRANSPARENT) : SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT);
        EdgeToEdge.enable(activity, style, style);
        Window window = activity.getWindow();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(!dark);
        controller.setAppearanceLightNavigationBars(!dark);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.setNavigationBarContrastEnforced(false);
        // Visible behind the bars where the WebView is inset (WebView < 140) and while the IME resizes it.
        window.getDecorView().setBackgroundColor(background);
        if (getBridge().getWebView() != null) getBridge().getWebView().setBackgroundColor(background);
    }

    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        // Rotation and uiMode changes make the SystemBars plugin restore the theme's window
        // background; re-apply after every plugin has handled the change.
        View decor = getActivity().getWindow().getDecorView();
        decor.post(this::applyAppearance);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        syncBack();
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        lastProgress = -1f;
    }
}
