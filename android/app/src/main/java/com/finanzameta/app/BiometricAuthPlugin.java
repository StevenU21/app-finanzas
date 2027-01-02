package com.finanzameta.app;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "BiometricAuth")
public class BiometricAuthPlugin extends Plugin {
    private static final int ALLOWED_AUTHENTICATORS =
        BiometricManager.Authenticators.BIOMETRIC_STRONG |
        BiometricManager.Authenticators.BIOMETRIC_WEAK;

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject result = new JSObject();
        if (getContext() == null) {
            result.put("available", false);
            call.resolve(result);
            return;
        }
        BiometricManager manager = BiometricManager.from(getContext());
        int status = manager.canAuthenticate(ALLOWED_AUTHENTICATORS);
        result.put("available", status == BiometricManager.BIOMETRIC_SUCCESS);
        call.resolve(result);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        if (!(getActivity() instanceof FragmentActivity)) {
            JSObject result = new JSObject();
            result.put("verified", false);
            result.put("reason", "unavailable");
            call.resolve(result);
            return;
        }

        final FragmentActivity activity = (FragmentActivity) getActivity();
        final String title = call.getString("title", "Desbloquear FinanzaMeta");
        final String subtitle = call.getString("subtitle", "Confirma tu identidad para continuar");
        final String negativeButtonText = call.getString("negativeButtonText", "Usar PIN");
        final AtomicBoolean resolved = new AtomicBoolean(false);

        activity.runOnUiThread(() -> {
            BiometricManager manager = BiometricManager.from(activity);
            if (manager.canAuthenticate(ALLOWED_AUTHENTICATORS) != BiometricManager.BIOMETRIC_SUCCESS) {
                if (resolved.compareAndSet(false, true)) {
                    JSObject result = new JSObject();
                    result.put("verified", false);
                    result.put("reason", "unavailable");
                    call.resolve(result);
                }
                return;
            }

            Executor executor = ContextCompat.getMainExecutor(activity);
            BiometricPrompt prompt = new BiometricPrompt(
                activity,
                executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult authResult) {
                        if (resolved.compareAndSet(false, true)) {
                            JSObject result = new JSObject();
                            result.put("verified", true);
                            call.resolve(result);
                        }
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        if (resolved.compareAndSet(false, true)) {
                            JSObject result = new JSObject();
                            result.put("verified", false);
                            boolean cancelled =
                                errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
                                errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
                                errorCode == BiometricPrompt.ERROR_CANCELED;
                            result.put("reason", cancelled ? "cancelled" : "error");
                            call.resolve(result);
                        }
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        // BiometricPrompt handles retries natively; wait for terminal callback.
                    }
                }
            );

            BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle(subtitle)
                .setNegativeButtonText(negativeButtonText)
                .setAllowedAuthenticators(ALLOWED_AUTHENTICATORS)
                .build();

            try {
                prompt.authenticate(promptInfo);
            } catch (Exception ignored) {
                if (resolved.compareAndSet(false, true)) {
                    JSObject result = new JSObject();
                    result.put("verified", false);
                    result.put("reason", "error");
                    call.resolve(result);
                }
            }
        });
    }
}
