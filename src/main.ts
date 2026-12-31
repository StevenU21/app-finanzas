import './styles/main.css';
import { BudgetRepository } from './storage/budgetRepository';
import { AppController } from './ui/appController';

async function bootstrap(): Promise<void> {
  const repository = new BudgetRepository();
  const initialState = await repository.load();

  const controller = new AppController(initialState, repository);
  controller.init();
}

window.addEventListener('DOMContentLoaded', () => {
  void bootstrap();
});
