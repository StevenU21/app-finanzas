import { Capacitor, registerPlugin } from '@capacitor/core';

export interface BiometricAuthResult {
  readonly verified: boolean;
  readonly reason?: 'cancelled' | 'unavailable' | 'error';
}

interface BiometricAuthNativePlugin {
  isAvailable(): Promise<{ available: boolean }>;
  authenticate(options: {
    title?: string;
    subtitle?: string;
    negativeButtonText?: string;
  }): Promise<BiometricAuthResult>;
}

const BiometricAuth = registerPlugin<BiometricAuthNativePlugin>('BiometricAuth');

export async function isBiometricAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return false;
  }
  try {
    const result = await BiometricAuth.isAvailable();
    return result.available === true;
  } catch {
    return false;
  }
}

export async function authenticateWithBiometrics(options?: {
  readonly title?: string;
  readonly subtitle?: string;
  readonly negativeButtonText?: string;
}): Promise<BiometricAuthResult> {
  if (!Capacitor.isNativePlatform()) {
    return { verified: false, reason: 'unavailable' };
  }
  try {
    return await BiometricAuth.authenticate({
      title: options?.title ?? 'Desbloquear FinanzaMeta',
      subtitle: options?.subtitle ?? 'Confirma tu identidad para ver tus finanzas',
      negativeButtonText: options?.negativeButtonText ?? 'Usar PIN',
    });
  } catch {
    return { verified: false, reason: 'error' };
  }
}
