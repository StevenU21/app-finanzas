import { PreferencesService } from '../../domain/preferences/preferencesService';
import { byId } from '../dom';
import { ModalId } from '../enums';
import { renderFormModalShellHtml } from '../templates/uiChrome';
import type { AppModal, AppViewContext } from '../types';

export class ExchangeRateModal implements AppModal {
  readonly modalId = ModalId.EXCHANGE_RATE;

  renderTemplate(): string {
    return renderFormModalShellHtml({
      id: ModalId.EXCHANGE_RATE,
      ariaLabel: 'Editar tasa de cambio',
      title: 'Tasa de Cambio',
      formId: 'exchange-rate-form',
      submitLabel: 'Guardar Tasa',
      scrollable: false,
      bodyHtml: `
        <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Define a cuántos Córdobas (C$) equivale 1 Dólar ($). Por defecto usa la tasa oficial del BCN (C$ 36.6243).
        </p>
        <div>
          <label for="exchange-rate-input" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">1 USD ($) en Córdobas (C$)</label>
          <div class="h-11 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden hover:border-slate-400 dark:hover:border-slate-600 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15 transition-colors">
            <span class="h-full px-3 flex items-center text-sm font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 shrink-0">C$</span>
            <input type="number" id="exchange-rate-input" data-autofocus required min="0.01" step="any" inputmode="decimal" placeholder="36.6243"
              class="w-full h-full px-3 text-base font-bold text-slate-900 dark:text-slate-100 bg-transparent outline-none tabular-nums">
          </div>
        </div>
      `,
    });
  }

  bindEvents(ctx: AppViewContext): void {
    ctx.registerModalBeforeOpen(ModalId.EXCHANGE_RATE, () => {
      byId<HTMLInputElement>('exchange-rate-input').value = ctx.getPreferences().exchangeRateNioPerUsd;
    });

    byId<HTMLFormElement>('exchange-rate-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const rateInput = byId<HTMLInputElement>('exchange-rate-input');
      const result = PreferencesService.setExchangeRate(ctx.getPreferences(), rateInput.value);
      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      ctx.closeModal(ModalId.EXCHANGE_RATE);
      ctx.dispatchPreferences(result.value);
      ctx.showToast(`Tasa: 1 $ = C$ ${result.value.exchangeRateNioPerUsd}`);
    });
  }
}
