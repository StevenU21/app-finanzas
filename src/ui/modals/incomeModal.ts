import { IncomeCategory } from '../../domain/shared/enums';
import { INCOME_CATEGORY_CATALOG } from '../../domain/transactions/incomeCategories';
import { IncomeService } from '../../domain/transactions/incomeService';
import { INCOME_CATEGORY_STYLES } from '../categoryStyles';
import { ModalId, TabId } from '../enums';
import { renderCategoryPickerGridHtml, TransactionModal } from './transactionModal';

export function renderIncomeCategoryPickerGridHtml(selectedCategory: IncomeCategory): string {
  return renderCategoryPickerGridHtml(
    INCOME_CATEGORY_CATALOG,
    INCOME_CATEGORY_STYLES,
    selectedCategory,
    'pick-var-income-category',
    'emerald',
  );
}

export class IncomeModal extends TransactionModal<IncomeCategory> {
  constructor() {
    super({
      modalId: ModalId.ADD_VARIABLE_INCOME,
      targetTab: TabId.INGRESOS,
      prefix: 'variable-income',
      categoryGridId: 'variable-income-category-grid',
      accent: 'emerald',
      ariaLabel: 'Registrar ingreso',
      title: 'Registrar Ingreso',
      amountLabel: 'Monto recibido',
      accountSectionLabel: 'Cuenta',
      submitLabel: 'Guardar Ingreso',
      showAvailableBalance: false,
      defaultCategory: IncomeCategory.SALARIO,
      pickCategoryAction: 'pick-var-income-category',
      pickAccountAction: 'pick-income-account',
      catalog: INCOME_CATEGORY_CATALOG,
      styles: INCOME_CATEGORY_STYLES,
      createTransaction: (ledger, dto, globalExchangeRate) =>
        IncomeService.addVariableIncome(ledger, dto, globalExchangeRate),
      successToast: (detail) => `Ingreso "${detail}" registrado`,
    });
  }
}
