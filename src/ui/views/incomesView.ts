import { AnalyticsService } from '../../domain/analytics/analyticsService';
import type { VariableIncomeItem } from '../../domain/ledger/entities';
import { IncomeCategory } from '../../domain/shared/enums';
import { INCOME_CATEGORY_CATALOG } from '../../domain/transactions/incomeCategories';
import { IncomeService } from '../../domain/transactions/incomeService';
import { INCOME_CATEGORY_STYLES } from '../categoryStyles';
import { ModalId, TabId } from '../enums';
import { renderIncomeAnalyticsDashboardHtml } from '../presenters/analyticsDashboard';
import {
  renderTransactionFilterPillsHtml,
  renderTransactionsListHtml,
  TransactionListView,
  type TransactionFilterPillVm,
  type TransactionRowVm,
} from './transactionListView';

export { renderIncomeCategoryPickerGridHtml } from '../modals/incomeModal';

export type IncomeFilterPillVm = TransactionFilterPillVm<IncomeCategory>;
export type VariableIncomeRowVm = TransactionRowVm;

export function renderIncomeCategoryFilterPillsHtml(
  totalCount: number,
  allActive: boolean,
  pills: readonly IncomeFilterPillVm[],
): string {
  return renderTransactionFilterPillsHtml(
    'filter-income-category',
    'emerald',
    totalCount,
    allActive,
    pills,
  );
}

export function renderVariableIncomesListHtml(
  rows: readonly VariableIncomeRowVm[],
  emptyLabel: string,
): string {
  return renderTransactionsListHtml(
    {
      accent: 'emerald',
      emptyIcon: 'banknote',
      emptyNounPlural: 'ingresos',
      emptyHint: 'Toca "+ Registrar" para anotar tu salario, bonos, ventas o abonos.',
      editAction: 'edit-variable-income',
      editAriaLabel: 'Editar ingreso',
      deleteAction: 'delete-variable-income',
      deleteAriaLabel: 'Eliminar ingreso',
    },
    rows,
    emptyLabel,
  );
}

export class IncomesView extends TransactionListView<IncomeCategory, VariableIncomeItem> {
  constructor() {
    super({
      tabId: TabId.INGRESOS,
      modalId: ModalId.ADD_VARIABLE_INCOME,
      accent: 'emerald',
      monthLabelId: 'income-month-label',
      todayBtnId: 'btn-income-today',
      totalId: 'tab-variable-incomes-total',
      filtersId: 'income-category-filters',
      listId: 'variable-incomes-list',
      monthTotalTitle: 'Ingresos del Mes',
      emptyIcon: 'banknote',
      emptyNounPlural: 'ingresos',
      emptyHint: 'Toca "+ Registrar" para anotar tu salario, bonos, ventas o abonos.',
      editAriaLabel: 'Editar ingreso',
      deleteAriaLabel: 'Eliminar ingreso',
      deletedToast: 'Ingreso eliminado',
      filterAction: 'filter-income-category',
      editAction: 'edit-variable-income',
      deleteAction: 'delete-variable-income',
      subviewAction: 'set-income-subview',
      toggleZeroCategoriesAction: 'toggle-income-zero-categories',
      catalog: INCOME_CATEGORY_CATALOG,
      styles: INCOME_CATEGORY_STYLES,
      getMonthItems: (ledger, monthKey, filter) =>
        AnalyticsService.getVariableIncomesForMonth(ledger.variableIncomes, monthKey, filter),
      getMonthTotalNio: (ledger, monthKey) =>
        AnalyticsService.calculateMonthVariableIncomeTotalNio(ledger.variableIncomes, monthKey),
      findItemById: (ledger, id) => ledger.variableIncomes.find((item) => item.id === id),
      deleteItem: (ledger, id) => IncomeService.deleteVariableIncome(ledger, id),
      restoreItem: (ledger, item) => IncomeService.restoreVariableIncome(ledger, item),
      renderAnalyticsHtml: ({ ledger, selectedMonthKey, displayCurrency, rate, showZeroCategories, now }) => {
        const dashboard = AnalyticsService.calculateIncomeDashboard(ledger, selectedMonthKey, now);
        return renderIncomeAnalyticsDashboardHtml(
          dashboard,
          displayCurrency,
          rate,
          showZeroCategories,
          'toggle-income-zero-categories',
        );
      },
    });
  }
}
