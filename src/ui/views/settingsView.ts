import { AccountService } from '../../domain/accountService';
import { BackupService, type BackupPreview, type StateSummaryCounts } from '../../domain/backupService';
import { BudgetSummaryService } from '../../domain/budgetSummaryService';
import { formatShortDateTime } from '../../domain/dateUtils';
import type { BudgetState } from '../../domain/dtos';
import { ModalId, TabId } from '../../domain/enums';
import { copyTextToClipboard, exportBackupFile } from '../../native/backupBridge';
import { ACCOUNT_TYPE_META_MAP } from '../accountPicker';
import { byId, escapeHtml } from '../dom';
import { renderIcons } from '../icons';
import type { AppView, AppViewContext } from '../types';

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
  private pendingImportState: BudgetState | null = null;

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
    const state = ctx.getState();
    const backupSummaryEl = document.getElementById('backup-current-summary');
    if (backupSummaryEl) {
      const counts = BackupService.buildStateSummaryCounts(state);
      backupSummaryEl.innerHTML = renderBackupCurrentSummaryHtml(counts);
    }

    const archivedSection = document.getElementById('archived-accounts-section');
    const archivedList = document.getElementById('archived-accounts-list');
    if (archivedSection && archivedList) {
      const archived = AccountService.getArchivedAccounts(state);
      archivedSection.classList.toggle('hidden', archived.length === 0);
      archivedList.innerHTML = archived
        .map((acc) => {
          const meta = ACCOUNT_TYPE_META_MAP[acc.type];
          return `
            <div class="flex items-center justify-between gap-2 py-2 border-t border-slate-100 dark:border-slate-800 first:border-t-0">
              <div class="flex items-center gap-2.5 min-w-0">
                <i data-lucide="${meta.icon}" class="w-4 h-4 text-slate-400 shrink-0"></i>
                <div class="min-w-0">
                  <span class="block text-xs font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(acc.name)}</span>
                  <span class="block text-xs text-slate-400">${escapeHtml(meta.label)} · ${acc.currency}</span>
                </div>
              </div>
              <button type="button" data-action="unarchive-account" data-account-id="${escapeHtml(acc.id)}"
                class="min-h-9 px-3 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer shrink-0">
                Reactivar
              </button>
            </div>
          `;
        })
        .join('');
    }
  }

  handleAction(action: string, el: HTMLElement, ctx: AppViewContext): boolean {
    switch (action) {
      case 'unarchive-account': {
        const id = el.dataset.accountId;
        if (!id) {
          return true;
        }
        const result = AccountService.unarchiveAccount(ctx.getState(), id);
        if (!result.ok) {
          ctx.showToast(result.error, true);
          return true;
        }
        ctx.commitState(result.value);
        ctx.markViewsDirty();
        ctx.refreshShell();
        ctx.renderActiveView();
        ctx.showToast('Cuenta reactivada');
        return true;
      }
      case 'export-backup':
        void this.handleExportBackup(ctx);
        return true;
      case 'copy-backup':
        void this.handleCopyBackup(ctx);
        return true;
      case 'validate-pasted-backup': {
        const pasteEl = document.getElementById('backup-paste-input') as HTMLTextAreaElement | null;
        if (pasteEl) {
          this.processImportCandidate(pasteEl.value, 'Texto JSON pegado');
        }
        return true;
      }
      case 'cancel-import-backup':
        this.clearPendingImport();
        return true;
      case 'confirm-import-backup':
        this.handleConfirmImportBackup(ctx);
        return true;
      case 'confirm-reset':
        ctx.resetAllFiltersAndMonth();
        ctx.commitState(BudgetSummaryService.resetBudget(ctx.getState()));
        ctx.closeModal(ModalId.RESET);
        ctx.markViewsDirty();
        ctx.refreshShell();
        ctx.renderActiveView();
        ctx.showToast('Presupuesto reiniciado');
        return true;
      default:
        return false;
    }
  }

  private async handleExportBackup(ctx: AppViewContext): Promise<void> {
    ctx.flushPendingSave();
    try {
      const filename = BackupService.buildBackupFilename(new Date());
      const json = BackupService.serializeBackup(ctx.getState());
      const mode = await exportBackupFile(filename, json);
      ctx.showToast(mode === 'shared' ? 'Respaldo listo para guardar o compartir' : `Descargado: ${filename}`);
    } catch {
      ctx.showToast('No se pudo exportar el respaldo', true);
    }
  }

  private async handleCopyBackup(ctx: AppViewContext): Promise<void> {
    ctx.flushPendingSave();
    const json = BackupService.serializeBackup(ctx.getState());
    const copied = await copyTextToClipboard(json);
    ctx.showToast(copied ? 'JSON de respaldo copiado al portapapeles' : 'No se pudo copiar el respaldo', !copied);
  }

  private processImportCandidate(rawJson: string, sourceName: string): void {
    const result = BackupService.parseAndValidateBackup(rawJson);
    if (!result.ok) {
      this.showImportError(result.error);
      return;
    }

    this.pendingImportState = result.state;
    byId('backup-import-error').classList.add('hidden');
    byId('backup-import-preview-body').innerHTML = renderBackupImportPreviewHtml(result.preview, sourceName);
    byId('backup-import-preview').classList.remove('hidden');
    renderIcons();
  }

  private showImportError(message: string): void {
    this.pendingImportState = null;
    byId('backup-import-preview').classList.add('hidden');
    byId('backup-import-error-msg').textContent = message;
    byId('backup-import-error').classList.remove('hidden');
    renderIcons();
  }

  private clearPendingImport(): void {
    this.pendingImportState = null;
    byId('backup-import-error').classList.add('hidden');
    byId('backup-import-preview').classList.add('hidden');
    const pasteEl = document.getElementById('backup-paste-input') as HTMLTextAreaElement | null;
    if (pasteEl) {
      pasteEl.value = '';
    }
  }

  private handleConfirmImportBackup(ctx: AppViewContext): void {
    if (!this.pendingImportState) {
      return;
    }
    const imported = BackupService.applyLocalDeviceTheme(this.pendingImportState, ctx.getState().theme);
    ctx.resetAllFiltersAndMonth();
    ctx.commitImportedState(imported);
    this.clearPendingImport();
    ctx.markViewsDirty();
    ctx.refreshShell();
    ctx.renderActiveView();
    ctx.showToast('Respaldo importado correctamente');
  }
}
