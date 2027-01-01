import './styles/main.css';
import { composeBudgetState } from './domain/dtos';
import { initAndroidBridge } from './native/androidBridge';
import { LedgerRepository } from './storage/ledgerRepository';
import { PreferencesRepository } from './storage/preferencesRepository';
import { AppController } from './ui/appController';

async function bootstrap(): Promise<void> {
  const preferencesRepository = new PreferencesRepository();
  const ledgerRepository = new LedgerRepository();
  const [preferences, ledger] = await Promise.all([
    preferencesRepository.load(),
    ledgerRepository.load(),
  ]);
  const initialState = composeBudgetState(ledger, preferences);

  const controller = new AppController(initialState, ledgerRepository, preferencesRepository);
  controller.init();

  await initAndroidBridge(
    {
      handleBackButton: () => controller.handleHardwareBack(),
    },
    initialState.theme,
  );
}

window.addEventListener('DOMContentLoaded', () => {
  void bootstrap();
});
