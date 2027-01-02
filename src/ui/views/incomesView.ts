import { AnalyticsService } from '../../domain/analyticsService';
import type { VariableIncomeItem } from '../../domain/dtos';
import { IncomeCategory, ModalId, TabId } from '../../domain/enums';
import { INCOME_CATEGORY_CATALOG } from '../../domain/incomeCategories';
import { IncomeService } from '../../domain/incomeService';
import { INCOME_CATEGORY_STYLES } from '../categoryStyles';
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
      deleteAriaLabel: 'Eliminar ingreso',
      deletedToast: 'Ingreso eliminado',
      filterAction: 'filter-income-category',
      deleteAction: 'delete-variable-income',
      catalog: INCOME_CATEGORY_CATALOG,
      styles: INCOME_CATEGORY_STYLES,
      getMonthItems: (state, monthKey, filter) =>
        AnalyticsService.getVariableIncomesForMonth(state.variableIncomes, monthKey, filter),
      getMonthTotalNio: (state, monthKey) =>
        AnalyticsService.calculateMonthVariableIncomeTotalNio(state.variableIncomes, monthKey),
      findItemById: (state, id) => state.variableIncomes.find((item) => item.id === id),
      deleteItem: (state, id) => IncomeService.deleteVariableIncome(state, id),
      restoreItem: (state, item) => IncomeService.restoreVariableIncome(state, item),
    });
  }
}
