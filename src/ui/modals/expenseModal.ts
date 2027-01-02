import type { DailyExpenseItem } from '../../domain/ledger/entities';
import { ExpenseCategory } from '../../domain/shared/enums';
import { EXPENSE_CATEGORY_CATALOG } from '../../domain/transactions/categories';
import { ExpenseService } from '../../domain/transactions/expenseService';
import { EXPENSE_CATEGORY_STYLES } from '../categoryStyles';
import { ModalId, TabId } from '../enums';
import { renderCategoryPickerGridHtml, TransactionModal } from './transactionModal';

export function renderExpenseCategoryPickerGridHtml(selectedCategory: ExpenseCategory): string {
  return renderCategoryPickerGridHtml(
    EXPENSE_CATEGORY_CATALOG,
    EXPENSE_CATEGORY_STYLES,
    selectedCategory,
    'pick-daily-category',
    'rose',
  );
}

export class ExpenseModal extends TransactionModal<ExpenseCategory, DailyExpenseItem> {
  constructor() {
    super({
      modalId: ModalId.ADD_DAILY_EXPENSE,
      targetTab: TabId.GASTOS,
      prefix: 'daily-expense',
      categoryGridId: 'daily-category-grid',
      accent: 'rose',
      ariaLabel: 'Registrar gasto',
      title: 'Registrar Gasto',
      editTitle: 'Editar Gasto',
      amountLabel: 'Monto gastado',
      accountSectionLabel: 'Pagar con',
      submitLabel: 'Guardar Gasto',
      editSubmitLabel: 'Guardar Cambios',
      showAvailableBalance: true,
      defaultCategory: ExpenseCategory.ALIMENTACION,
      pickCategoryAction: 'pick-daily-category',
      pickAccountAction: 'pick-expense-account',
      editAction: 'edit-daily-expense',
      catalog: EXPENSE_CATEGORY_CATALOG,
      styles: EXPENSE_CATEGORY_STYLES,
      findItemById: (ledger, id) => ledger.dailyExpenses.find((item) => item.id === id),
      createTransaction: (ledger, dto, globalExchangeRate) =>
        ExpenseService.addDailyExpense(ledger, dto, globalExchangeRate),
      updateTransaction: (ledger, dto, globalExchangeRate) =>
        ExpenseService.updateDailyExpense(ledger, dto, globalExchangeRate),
      successToast: (detail) => `Gasto "${detail}" registrado`,
      updatedToast: (detail) => `Gasto "${detail}" actualizado`,
    });
  }
}
