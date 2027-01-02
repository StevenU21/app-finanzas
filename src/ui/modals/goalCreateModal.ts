import { GoalService } from '../../domain/goals/goalService';
import { MoneyService } from '../../domain/money/money';
import { byId } from '../dom';
import { ModalId, TabId } from '../enums';
import { formatGoalTimeline } from '../presenters/goalPresenter';
import { renderFormModalShellHtml } from '../templates/uiChrome';
import type { AppModal, AppViewContext } from '../types';

export class GoalCreateModal implements AppModal {
  readonly modalId = ModalId.ADD_GOAL;

  renderTemplate(): string {
    return renderFormModalShellHtml({
      id: ModalId.ADD_GOAL,
      ariaLabel: 'Nueva meta de compra',
      title: 'Nueva Meta de Compra',
      subtitle: 'Abona el monto que quieras cuando quieras.',
      subtitleDesktopOnly: true,
      formId: 'goal-form',
      submitLabel: 'Crear Meta',
      bodyHtml: `
        <div>
          <label for="goal-name" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">¿Qué quieres comprar?</label>
          <input type="text" id="goal-name" data-autofocus required placeholder="Ej. iPhone, Moto, Viaje..."
            class="w-full h-10 px-3 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 hover:border-slate-400 dark:hover:border-slate-600 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 outline-none transition-colors">
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="goal-target" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Precio Total</label>
            <div class="h-10 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden hover:border-slate-400 dark:hover:border-slate-600 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15 transition-colors">
              <span data-currency-symbol class="h-full px-2.5 flex items-center text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 shrink-0">C$</span>
              <input type="number" id="goal-target" required min="0.01" step="any" inputmode="decimal" placeholder="0.00"
                class="w-full h-full px-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 bg-transparent outline-none tabular-nums">
            </div>
          </div>
          <div>
            <label for="goal-monthly" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Al mes (Opcional)</label>
            <div class="h-10 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden hover:border-slate-400 dark:hover:border-slate-600 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15 transition-colors">
              <span data-currency-symbol class="h-full px-2.5 flex items-center text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 shrink-0">C$</span>
              <input type="number" id="goal-monthly" min="0" step="any" inputmode="decimal" placeholder="Opcional"
                class="w-full h-full px-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 bg-transparent outline-none tabular-nums">
            </div>
          </div>
        </div>
        <div>
          <label for="goal-saved" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Ahorro inicial (Opcional)</label>
          <div class="h-10 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden hover:border-slate-400 dark:hover:border-slate-600 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15 transition-colors">
            <span data-currency-symbol class="h-full px-3 flex items-center text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 shrink-0">C$</span>
            <input type="number" id="goal-saved" min="0" step="any" inputmode="decimal" placeholder="0.00"
              class="w-full h-full px-3 text-sm font-medium text-slate-900 dark:text-slate-100 bg-transparent outline-none tabular-nums">
          </div>
        </div>
        <div id="goal-preview" class="hidden bg-emerald-50 dark:bg-emerald-950/60 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-between">
          <span class="text-xs font-medium text-emerald-800 dark:text-emerald-300">Lo comprarás en:</span>
          <span id="goal-preview-time" class="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">--</span>
        </div>
      `,
    });
  }

  bindEvents(ctx: AppViewContext): void {
    ['goal-target', 'goal-monthly', 'goal-saved'].forEach((fieldId) => {
      byId<HTMLInputElement>(fieldId).addEventListener('input', () => {
        this.updatePreview(ctx);
      });
    });

    byId<HTMLFormElement>('goal-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const nameInput = byId<HTMLInputElement>('goal-name');
      const targetInput = byId<HTMLInputElement>('goal-target');
      const monthlyInput = byId<HTMLInputElement>('goal-monthly');
      const savedInput = byId<HTMLInputElement>('goal-saved');

      const prefs = ctx.getPreferences();
      const result = GoalService.addGoal(
        ctx.getLedger(),
        {
          name: nameInput.value,
          targetDisplay: targetInput.value,
          monthlyDisplay: monthlyInput.value,
          savedDisplay: savedInput.value,
        },
        prefs.exchangeRateNioPerUsd,
        prefs.displayCurrency,
      );

      if (!result.ok) {
        ctx.showToast(result.error, true);
        return;
      }

      const createdName = nameInput.value.trim();
      nameInput.value = '';
      targetInput.value = '';
      monthlyInput.value = '';
      savedInput.value = '';
      byId('goal-preview').classList.add('hidden');

      ctx.closeModal(ModalId.ADD_GOAL);
      ctx.dispatchLedger(result.value, { switchToTab: TabId.METAS });
      ctx.showToast(`Meta "${createdName}" creada`);
    });
  }

  private updatePreview(ctx: AppViewContext): void {
    const prefs = ctx.getPreferences();
    const targetRaw = byId<HTMLInputElement>('goal-target').value;
    const monthlyRaw = byId<HTMLInputElement>('goal-monthly').value;
    const savedRaw = byId<HTMLInputElement>('goal-saved').value;
    const previewBox = byId('goal-preview');

    const rate = MoneyService.parseDecimal(prefs.exchangeRateNioPerUsd);
    const targetDec = MoneyService.parseDecimal(targetRaw);
    const monthlyDec = MoneyService.parseDecimal(monthlyRaw);
    const savedDec = MoneyService.parseDecimal(savedRaw);

    if (targetDec.greaterThan(0) && monthlyDec.greaterThan(0)) {
      const targetNio = MoneyService.toBaseNio(targetDec, prefs.displayCurrency, rate);
      const monthlyNio = MoneyService.toBaseNio(monthlyDec, prefs.displayCurrency, rate);
      const savedNio = MoneyService.toBaseNio(savedDec, prefs.displayCurrency, rate);

      const timeline = GoalService.calculateGoalTime(targetNio, monthlyNio, savedNio);
      const calc = formatGoalTimeline(timeline);
      previewBox.classList.remove('hidden');
      byId('goal-preview-time').textContent = timeline.completed ? calc.label : `${calc.label} (${calc.dateLabel})`;
    } else {
      previewBox.classList.add('hidden');
    }
  }
}
