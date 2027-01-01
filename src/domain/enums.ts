export enum CurrencyCode {
  NIO = 'NIO',
  USD = 'USD',
}

export enum ThemeMode {
  LIGHT = 'light',
  DARK = 'dark',
}

export enum TabId {
  RESUMEN = 'resumen',
  INGRESOS = 'ingresos',
  GASTOS = 'gastos',
  ANALISIS = 'analisis',
  METAS = 'metas',
  CONFIGURACION = 'configuracion',
}

export enum IncomeSubTab {
  VARIABLE = 'variable',
  FIXED = 'fixed',
}

export enum ExpenseSubTab {
  DAILY = 'daily',
  FIXED = 'fixed',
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
}

export enum ModalId {
  ADD_FIXED_INCOME = 'modal-add-fixed-income',
  ADD_VARIABLE_INCOME = 'modal-add-variable-income',
  ADD_EXPENSE = 'modal-add-expense',
  ADD_DAILY_EXPENSE = 'modal-add-daily-expense',
  ADD_GOAL = 'modal-add-goal',
  CONTRIBUTE_GOAL = 'modal-contribute-goal',
  EXCHANGE_RATE = 'modal-exchange-rate',
  RESET = 'reset-modal',
}
