import './styles/main.css';
import { initAndroidBridge } from './infrastructure/native/androidBridge';
import { LedgerRepository } from './infrastructure/storage/ledgerRepository';
import { PreferencesRepository } from './infrastructure/storage/preferencesRepository';
import { AppController } from './ui/appController';

async function bootstrap(): Promise<void> {
  const preferencesRepository = new PreferencesRepository();
  const ledgerRepository = new LedgerRepository();
  const preferences = await preferencesRepository.load();
  const ledger = await ledgerRepository.load(preferences.exchangeRateNioPerUsd);

  const controller = new AppController(ledger, preferences, ledgerRepository, preferencesRepository);
  controller.init();

  if (ledgerRepository.wasRecoveredFromCorruption()) {
    controller.showStartupWarning(
      'Se detectaron datos dañados y se resguardó una copia de seguridad. Revisa o importa tu respaldo en Configuración.',
    );
  } else if (ledgerRepository.isApproachingStorageLimit()) {
    controller.showStartupWarning(
      'Tu historial local está creciendo mucho. Te recomendamos exportar un respaldo JSON en Configuración.',
    );
  }

  await initAndroidBridge(
    {
      handleBackButton: () => controller.handleHardwareBack(),
    },
    preferences.theme,
  );
}

window.addEventListener('DOMContentLoaded', () => {
  void bootstrap();
});
