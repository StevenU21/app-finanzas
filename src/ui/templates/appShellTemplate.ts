import { TabId } from '../../domain/enums';
import { PRIMARY_TABS, SECONDARY_TABS, type TabSpec } from '../navigationManager';

const DESKTOP_NAV_BTN_CLASS =
  'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 data-[active=true]:font-bold data-[active=true]:bg-emerald-50 dark:data-[active=true]:bg-emerald-950/60 data-[active=true]:text-emerald-700 dark:data-[active=true]:text-emerald-300 data-[active=true]:hover:bg-emerald-50 dark:data-[active=true]:hover:bg-emerald-950/60 data-[active=true]:hover:text-emerald-700 dark:data-[active=true]:hover:text-emerald-300 transition-all cursor-pointer';

const MOBILE_NAV_BTN_CLASS =
  'min-h-[52px] flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-2xl text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 data-[active=true]:text-emerald-700 dark:data-[active=true]:text-emerald-400 data-[active=true]:bg-emerald-50 dark:data-[active=true]:bg-emerald-950/60 transition-all duration-200 active:scale-95';

function renderDesktopNavItem(item: TabSpec): string {
  const isHome = item.id === TabId.RESUMEN;
  return `
    <button type="button" data-action="switch-tab" data-tab="${item.id}" id="desktop-nav-${item.id}" data-active="${isHome}"${isHome ? ' aria-current="page"' : ''} class="${DESKTOP_NAV_BTN_CLASS}">
      <span class="flex items-center gap-3">
        <i data-lucide="${item.icon}" class="w-4 h-4 shrink-0"></i>
        <span>${item.navLabel}</span>
      </span>
      ${item.badge ? `<span data-badge="${item.badge.key}" class="hidden ${item.badge.cls} text-xs font-bold px-2 py-0.5 rounded-full">0</span>` : ''}
    </button>
  `;
}

function renderMobileNavItem(item: TabSpec): string {
  const isHome = item.id === TabId.RESUMEN;
  return `
    <button type="button" data-action="switch-tab" data-tab="${item.id}" id="nav-${item.id}" data-active="${isHome}"${isHome ? ' aria-current="page"' : ''} class="${MOBILE_NAV_BTN_CLASS}">
      <i data-lucide="${item.icon}" class="w-5 h-5"></i>
      <span class="text-xs font-semibold leading-tight">${item.navLabel}</span>
    </button>
  `;
}

export function renderAppShellHtml(viewsHtml: string, modalsHtml: string): string {
  return `
    <div id="toast" class="fixed top-16 lg:top-6 left-1/2 -translate-x-1/2 z-50 transform -translate-y-10 opacity-0 transition-all duration-300 pointer-events-none w-max max-w-[90vw]">
      <div id="toast-pill" class="bg-slate-900/95 dark:bg-slate-800/95 border border-transparent dark:border-slate-700 backdrop-blur-md text-white px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 text-xs font-semibold transition-colors">
        <span id="toast-icon-ok" class="flex items-center shrink-0">
          <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-400"></i>
        </span>
        <span id="toast-icon-err" class="hidden items-center shrink-0">
          <i data-lucide="alert-triangle" class="w-4 h-4 text-rose-400"></i>
        </span>
        <span id="toast-msg" class="truncate">Mensaje</span>
        <button type="button" id="toast-undo-btn" data-action="toast-undo"
          class="hidden ml-1 px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-emerald-300 text-xs font-bold shrink-0 transition-colors cursor-pointer">
          Deshacer
        </button>
      </div>
    </div>

    <div class="w-full max-w-lg md:max-w-2xl lg:max-w-none mx-auto lg:mx-0 bg-slate-50 dark:bg-slate-950 h-full flex flex-col lg:flex-row shadow-2xl lg:shadow-none relative overflow-hidden md:border-x md:border-slate-200 dark:md:border-slate-800 lg:border-0">
      <aside class="hidden lg:flex lg:flex-col lg:w-60 xl:w-64 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 shrink-0 z-20 transition-colors duration-200">
        <div class="h-16 px-5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3 shrink-0">
          <div class="bg-emerald-600 text-white p-2 rounded-xl shadow-xs">
            <i data-lucide="piggy-bank" class="w-5 h-5"></i>
          </div>
          <div class="min-w-0">
            <span class="block font-extrabold text-base tracking-tight text-slate-900 dark:text-slate-100 leading-tight">FinanzaMeta</span>
          </div>
        </div>

        <nav class="p-3 space-y-1 flex-1 overflow-y-auto" aria-label="Navegación principal">
          ${PRIMARY_TABS.map(renderDesktopNavItem).join('')}
          <div class="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 space-y-1">
            ${SECONDARY_TABS.map(renderDesktopNavItem).join('')}
          </div>
        </nav>

        <div class="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 shrink-0">
          <p class="text-xs text-slate-400">Almacenamiento local · <span data-current-month-label>--</span></p>
        </div>
      </aside>

      <div class="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header class="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-4 lg:px-8 pt-safe min-h-14 lg:h-16 flex items-center justify-between gap-4 shrink-0 z-20 transition-colors duration-200">
          <div class="flex items-center gap-3 h-14 lg:h-auto min-w-0">
            <div class="flex items-center gap-2 lg:hidden">
              <button type="button" id="btn-back" data-action="go-back" title="Regresar" aria-label="Regresar"
                class="hidden w-11 h-11 -ml-2 items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 active:scale-90 active:bg-slate-100 dark:active:bg-slate-800 rounded-xl transition-all cursor-pointer">
                <i data-lucide="arrow-left" class="w-5 h-5"></i>
              </button>
              <div id="app-logo" class="bg-emerald-600 text-white p-1.5 rounded-xl shadow-xs transition-all">
                <i data-lucide="piggy-bank" class="w-5 h-5"></i>
              </div>
            </div>
            <div class="min-w-0">
              <h1 id="header-title" class="font-extrabold text-base lg:text-lg tracking-tight text-slate-900 dark:text-slate-100 truncate leading-tight">FinanzaMeta</h1>
              <span id="header-subtitle" class="hidden lg:block text-xs text-slate-400 font-medium leading-tight"></span>
            </div>
          </div>

          <div class="flex items-center gap-2 lg:gap-2.5 shrink-0">
            <div class="hidden lg:flex items-center gap-2">
              <button type="button" data-action="open-modal" data-modal="modal-add-variable-income"
                class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 transition-colors cursor-pointer">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>Ingreso</span>
              </button>
              <button type="button" data-action="open-modal" data-modal="modal-add-daily-expense"
                class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors cursor-pointer">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>Gasto</span>
              </button>
            </div>

            <span class="hidden lg:block h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5"></span>

            <button type="button" data-action="open-modal" data-modal="modal-exchange-rate" title="Editar tasa de cambio"
              class="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer">
              <i data-lucide="arrow-left-right" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"></i>
              <span data-exchange-rate-label>1 $ = C$ 36.6243</span>
            </button>
            <div class="bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl flex items-center border border-slate-200/80 dark:border-slate-700">
              <button type="button" id="btn-nio" data-action="set-currency" data-currency="NIO" data-currency-btn="NIO" data-active="true" aria-pressed="true"
                class="min-h-10 min-w-11 px-3 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 data-[active=true]:bg-white dark:data-[active=true]:bg-slate-700 data-[active=true]:text-emerald-700 dark:data-[active=true]:text-emerald-300 data-[active=true]:shadow-xs cursor-pointer">
                C$
              </button>
              <button type="button" id="btn-usd" data-action="set-currency" data-currency="USD" data-currency-btn="USD" data-active="false" aria-pressed="false"
                class="min-h-10 min-w-11 px-3 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 data-[active=true]:bg-white dark:data-[active=true]:bg-slate-700 data-[active=true]:text-emerald-700 dark:data-[active=true]:text-emerald-300 data-[active=true]:shadow-xs cursor-pointer">
                $
              </button>
            </div>
            <button type="button" id="btn-header-settings" data-action="switch-tab" data-tab="configuracion" data-active="false" title="Configuración y respaldos" aria-label="Configuración y respaldos"
              class="lg:hidden w-11 h-11 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-800 border border-transparent data-[active=true]:text-emerald-700 dark:data-[active=true]:text-emerald-300 data-[active=true]:bg-emerald-50 dark:data-[active=true]:bg-emerald-950/60 data-[active=true]:border-emerald-200 dark:data-[active=true]:border-emerald-800/70 rounded-xl transition-colors cursor-pointer">
              <i data-lucide="settings" class="w-5 h-5"></i>
            </button>
          </div>
        </header>

        <main class="flex-1 overflow-y-auto no-scrollbar pb-6 lg:pb-10">
          <div class="w-full lg:max-w-6xl lg:mx-auto">
            ${viewsHtml}
          </div>
        </main>

        <nav aria-label="Navegación principal móvil" class="lg:hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-1.5 pt-1.5 pb-safe shrink-0 z-20 transition-colors duration-200">
          <div class="grid grid-cols-5 gap-0.5">
            ${PRIMARY_TABS.map(renderMobileNavItem).join('')}
          </div>
        </nav>
      </div>

      ${modalsHtml}
    </div>
  `;
}
