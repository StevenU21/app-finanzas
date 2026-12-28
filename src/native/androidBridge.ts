import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

export interface AndroidBridgeHandlers {
  readonly handleBackButton: () => boolean;
}

export async function initAndroidBridge(handlers: AndroidBridgeHandlers): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }

  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: Style.Light });
    await StatusBar.setBackgroundColor({ color: '#ffffff' });
  } catch {
    // Ignore status bar errors on unsupported emulators/devices
  }

  try {
    await App.addListener('backButton', () => {
      const handled = handlers.handleBackButton();
      if (!handled) {
        void App.minimizeApp();
      }
    });
  } catch {
    // Ignore listener registration errors outside native runtime
  }
}
