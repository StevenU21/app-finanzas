import { AnalyticsService } from '../domain/analytics/analyticsService';
import { GoalService } from '../domain/goals/goalService';
import type { DevicePreferences, LedgerData } from '../domain/ledger/entities';
import { MoneyService } from '../domain/money/money';
import { toLocalMonthKey } from '../domain/shared/dateUtils';
import { CurrencyCode, ThemeMode } from '../domain/shared/enums';
import { syncAndroidStatusBarTheme } from '../infrastructure/native/androidBridge';
import { setActiveAttr } from './dom';

const THEME_CACHE_KEY = 'finanzameta_theme';

export const ShellPresenter = {
  syncTheme(theme: ThemeMode): void {
    const isDark = theme === ThemeMode.DARK;
    document.documentElement.classList.toggle('dark', isDark);

    try {
      localStorage.setItem(THEME_CACHE_KEY, theme);
    } catch {
      // Ignore storage failures in restricted environments
    }

    void syncAndroidStatusBarTheme(theme);

    document.querySelectorAll<HTMLElement>('[data-theme-btn="light"]').forEach((btn) => {
      setActiveAttr(btn, !isDark, 'aria-pressed');
    });
    document.querySelectorAll<HTMLElement>('[data-theme-btn="dark"]').forEach((btn) => {
      setActiveAttr(btn, isDark, 'aria-pressed');
    });
  },

  syncCurrency(displayCurrency: CurrencyCode, exchangeRateNioPerUsd: string): void {
    const symbol = MoneyService.getCurrencySymbol(displayCurrency);
    const isNio = displayCurrency === CurrencyCode.NIO;

    document.querySelectorAll<HTMLElement>('[data-currency-btn="NIO"]').forEach((btn) => {
      setActiveAttr(btn, isNio, 'aria-pressed');
    });
    document.querySelectorAll<HTMLElement>('[data-currency-btn="USD"]').forEach((btn) => {
      setActiveAttr(btn, !isNio, 'aria-pressed');
    });
    document.querySelectorAll<HTMLElement>('[data-currency-symbol]').forEach((el) => {
      el.textContent = symbol;
    });

    const rateLabel = `1 $ = C$ ${exchangeRateNioPerUsd}`;
    document.querySelectorAll<HTMLElement>('[data-exchange-rate-label]').forEach((el) => {
      el.textContent = rateLabel;
    });
  },

  syncBadges(ledger: LedgerData, now: Date = new Date()): void {
    const currentMonthKey = toLocalMonthKey(now);
    const { incomes, expenses } = AnalyticsService.countMonthTransactions(ledger, currentMonthKey);
    const goalsCount = GoalService.getActiveGoals(ledger).length;

    const applyCountBadge = (selector: string, count: number) => {
      document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
        el.textContent = String(count);
        el.classList.toggle('hidden', count === 0);
      });
    };

    applyCountBadge('[data-badge="incomes"]', incomes);
    applyCountBadge('[data-badge="expenses"]', expenses);
    applyCountBadge('[data-badge="goals"]', goalsCount);
  },

  syncAll(ledger: LedgerData, preferences: DevicePreferences): void {
    this.syncTheme(preferences.theme);
    this.syncCurrency(preferences.displayCurrency, preferences.exchangeRateNioPerUsd);
    this.syncBadges(ledger);
  },
};
