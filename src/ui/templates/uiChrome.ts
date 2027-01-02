import type { ModalId } from '../../domain/enums';

export interface FormModalShellOptions {
  readonly id: ModalId;
  readonly ariaLabel: string;
  readonly title: string;
  readonly titleId?: string;
  readonly subtitle?: string;
  readonly subtitleId?: string;
  readonly subtitleDesktopOnly?: boolean;
  readonly formId: string;
  readonly hiddenInputHtml?: string;
  readonly bodyHtml: string;
  readonly submitLabel: string;
  readonly submitId?: string;
  readonly submitColorClass?: string;
  readonly footerLeftHtml?: string;
  readonly scrollable?: boolean;
}

export function renderFormModalShellHtml(opts: FormModalShellOptions): string {
  const scrollable = opts.scrollable ?? true;
  const submitColor =
    opts.submitColorClass ?? 'bg-emerald-600 hover:bg-emerald-700';

  const subtitleHtml = opts.subtitle
    ? `<p${opts.subtitleId ? ` id="${opts.subtitleId}"` : ''} class="text-xs text-slate-400 ${
        opts.subtitleDesktopOnly ? 'hidden sm:block mt-0.5' : 'truncate mt-0.5 tabular-nums'
      }">${opts.subtitle}</p>`
    : '';

  const headerTitleHtml = opts.subtitle
    ? `<div class="min-w-0">
        <h3${opts.titleId ? ` id="${opts.titleId}"` : ''} class="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">${opts.title}</h3>
        ${subtitleHtml}
      </div>`
    : `<h3${opts.titleId ? ` id="${opts.titleId}"` : ''} class="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">${opts.title}</h3>`;

  const footerActionsHtml = opts.footerLeftHtml
    ? `<div class="px-4 sm:px-5 py-3 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-between gap-2 shrink-0 pb-safe sm:pb-3">
        ${opts.footerLeftHtml}
        <div class="flex items-center gap-2 ml-auto">
          <button type="button" data-action="close-modal" data-modal="${opts.id}"
            class="hidden sm:inline-flex items-center justify-center px-4 h-10 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition-colors cursor-pointer">
            Cancelar
          </button>
          <button type="submit"${opts.submitId ? ` id="${opts.submitId}"` : ''} class="px-5 h-11 sm:h-10 ${submitColor} active:scale-[0.99] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-all cursor-pointer">
            ${opts.submitLabel}
          </button>
        </div>
      </div>`
    : `<div class="px-4 sm:px-5 py-3 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 shrink-0 pb-safe sm:pb-3">
        <button type="button" data-action="close-modal" data-modal="${opts.id}"
          class="hidden sm:inline-flex items-center justify-center px-4 h-10 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition-colors cursor-pointer">
          Cancelar
        </button>
        <button type="submit"${opts.submitId ? ` id="${opts.submitId}"` : ''} class="w-full sm:w-auto px-5 h-11 sm:h-10 ${submitColor} active:scale-[0.99] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-all cursor-pointer">
          ${opts.submitLabel}
        </button>
      </div>`;

  return `
    <div id="${opts.id}" data-modal-backdrop="${opts.id}" role="dialog" aria-modal="true" aria-label="${opts.ariaLabel}"
      class="fixed inset-0 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs z-40 hidden items-end sm:items-center justify-center sm:p-4 transition-opacity duration-200">
      <div class="modal-panel bg-white dark:bg-slate-900 w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col${scrollable ? ' max-h-[88dvh]' : ''}">
        <div class="px-4 sm:px-5 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          ${headerTitleHtml}
          <button type="button" data-action="close-modal" data-modal="${opts.id}" aria-label="Cerrar"
            class="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-90 rounded-lg transition-all shrink-0 cursor-pointer">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <form id="${opts.formId}" class="flex flex-col${scrollable ? ' flex-1 min-h-0' : ''}">
          ${opts.hiddenInputHtml ?? ''}
          <div class="px-4 sm:px-5 py-3.5 space-y-3${scrollable ? ' overflow-y-auto flex-1' : ''}">
            ${opts.bodyHtml}
          </div>
          ${footerActionsHtml}
        </form>
      </div>
    </div>
  `;
}

export function renderQuickDateFieldHtml(
  prefix: string,
  accent: 'emerald' | 'rose' = 'emerald',
): string {
  const iconColor =
    accent === 'rose'
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-emerald-600 dark:text-emerald-400';
  const actionColor =
    accent === 'rose'
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-emerald-700 dark:text-emerald-400';
  const focusRing =
    accent === 'rose'
      ? 'focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15'
      : 'focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15';

  return `
    <button type="button" id="btn-${prefix}-date-chip" data-action="toggle-quick-date" data-target="${prefix}-date-field" aria-expanded="false"
      class="w-full min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer">
      <span class="flex items-center gap-2">
        <i data-lucide="calendar-days" class="w-3.5 h-3.5 ${iconColor} shrink-0"></i>
        <span id="${prefix}-date-chip-label">Hoy · --:--</span>
      </span>
      <span class="${actionColor} font-bold">Cambiar</span>
    </button>
    <div id="${prefix}-date-field" class="hidden">
      <label for="${prefix}-occurred-at" class="sr-only">Fecha y Hora</label>
      <input type="datetime-local" id="${prefix}-occurred-at" required
        class="w-full h-10 px-3 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 ${focusRing} outline-none transition-colors">
    </div>
  `;
}

export function renderMonthNavigatorHtml(labelId: string, todayBtnId: string): string {
  return `
    <button type="button" data-action="shift-month" data-delta="-1" aria-label="Mes anterior"
      class="w-11 h-11 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 rounded-xl cursor-pointer shrink-0">
      <i data-lucide="chevron-left" class="w-5 h-5"></i>
    </button>
    <div class="flex flex-col sm:flex-row items-center gap-1 sm:gap-2 min-w-0">
      <span id="${labelId}" class="text-sm font-extrabold text-slate-800 dark:text-slate-100 whitespace-nowrap">--</span>
      <button type="button" id="${todayBtnId}" data-action="reset-month-today"
        class="hidden inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap cursor-pointer">
        Ir al mes actual
      </button>
    </div>
    <button type="button" data-action="shift-month" data-delta="1" aria-label="Mes siguiente"
      class="w-11 h-11 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 rounded-xl cursor-pointer shrink-0">
      <i data-lucide="chevron-right" class="w-5 h-5"></i>
    </button>
  `;
}

export function renderCategoryFilterStripHtml(filtersContainerId: string): string {
  return `
    <div data-scroll-container class="flex items-center gap-2">
      <button type="button" data-action="scroll-strip" data-direction="-1" aria-label="Desplazar categorías a la izquierda"
        class="hidden lg:flex w-8 h-8 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 items-center justify-center shrink-0 shadow-xs cursor-pointer transition-colors">
        <i data-lucide="chevron-left" class="w-4 h-4"></i>
      </button>
      <div class="relative flex-1 min-w-0">
        <div id="${filtersContainerId}" data-horizontal-scroll class="flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth py-1"></div>
        <div class="hidden lg:block pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-slate-50 dark:from-slate-950 to-transparent"></div>
        <div class="hidden lg:block pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-slate-50 dark:from-slate-950 to-transparent"></div>
      </div>
      <button type="button" data-action="scroll-strip" data-direction="1" aria-label="Desplazar categorías a la derecha"
        class="hidden lg:flex w-8 h-8 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 items-center justify-center shrink-0 shadow-xs cursor-pointer transition-colors">
        <i data-lucide="chevron-right" class="w-4 h-4"></i>
      </button>
    </div>
  `;
}
