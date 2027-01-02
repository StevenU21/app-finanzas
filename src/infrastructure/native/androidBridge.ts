import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { ThemeMode } from '../../domain/shared/enums';

export interface AndroidBridgeHandlers {
  readonly handleBackButton: () => boolean;
  readonly onAppStateChange?: (isActive: boolean) => void;
}

export async function syncAndroidStatusBarTheme(theme: ThemeMode): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }

  try {
    if (theme === ThemeMode.DARK) {
      await StatusBar.setStyle({ style: Style.Dark });
      await StatusBar.setBackgroundColor({ color: '#181b17' });
    } else {
      await StatusBar.setStyle({ style: Style.Light });
      await StatusBar.setBackgroundColor({ color: '#ffffff' });
    }
  } catch {
    // Ignore status bar errors on unsupported emulators/devices
  }
}

export async function initAndroidBridge(
  handlers: AndroidBridgeHandlers,
  initialTheme: ThemeMode = ThemeMode.LIGHT,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }

  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
  } catch {
    // Ignore status bar errors on unsupported emulators/devices
  }

  await syncAndroidStatusBarTheme(initialTheme);

  try {
    await App.addListener('backButton', () => {
      const handled = handlers.handleBackButton();
      if (!handled) {
        void App.minimizeApp();
      }
    });
    if (handlers.onAppStateChange) {
      const listener = handlers.onAppStateChange;
      await App.addListener('appStateChange', ({ isActive }) => {
        listener(isActive);
      });
    }
  } catch {
    // Ignore listener registration errors outside native runtime
  }
}
