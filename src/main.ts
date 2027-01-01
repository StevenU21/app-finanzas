import './styles/main.css';
import { initAndroidBridge } from './native/androidBridge';
import { BudgetRepository } from './storage/budgetRepository';
import { AppController } from './ui/appController';

async function bootstrap(): Promise<void> {
  const repository = new BudgetRepository();
  const initialState = await repository.load();

  const controller = new AppController(initialState, repository);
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
