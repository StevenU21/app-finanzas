import { AnalyticsService } from '../../domain/analyticsService';
import { EXPENSE_CATEGORY_CATALOG } from '../../domain/categories';
import type { DailyExpenseItem } from '../../domain/dtos';
import { ExpenseCategory, ModalId, TabId } from '../../domain/enums';
import { ExpenseService } from '../../domain/expenseService';
import { ok } from '../../domain/result';
import { EXPENSE_CATEGORY_STYLES } from '../categoryStyles';
import {
  renderTransactionFilterPillsHtml,
  renderTransactionsListHtml,
  TransactionListView,
  type TransactionFilterPillVm,
  type TransactionRowVm,
} from './transactionListView';

export { renderExpenseCategoryPickerGridHtml } from '../modals/expenseModal';

export type ExpenseFilterPillVm = TransactionFilterPillVm<ExpenseCategory>;
export type DailyExpenseRowVm = TransactionRowVm;

export function renderExpenseCategoryFilterPillsHtml(
  totalCount: number,
  allActive: boolean,
  pills: readonly ExpenseFilterPillVm[],
): string {
  return renderTransactionFilterPillsHtml(
    'filter-daily-category',
    'rose',
    totalCount,
    allActive,
    pills,
  );
}

export function renderDailyExpensesListHtml(
  rows: readonly DailyExpenseRowVm[],
  emptyLabel: string,
): string {
  return renderTransactionsListHtml(
    {
      accent: 'rose',
      emptyIcon: 'calendar-days',
      emptyNounPlural: 'gastos',
      emptyHint: 'Toca "+ Registrar" para anotar tu compra o pago.',
      deleteAction: 'delete-daily-expense',
      deleteAriaLabel: 'Eliminar gasto',
    },
    rows,
    emptyLabel,
  );
}

export class ExpensesView extends TransactionListView<ExpenseCategory, DailyExpenseItem> {
  constructor() {
    super({
      tabId: TabId.GASTOS,
      modalId: ModalId.ADD_DAILY_EXPENSE,
      accent: 'rose',
      monthLabelId: 'daily-month-label',
      todayBtnId: 'btn-daily-today',
      totalId: 'tab-daily-total',
      filtersId: 'daily-category-filters',
      listId: 'daily-expenses-list',
      monthTotalTitle: 'Gastos del Mes',
      emptyIcon: 'calendar-days',
      emptyNounPlural: 'gastos',
      emptyHint: 'Toca "+ Registrar" para anotar tu compra o pago.',
      deleteAriaLabel: 'Eliminar gasto',
      deletedToast: 'Gasto eliminado',
      filterAction: 'filter-daily-category',
      deleteAction: 'delete-daily-expense',
      catalog: EXPENSE_CATEGORY_CATALOG,
      styles: EXPENSE_CATEGORY_STYLES,
      getMonthItems: (state, monthKey, filter) =>
        AnalyticsService.getDailyExpensesForMonth(state.dailyExpenses, monthKey, filter),
      getMonthTotalNio: (state, monthKey) =>
        AnalyticsService.calculateMonthDailyTotalNio(state.dailyExpenses, monthKey),
      findItemById: (state, id) => state.dailyExpenses.find((item) => item.id === id),
      deleteItem: (state, id) => ok(ExpenseService.deleteDailyExpense(state, id)),
      restoreItem: (state, item) => ExpenseService.restoreDailyExpense(state, item),
    });
  }
}
