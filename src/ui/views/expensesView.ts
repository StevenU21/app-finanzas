import { AnalyticsService } from '../../domain/analytics/analyticsService';
import type { DailyExpenseItem } from '../../domain/ledger/entities';
import { ExpenseCategory } from '../../domain/shared/enums';
import { ok } from '../../domain/shared/result';
import { EXPENSE_CATEGORY_CATALOG } from '../../domain/transactions/categories';
import { ExpenseService } from '../../domain/transactions/expenseService';
import { EXPENSE_CATEGORY_STYLES } from '../categoryStyles';
import { byId } from '../dom';
import { ModalId, TabId } from '../enums';
import { renderIcons } from '../icons';
import { renderExpenseAnalyticsDashboardHtml } from '../presenters/analyticsDashboard';
import type { ViewActionHandler } from '../types';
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
      editAction: 'edit-daily-expense',
      editAriaLabel: 'Editar gasto',
      deleteAction: 'delete-daily-expense',
      deleteAriaLabel: 'Eliminar gasto',
    },
    rows,
    emptyLabel,
  );
}

export class ExpensesView extends TransactionListView<ExpenseCategory, DailyExpenseItem> {
  private expenseChartMode: 'daily' | 'combined' = 'daily';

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
      editAriaLabel: 'Editar gasto',
      deleteAriaLabel: 'Eliminar gasto',
      deletedToast: 'Gasto eliminado',
      filterAction: 'filter-daily-category',
      editAction: 'edit-daily-expense',
      deleteAction: 'delete-daily-expense',
      subviewAction: 'set-expense-subview',
      toggleZeroCategoriesAction: 'toggle-expense-zero-categories',
      catalog: EXPENSE_CATEGORY_CATALOG,
      styles: EXPENSE_CATEGORY_STYLES,
      getMonthItems: (ledger, monthKey, filter) =>
        AnalyticsService.getDailyExpensesForMonth(ledger.dailyExpenses, monthKey, filter),
      getMonthTotalNio: (ledger, monthKey) =>
        AnalyticsService.calculateMonthDailyTotalNio(ledger.dailyExpenses, monthKey),
      findItemById: (ledger, id) => ledger.dailyExpenses.find((item) => item.id === id),
      deleteItem: (ledger, id) => ok(ExpenseService.deleteDailyExpense(ledger, id)),
      restoreItem: (ledger, item) => ExpenseService.restoreDailyExpense(ledger, item),
      renderAnalyticsHtml: ({ ledger, selectedMonthKey, displayCurrency, rate, showZeroCategories, now }) => {
        const dashboard = AnalyticsService.calculateMonthDashboard(ledger, selectedMonthKey, now);
        return renderExpenseAnalyticsDashboardHtml(
          dashboard,
          displayCurrency,
          rate,
          this.expenseChartMode,
          showZeroCategories,
          'toggle-expense-zero-categories',
        );
      },
    });
  }

  override getActions(): Readonly<Record<string, ViewActionHandler>> {
    return {
      ...super.getActions(),
      'set-analytics-chart-mode': (el, ctx) => {
        const mode = el.dataset.mode;
        if (mode === 'daily' || mode === 'combined') {
          this.expenseChartMode = mode;
          this.render(ctx);
          renderIcons(byId(`${TabId.GASTOS}-panel-analytics`));
        }
      },
    };
  }

  override resetFilters(): void {
    super.resetFilters();
    this.expenseChartMode = 'daily';
  }
}
