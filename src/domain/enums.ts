export enum CurrencyCode {
  NIO = 'NIO',
  USD = 'USD',
}

export enum ThemeMode {
  LIGHT = 'light',
  DARK = 'dark',
}

export enum AccountType {
  CASH = 'CASH',
  BANK = 'BANK',
  SAVINGS = 'SAVINGS',
  OTHER = 'OTHER',
}

export enum GoalStatus {
  ACTIVE = 'ACTIVE',
  COMPLETED = 'COMPLETED',
  ARCHIVED = 'ARCHIVED',
}

export enum TabId {
  RESUMEN = 'resumen',
  INGRESOS = 'ingresos',
  GASTOS = 'gastos',
  ANALISIS = 'analisis',
  METAS = 'metas',
  CUENTAS = 'cuentas',
  CONFIGURACION = 'configuracion',
}

export enum AnalyticsMode {
  EXPENSES = 'expenses',
  INCOMES = 'incomes',
}

export enum IncomeCategory {
  SALARIO = 'SALARIO',
  FREELANCE = 'FREELANCE',
  NEGOCIO = 'NEGOCIO',
  REGALOS = 'REGALOS',
  ABONOS = 'ABONOS',
  INVERSIONES = 'INVERSIONES',
  OTROS = 'OTROS',
}

export enum ExpenseCategory {
  ALIMENTACION = 'ALIMENTACION',
  SERVICIOS = 'SERVICIOS',
  TRANSPORTE = 'TRANSPORTE',
  COMBUSTIBLE = 'COMBUSTIBLE',
  VIVIENDA = 'VIVIENDA',
  ENTRETENIMIENTO = 'ENTRETENIMIENTO',
  SALUD = 'SALUD',
  SUSCRIPCIONES = 'SUSCRIPCIONES',
  MASCOTAS = 'MASCOTAS',
  DEUDAS = 'DEUDAS',
  OTROS = 'OTROS',
}

export enum ModalId {
  ADD_VARIABLE_INCOME = 'modal-add-variable-income',
  ADD_DAILY_EXPENSE = 'modal-add-daily-expense',
  ADD_GOAL = 'modal-add-goal',
  CONTRIBUTE_GOAL = 'modal-contribute-goal',
  ACCOUNT = 'modal-account',
  TRANSFER = 'modal-transfer',
  EXCHANGE_RATE = 'modal-exchange-rate',
  RESET = 'reset-modal',
}
