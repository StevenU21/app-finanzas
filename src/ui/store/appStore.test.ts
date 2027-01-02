import { afterEach, describe, expect, it, vi } from 'vitest';
import { BudgetSummaryService } from '../../domain/analytics/summaryService';
import {
  createDefaultDevicePreferences,
  createDefaultLedgerData,
  type DevicePreferences,
  type LedgerData,
} from '../../domain/ledger/entities';
import { LedgerBalanceEngine } from '../../domain/ledger/ledgerBalanceEngine';
import { PreferencesService } from '../../domain/preferences/preferencesService';
import { toIsoTimestamp, tryParseMonthKey } from '../../domain/shared/dateUtils';
import { CurrencyCode, IncomeCategory, ThemeMode } from '../../domain/shared/enums';
import type { MonthKey } from '../../domain/shared/types';
import { IncomeService } from '../../domain/transactions/incomeService';
import { TabId } from '../enums';
import { AppStore, type StoreChangeEvent } from './appStore';

function mk(raw: string): MonthKey {
  const parsed = tryParseMonthKey(raw);
  if (!parsed) throw new Error(`Invalid MonthKey: ${raw}`);
  return parsed;
}

describe('AppStore', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('memoizes accountBalances and summary independently of theme/currency preference updates', () => {
    const refNow = new Date(2027, 0, 15, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    const initialLedger = createDefaultLedgerData(nowIso);
    const initialPrefs = createDefaultDevicePreferences(nowIso);

    const ledgerSaves: LedgerData[] = [];
    const prefSaves: DevicePreferences[] = [];
    const events: StoreChangeEvent[] = [];

    const store = new AppStore(
      initialLedger,
      initialPrefs,
      { save: async (l) => (ledgerSaves.push(l), { ok: true }) },
      { save: async (p) => (prefSaves.push(p), { ok: true }) },
      { onChange: (e) => events.push(e), onSaveError: () => {} },
      refNow,
    );

    const balancesSpy = vi.spyOn(LedgerBalanceEngine, 'calculateAccountBalances');
    const summarySpy = vi.spyOn(BudgetSummaryService, 'calculateSummary');

    // Multiple reads on same ledger + rate -> single underlying calculation
    const bal1 = store.getAccountBalances();
    const bal2 = store.getActiveAccountBalances();
    const sum1 = store.getSummary(refNow);
    const sum2 = store.getSummary(refNow);

    expect(bal1).toHaveLength(1);
    expect(bal2).toHaveLength(1);
    expect(sum1).toBe(sum2);
    expect(balancesSpy).toHaveBeenCalledTimes(1);
    expect(summarySpy).toHaveBeenCalledTimes(1);

    // Changing theme or displayCurrency must NOT invalidate cached balances/summary or touch ledger reference
    const darkPrefs = PreferencesService.setTheme(store.getPreferences(), ThemeMode.DARK, nowIso);
    store.dispatchPreferences(darkPrefs, { dirtyTabs: [], refreshShell: false, render: false });
    const usdPrefs = PreferencesService.setCurrency(store.getPreferences(), CurrencyCode.USD, nowIso);
    store.dispatchPreferences(usdPrefs);

    expect(store.getLedger()).toBe(initialLedger);
    expect(store.getSummary(refNow)).toBe(sum1);
    expect(balancesSpy).toHaveBeenCalledTimes(1);
    expect(summarySpy).toHaveBeenCalledTimes(1);
    expect(prefSaves).toHaveLength(2);
    expect(ledgerSaves).toHaveLength(0);

    // Dispatching new ledger invalidates memoized caches automatically
    const incRes = IncomeService.addVariableIncome(
      store.getLedger(),
      { detail: 'Salario', amountDisplay: '5000', category: IncomeCategory.SALARIO, occurredAtIso: nowIso },
      store.getPreferences().exchangeRateNioPerUsd,
      nowIso,
    );
    expect(incRes.ok).toBe(true);
    if (!incRes.ok) return;

    store.dispatchLedger(incRes.value, { switchToTab: TabId.INGRESOS });
    expect(ledgerSaves).toHaveLength(1);
    expect(events[events.length - 1]).toEqual({
      refreshShell: true,
      render: true,
      switchToTab: TabId.INGRESOS,
    });

    const sum3 = store.getSummary(refNow);
    expect(sum3.availableTotalNio).toBe('5000.0000');
    expect(balancesSpy).toHaveBeenCalledTimes(2);
    expect(summarySpy).toHaveBeenCalledTimes(2);

    // Changing exchangeRate DOES invalidate balances/summary caches
    const newRateRes = PreferencesService.setExchangeRate(store.getPreferences(), '40', nowIso);
    expect(newRateRes.ok).toBe(true);
    if (!newRateRes.ok) return;
    store.dispatchPreferences(newRateRes.value);
    store.getSummary(refNow);
    expect(balancesSpy).toHaveBeenCalledTimes(3);
    expect(summarySpy).toHaveBeenCalledTimes(3);
  });

  it('debounces inline ledger edits, preserves them across preference updates, and flushes cleanly', () => {
    vi.useFakeTimers();
    const refNow = new Date(2027, 0, 15, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    const initialLedger = createDefaultLedgerData(nowIso);
    const initialPrefs = createDefaultDevicePreferences(nowIso);

    const ledgerSaves: LedgerData[] = [];
    const prefSaves: DevicePreferences[] = [];

    const store = new AppStore(
      initialLedger,
      initialPrefs,
      { save: async (l) => (ledgerSaves.push(l), { ok: true }) },
      { save: async (p) => (prefSaves.push(p), { ok: true }) },
      { onChange: () => {}, onSaveError: () => {} },
      refNow,
    );

    const nextLedger = { ...initialLedger, updatedAt: toIsoTimestamp(new Date(2027, 0, 16, 12, 0, 0)) };
    store.dispatchLedger(nextLedger, { inline: true, dirtyTabs: [TabId.RESUMEN], render: false });
    expect(ledgerSaves).toHaveLength(0);

    // Saving a preference must NOT wipe the pending debounced ledger save
    const darkPrefs = PreferencesService.setTheme(store.getPreferences(), ThemeMode.DARK, nowIso);
    store.dispatchPreferences(darkPrefs, { dirtyTabs: [], refreshShell: false, render: false });
    expect(prefSaves).toHaveLength(1);
    expect(ledgerSaves).toHaveLength(0);

    vi.advanceTimersByTime(250);
    expect(ledgerSaves).toHaveLength(1);
    expect(ledgerSaves[0]?.updatedAt).toBe(nextLedger.updatedAt);

    // Explicit flushPendingSave writes immediately without waiting for timer
    const anotherEdit = { ...store.getLedger(), updatedAt: toIsoTimestamp(new Date(2027, 0, 17, 12, 0, 0)) };
    store.dispatchLedger(anotherEdit, { inline: true, render: false });
    store.flushPendingSave();
    expect(ledgerSaves).toHaveLength(2);
  });

  it('handles month navigation events, atomic replaceAll persistence, and reports storage save errors', async () => {
    const refNow = new Date(2027, 0, 15, 12, 0, 0);
    const nowIso = toIsoTimestamp(refNow);
    const initialLedger = createDefaultLedgerData(nowIso);
    const initialPrefs = createDefaultDevicePreferences(nowIso);

    const events: StoreChangeEvent[] = [];
    const errors: string[] = [];
    let ledgerCalls = 0;
    let prefCalls = 0;

    const store = new AppStore(
      initialLedger,
      initialPrefs,
      {
        save: async () => {
          ledgerCalls += 1;
          return { ok: false, error: 'Disk full' };
        },
      },
      {
        save: async () => {
          prefCalls += 1;
          return { ok: true };
        },
      },
      { onChange: (e) => events.push(e), onSaveError: (msg) => errors.push(msg) },
      refNow,
    );

    store.shiftSelectedMonth(-1);
    expect(store.getSelectedMonthKey()).toBe('2026-12');
    expect(events[0]?.dirtyTabs).toEqual([TabId.INGRESOS, TabId.GASTOS]);
    expect(events[0]?.refreshShell).toBe(false);

    store.selectMonth(mk('2026-10'));
    expect(store.getSelectedMonthKey()).toBe('2026-10');

    store.resetSelectedMonthToToday(refNow);
    expect(store.getSelectedMonthKey()).toBe('2027-01');

    const usdPrefs = PreferencesService.setCurrency(store.getPreferences(), CurrencyCode.USD, nowIso);
    store.replaceAll(createDefaultLedgerData(nowIso), usdPrefs);
    await Promise.resolve();

    expect(ledgerCalls).toBe(1);
    expect(prefCalls).toBe(1);
    expect(errors).toHaveLength(1);
  });
});
