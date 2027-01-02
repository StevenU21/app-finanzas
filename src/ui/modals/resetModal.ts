import { createDefaultLedgerData } from '../../domain/ledger/entities';
import { ModalId } from '../enums';
import type { AppModal, ViewActionHandler } from '../types';

export class ResetModal implements AppModal {
  readonly modalId = ModalId.RESET;

  renderTemplate(): string {
    return `
      <div id="${ModalId.RESET}" data-modal-backdrop="${ModalId.RESET}" role="dialog" aria-modal="true" aria-label="Confirmar reinicio de datos"
        class="fixed inset-0 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs z-50 hidden items-center justify-center p-4 transition-opacity duration-200">
        <div class="modal-panel bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 max-w-xs w-full p-6 shadow-2xl space-y-4 text-center">
          <div class="w-11 h-11 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <i data-lucide="alert-triangle" class="w-5 h-5"></i>
          </div>
          <div>
            <h3 class="text-base font-extrabold text-slate-900 dark:text-slate-100">¿Reiniciar todo?</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">Se borrarán tus datos actuales para empezar desde cero.</p>
          </div>
          <div class="flex gap-2.5 pt-1">
            <button type="button" data-action="close-modal" data-modal="${ModalId.RESET}"
              class="flex-1 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-xl text-xs transition-colors cursor-pointer">
              Cancelar
            </button>
            <button type="button" data-action="confirm-reset"
              class="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs transition-colors cursor-pointer">
              Reiniciar
            </button>
          </div>
        </div>
      </div>
    `;
  }

  getActions(): Readonly<Record<string, ViewActionHandler>> {
    return {
      'confirm-reset': (_el, ctx) => {
        ctx.resetAllFiltersAndMonth();
        ctx.closeModal(ModalId.RESET);
        ctx.dispatchLedger(createDefaultLedgerData());
        ctx.showToast('Presupuesto reiniciado');
      },
    };
  }
}
