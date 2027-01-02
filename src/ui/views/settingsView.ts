import type { BackupBundle } from '../../domain/ledger/entities';
import { formatShortDateTime } from '../../domain/shared/dateUtils';
import { copyTextToClipboard, exportBackupFile } from '../../infrastructure/native/backupBridge';
import { authenticateWithBiometrics } from '../../infrastructure/native/biometricBridge';
import { toIsoTimestamp } from '../../domain/shared/dateUtils';
import {
  BackupCodec,
  type BackupPreview,
  type StateSummaryCounts,
} from '../../infrastructure/storage/backupCodec';
import { byId, escapeHtml } from '../dom';
import { ModalId, TabId } from '../enums';
import { renderIcons } from '../icons';
import type { AppView, AppViewContext, ViewActionHandler } from '../types';

export function renderBackupCurrentSummaryHtml(counts: StateSummaryCounts): string {
  const items = [
    { label: 'Cuentas', value: counts.accounts, cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
    { label: 'Traslados', value: counts.transfers, cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
    { label: 'Ingresos', value: counts.incomes, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70' },
    { label: 'Gastos', value: counts.expenses, cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70' },
    { label: 'Metas', value: counts.goals, cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70' },
    { label: 'Abonos', value: counts.totalContributions, cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  ];

  return items
    .map(
      (item) => `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${item.cls}">
          <span>${escapeHtml(item.label)}:</span>
          <strong class="tabular-nums">${item.value}</strong>
        </span>
      `,
    )
    .join('');
}

export function renderBackupImportPreviewHtml(preview: BackupPreview, sourceName: string): string {
  const exportedLabel = preview.exportedAt ? formatShortDateTime(preview.exportedAt) : 'Sin fecha';
  const c = preview.counts;
  return `
    <div class="space-y-2.5">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <i data-lucide="shield-check" class="w-4 h-4 shrink-0"></i>
            <span>Respaldo válido listo para importar</span>
          </p>
          <p class="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">${escapeHtml(sourceName)} · Exportado: ${escapeHtml(exportedLabel)}</p>
        </div>
        <span class="text-xs font-bold px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 shrink-0">
          ${escapeHtml(preview.displayCurrency)} · C$ ${escapeHtml(preview.exchangeRateNioPerUsd)}
        </span>
      </div>
      <div class="grid grid-cols-3 gap-1.5 text-xs">
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-xs">Cuentas</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.accounts}</strong>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-xs">Traslados</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.transfers}</strong>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-xs">Ingresos</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.incomes}</strong>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-xs">Gastos</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.expenses}</strong>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-xs">Metas</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.goals}</strong>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-1.5">
          <span class="text-slate-400 block text-xs">Abonos</span>
          <strong class="text-slate-900 dark:text-slate-100 tabular-nums">${c.totalContributions}</strong>
        </div>
      </div>
    </div>
  `;
}

export class SettingsView implements AppView {
  readonly tabId = TabId.CONFIGURACION;
  private pendingImportBundle: BackupBundle | null = null;

  renderTemplate(): string {
    return `
      <section id="view-${TabId.CONFIGURACION}" class="hidden p-4 lg:p-8 space-y-5 lg:space-y-6">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-7 space-y-5">
            <div class="flex items-center gap-2.5 px-0.5">
              <div class="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-center shrink-0">
                <i data-lucide="hard-drive" class="w-4 h-4"></i>
              </div>
              <div>
                <h2 class="text-sm font-extrabold text-slate-900 dark:text-slate-100">Respaldos</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">Exporta o importa tus datos en formato <code class="px-1 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px]">.json</code> para moverlos entre dispositivos sin internet.</p>
              </div>
            </div>

            <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
              <div class="space-y-1">
                <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <i data-lucide="file-json" class="w-4 h-4 text-emerald-600 dark:text-emerald-400"></i>
                  <span>Exportar Respaldo</span>
                </h3>
                <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Genera un archivo completo con tus ingresos, gastos, metas, abonos y configuración de moneda.
                </p>
              </div>
              <div id="backup-current-summary" class="flex flex-wrap gap-1.5"></div>
              <div class="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button type="button" data-action="export-backup"
                  class="inline-flex items-center justify-center gap-2 h-11 px-5 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-all cursor-pointer">
                  <i data-lucide="download" class="w-4 h-4"></i>
                  <span>Exportar respaldo (.json)</span>
                </button>
                <button type="button" data-action="copy-backup"
                  class="inline-flex items-center justify-center gap-2 h-11 px-4 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold rounded-xl transition-colors cursor-pointer">
                  <i data-lucide="copy" class="w-4 h-4"></i>
                  <span>Copiar JSON</span>
                </button>
              </div>
            </div>

            <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
              <div class="space-y-1">
                <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <i data-lucide="upload" class="w-4 h-4 text-slate-700 dark:text-slate-300"></i>
                  <span>Importar Respaldo</span>
                </h3>
                <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Selecciona un respaldo previo de FinanzaMeta. Podrás revisar el resumen antes de reemplazar tus datos actuales.
                </p>
              </div>

              <label for="backup-file-input"
                class="flex flex-col items-center justify-center gap-2 px-4 py-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-400 dark:hover:border-emerald-600 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors cursor-pointer text-center">
                <div class="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
                  <i data-lucide="upload" class="w-5 h-5"></i>
                </div>
                <div>
                  <span class="block text-xs font-bold text-slate-800 dark:text-slate-100">Seleccionar archivo .json</span>
                  <span class="block text-[11px] text-slate-400 mt-0.5">Se validará antes de aplicar cualquier cambio</span>
                </div>
                <input type="file" id="backup-file-input" accept=".json,application/json" class="hidden">
              </label>

              <details class="group rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 overflow-hidden">
                <summary class="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer list-none flex items-center justify-between">
                  <span>O pegar respaldo JSON manualmente</span>
                  <i data-lucide="chevron-right" class="w-4 h-4 text-slate-400 transition-transform group-open:rotate-90"></i>
                </summary>
                <div class="px-4 pb-4 pt-2 space-y-2.5 border-t border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <textarea id="backup-paste-input" rows="4" placeholder='{"app":"FinanzaMeta","backupVersion":1,...}'
                    class="w-full px-3 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 outline-none resize-y"></textarea>
                  <div class="flex justify-end">
                    <button type="button" data-action="validate-pasted-backup"
                      class="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer">
                      <i data-lucide="shield-check" class="w-3.5 h-3.5"></i>
                      <span>Validar JSON</span>
                    </button>
                  </div>
                </div>
              </details>

              <div id="backup-import-error" class="hidden rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 font-semibold flex items-start gap-2">
                <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0 mt-0.5"></i>
                <span id="backup-import-error-msg">Error al validar el archivo.</span>
              </div>

              <div id="backup-import-preview" class="hidden rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/40 p-4 space-y-3">
                <div id="backup-import-preview-body"></div>
                <p class="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/70 rounded-lg px-3 py-2 font-medium">
                  Al confirmar, se reemplazarán todos los datos actuales en este dispositivo por los del respaldo.
                </p>
                <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                  <button type="button" data-action="cancel-import-backup"
                    class="px-4 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition-colors cursor-pointer">
                    Cancelar
                  </button>
                  <button type="button" data-action="confirm-import-backup"
                    class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer">
                    Confirmar e importar
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div class="lg:col-span-5 space-y-5">
            <div class="flex items-center gap-2.5 px-0.5">
              <div class="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                <i data-lucide="settings" class="w-4 h-4"></i>
              </div>
              <div>
                <h2 class="text-sm font-extrabold text-slate-900 dark:text-slate-100">Preferencias</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">Apariencia, moneda visual, tasa de cambio y mantenimiento.</p>
              </div>
            </div>

            <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
              <div class="space-y-1">
                <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">Apariencia</h3>
                <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Elige entre tema claro u oscuro. Tu preferencia se guarda automáticamente.
                </p>
              </div>
              <div class="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl grid grid-cols-2 gap-1 border border-slate-200/80 dark:border-slate-700">
                <button type="button" data-action="set-theme" data-theme="light" data-theme-btn="light" data-active="true" aria-pressed="true"
                  class="py-2 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 data-[active=true]:bg-white dark:data-[active=true]:bg-slate-700 data-[active=true]:text-emerald-700 dark:data-[active=true]:text-emerald-300 data-[active=true]:shadow-xs flex items-center justify-center gap-1.5 cursor-pointer">
                  <i data-lucide="sun" class="w-3.5 h-3.5"></i>
                  <span>Claro</span>
                </button>
                <button type="button" data-action="set-theme" data-theme="dark" data-theme-btn="dark" data-active="false" aria-pressed="false"
                  class="py-2 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 data-[active=true]:bg-white dark:data-[active=true]:bg-slate-700 data-[active=true]:text-emerald-700 dark:data-[active=true]:text-emerald-300 data-[active=true]:shadow-xs flex items-center justify-center gap-1.5 cursor-pointer">
                  <i data-lucide="moon" class="w-3.5 h-3.5"></i>
                  <span>Oscuro</span>
                </button>
              </div>
            </div>

            <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
              <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">Moneda y Tasa de Cambio</h3>
              <div class="space-y-2">
                <span class="text-xs font-semibold text-slate-600 dark:text-slate-300 block">Moneda activa</span>
                <div class="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl grid grid-cols-2 gap-1 border border-slate-200/80 dark:border-slate-700">
                  <button type="button" data-action="set-currency" data-currency="NIO" data-currency-btn="NIO" data-active="true" aria-pressed="true"
                    class="py-2 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 data-[active=true]:bg-white dark:data-[active=true]:bg-slate-700 data-[active=true]:text-emerald-700 dark:data-[active=true]:text-emerald-300 data-[active=true]:shadow-xs cursor-pointer">
                    Córdobas (C$)
                  </button>
                  <button type="button" data-action="set-currency" data-currency="USD" data-currency-btn="USD" data-active="false" aria-pressed="false"
                    class="py-2 rounded-lg text-xs font-bold transition-all text-slate-500 dark:text-slate-400 data-[active=true]:bg-white dark:data-[active=true]:bg-slate-700 data-[active=true]:text-emerald-700 dark:data-[active=true]:text-emerald-300 data-[active=true]:shadow-xs cursor-pointer">
                    Dólares ($)
                  </button>
                </div>
              </div>
              <div class="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <span class="text-[11px] font-medium text-slate-400 block">Tasa actual</span>
                  <span data-exchange-rate-label class="text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">1 $ = C$ 36.6243</span>
                </div>
                <button type="button" data-action="open-modal" data-modal="${ModalId.EXCHANGE_RATE}"
                  class="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition-colors cursor-pointer">
                  <i data-lucide="arrow-left-right" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"></i>
                  <span>Cambiar tasa</span>
                </button>
              </div>
            </div>

            <div id="security-lock-panel" class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3.5">
              <div class="flex items-start justify-between gap-3">
                <div class="space-y-1 min-w-0">
                  <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <i data-lucide="lock" class="w-4 h-4 text-emerald-600 dark:text-emerald-400"></i>
                    <span>Seguridad y Privacidad</span>
                  </h3>
                  <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Protege el acceso a tus saldos con un PIN de 4 dígitos y huella biométrica opcional en Android.
                  </p>
                </div>
                <span id="security-lock-badge" class="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  Desactivado
                </span>
              </div>
              <div id="security-lock-actions" class="space-y-2.5 pt-1"></div>
            </div>

            <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-rose-200/80 dark:border-rose-900/70 shadow-xs space-y-3">
              <div class="space-y-1">
                <h3 class="text-sm font-bold text-rose-700 dark:text-rose-400 flex items-center gap-2">
                  <i data-lucide="alert-triangle" class="w-4 h-4"></i>
                  <span>Zona de peligro</span>
                </h3>
                <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Borra todos los ingresos, gastos y metas guardados localmente en este dispositivo. Recomendamos exportar un respaldo antes.
                </p>
              </div>
              <button type="button" data-action="open-modal" data-modal="${ModalId.RESET}"
                class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-xs font-bold rounded-xl transition-colors cursor-pointer">
                <i data-lucide="rotate-ccw" class="w-4 h-4"></i>
                <span>Reiniciar todos los datos</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  bindEvents(ctx: AppViewContext): void {
    const backupFileInput = document.getElementById('backup-file-input') as HTMLInputElement | null;
    backupFileInput?.addEventListener('change', async () => {
      const file = backupFileInput.files?.[0];
      if (!file) {
        return;
      }
      try {
        const text = await file.text();
        this.processImportCandidate(text, file.name);
      } catch {
        this.showImportError('No se pudo leer el archivo seleccionado.');
      } finally {
        backupFileInput.value = '';
      }
    });

    void ctx;
  }

  render(ctx: AppViewContext): void {
    const backupSummaryEl = document.getElementById('backup-current-summary');
    if (backupSummaryEl) {
      const counts = BackupCodec.buildStateSummaryCounts(ctx.getLedger());
      backupSummaryEl.innerHTML = renderBackupCurrentSummaryHtml(counts);
    }
    this.renderSecurityPanel(ctx);
  }

  getActions(): Readonly<Record<string, ViewActionHandler>> {
    return {
      'lock-app-now': (_el, ctx) => {
        ctx.lockAppNow();
      },
      'toggle-biometric-lock': (_el, ctx) => {
        void this.handleToggleBiometrics(ctx);
      },
      'export-backup': (_el, ctx) => {
        void this.handleExportBackup(ctx);
      },
      'copy-backup': (_el, ctx) => {
        void this.handleCopyBackup(ctx);
      },
      'validate-pasted-backup': () => {
        const pasteEl = document.getElementById('backup-paste-input') as HTMLTextAreaElement | null;
        if (pasteEl) {
          this.processImportCandidate(pasteEl.value, 'Texto JSON pegado');
        }
      },
      'cancel-import-backup': () => {
        this.clearPendingImport();
      },
      'confirm-import-backup': (_el, ctx) => {
        this.handleConfirmImportBackup(ctx);
      },
    };
  }

  private renderSecurityPanel(ctx: AppViewContext): void {
    const badgeEl = document.getElementById('security-lock-badge');
    const actionsEl = document.getElementById('security-lock-actions');
    if (!badgeEl || !actionsEl) {
      return;
    }

    const config = ctx.getAppLockConfig();
    const bioAvailable = ctx.isBiometricAvailable();

    if (config.enabled) {
      badgeEl.textContent = 'Activo';
      badgeEl.className =
        'shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70';

      const bioHtml = bioAvailable
        ? `<button type="button" data-action="toggle-biometric-lock" aria-pressed="${config.biometricsEnabled}"
            class="w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer">
            <span class="flex items-center gap-2.5 min-w-0">
              <i data-lucide="fingerprint" class="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"></i>
              <span class="text-xs font-bold text-slate-800 dark:text-slate-100">Desbloqueo biométrico</span>
            </span>
            <span class="text-[11px] font-bold px-2 py-0.5 rounded-full ${
              config.biometricsEnabled
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
            }">${config.biometricsEnabled ? 'ON' : 'OFF'}</span>
          </button>`
        : `<p class="text-[11px] text-slate-400 flex items-center gap-1.5">
            <i data-lucide="fingerprint" class="w-3.5 h-3.5 shrink-0"></i>
            <span>Biometría disponible en la app Android con huella o rostro configurado.</span>
          </p>`;

      actionsEl.innerHTML = `
        ${bioHtml}
        <div class="grid grid-cols-2 gap-2">
          <button type="button" data-action="open-pin-change"
            class="min-h-10 px-3 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition-colors cursor-pointer">
            Cambiar PIN
          </button>
          <button type="button" data-action="lock-app-now"
            class="min-h-10 px-3 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
            <i data-lucide="lock" class="w-3.5 h-3.5"></i>
            <span>Bloquear ahora</span>
          </button>
        </div>
        <button type="button" data-action="open-pin-disable"
          class="w-full min-h-9 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-colors cursor-pointer">
          Desactivar bloqueo
        </button>
      `;
    } else {
      badgeEl.textContent = 'Desactivado';
      badgeEl.className =
        'shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
      actionsEl.innerHTML = `
        <button type="button" data-action="open-pin-setup"
          class="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition-colors cursor-pointer">
          <i data-lucide="lock" class="w-4 h-4"></i>
          <span>Activar bloqueo con PIN</span>
        </button>
      `;
    }
  }

  private async handleToggleBiometrics(ctx: AppViewContext): Promise<void> {
    const config = ctx.getAppLockConfig();
    if (!config.enabled || !ctx.isBiometricAvailable()) {
      return;
    }

    if (config.biometricsEnabled) {
      await ctx.updateAppLockConfig({
        ...config,
        biometricsEnabled: false,
        updatedAt: toIsoTimestamp(),
      });
      ctx.showToast('Desbloqueo biométrico desactivado');
      return;
    }

    ctx.setBiometricPromptInFlight(true);
    try {
      const result = await authenticateWithBiometrics({
        title: 'Activar biometría',
        subtitle: 'Confirma tu identidad para habilitar el desbloqueo biométrico',
        negativeButtonText: 'Cancelar',
      });
      if (!result.verified) {
        if (result.reason !== 'cancelled') {
          ctx.showToast('No se pudo verificar la biometría.', true);
        }
        return;
      }
    } finally {
      ctx.setBiometricPromptInFlight(false);
    }

    await ctx.updateAppLockConfig({
      ...config,
      biometricsEnabled: true,
      updatedAt: toIsoTimestamp(),
    });
    ctx.showToast('Desbloqueo biométrico activado');
  }

  private async handleExportBackup(ctx: AppViewContext): Promise<void> {
    ctx.flushPendingSave();
    try {
      const filename = BackupCodec.buildBackupFilename(new Date());
      const prefs = ctx.getPreferences();
      const json = BackupCodec.serializeBackup(ctx.getLedger(), {
        displayCurrency: prefs.displayCurrency,
        exchangeRateNioPerUsd: prefs.exchangeRateNioPerUsd,
      });
      const mode = await exportBackupFile(filename, json);
      ctx.showToast(mode === 'shared' ? 'Respaldo listo para guardar o compartir' : `Descargado: ${filename}`);
    } catch {
      ctx.showToast('No se pudo exportar el respaldo', true);
    }
  }

  private async handleCopyBackup(ctx: AppViewContext): Promise<void> {
    ctx.flushPendingSave();
    const prefs = ctx.getPreferences();
    const json = BackupCodec.serializeBackup(ctx.getLedger(), {
      displayCurrency: prefs.displayCurrency,
      exchangeRateNioPerUsd: prefs.exchangeRateNioPerUsd,
    });
    const copied = await copyTextToClipboard(json);
    ctx.showToast(copied ? 'JSON de respaldo copiado al portapapeles' : 'No se pudo copiar el respaldo', !copied);
  }

  private processImportCandidate(rawJson: string, sourceName: string): void {
    const result = BackupCodec.parseAndValidateBackup(rawJson);
    if (!result.ok) {
      this.showImportError(result.error);
      return;
    }

    this.pendingImportBundle = result.bundle;
    byId('backup-import-error').classList.add('hidden');
    const previewBody = byId('backup-import-preview-body');
    previewBody.innerHTML = renderBackupImportPreviewHtml(result.preview, sourceName);
    byId('backup-import-preview').classList.remove('hidden');
    renderIcons(previewBody);
  }

  private showImportError(message: string): void {
    this.pendingImportBundle = null;
    byId('backup-import-preview').classList.add('hidden');
    byId('backup-import-error-msg').textContent = message;
    const errorBox = byId('backup-import-error');
    errorBox.classList.remove('hidden');
    renderIcons(errorBox);
  }

  private clearPendingImport(): void {
    this.pendingImportBundle = null;
    byId('backup-import-error').classList.add('hidden');
    byId('backup-import-preview').classList.add('hidden');
    const pasteEl = document.getElementById('backup-paste-input') as HTMLTextAreaElement | null;
    if (pasteEl) {
      pasteEl.value = '';
    }
  }

  private handleConfirmImportBackup(ctx: AppViewContext): void {
    if (!this.pendingImportBundle) {
      return;
    }
    const { ledger, settings } = this.pendingImportBundle;
    // Local device theme stays untouched naturally because backups never contain theme
    const nextPreferences = {
      ...ctx.getPreferences(),
      displayCurrency: settings.displayCurrency,
      exchangeRateNioPerUsd: settings.exchangeRateNioPerUsd,
      updatedAt: toIsoTimestamp(),
    };
    ctx.resetAllFiltersAndMonth();
    this.clearPendingImport();
    ctx.replaceAll(ledger, nextPreferences);
    ctx.showToast('Respaldo importado correctamente');
  }
}
