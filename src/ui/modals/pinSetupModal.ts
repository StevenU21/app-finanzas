import { toIsoTimestamp } from '../../domain/shared/dateUtils';
import { generatePinSalt, hashPin, verifyPin } from '../../infrastructure/security/pinCrypto';
import {
  createDefaultAppLockConfig,
  type AppLockConfig,
} from '../../infrastructure/storage/appLockRepository';
import { byId } from '../dom';
import { ModalId } from '../enums';
import type { AppModal, AppViewContext, ViewActionHandler } from '../types';

type PinModalMode = 'setup' | 'change' | 'disable';
type PinModalStep = 'verify-current' | 'enter-new' | 'confirm-new';

const PIN_LENGTH = 4;

export class PinSetupModal implements AppModal {
  readonly modalId = ModalId.PIN_SETUP;
  private mode: PinModalMode = 'setup';
  private step: PinModalStep = 'enter-new';
  private enteredDigits = '';
  private draftNewPin = '';
  private errorMessage = '';
  private isBusy = false;

  renderTemplate(): string {
    const keyClass =
      'w-14 h-14 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-95 text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center justify-center transition-all cursor-pointer tabular-nums';

    return `
      <div id="${ModalId.PIN_SETUP}" data-modal-backdrop="${ModalId.PIN_SETUP}" role="dialog" aria-modal="true" aria-label="Configurar PIN de bloqueo"
        class="fixed inset-0 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs z-50 hidden items-center justify-center p-4 transition-opacity duration-200">
        <div class="modal-panel bg-white dark:bg-slate-900 w-full max-w-xs rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden">
          <div class="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
            <h3 id="pin-modal-title" class="text-sm font-bold text-slate-900 dark:text-slate-100">Configurar PIN</h3>
            <button type="button" data-action="close-modal" data-modal="${ModalId.PIN_SETUP}" aria-label="Cerrar"
              class="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>

          <div class="px-5 py-5 flex flex-col items-center gap-4">
            <p id="pin-modal-subtitle" class="text-xs font-medium text-slate-500 dark:text-slate-400 text-center">
              Crea un PIN de 4 dígitos
            </p>

            <div id="pin-modal-dots" class="flex items-center justify-center gap-3.5 py-1">
              <span class="pin-modal-dot w-3.5 h-3.5 rounded-full border-2 border-slate-300 dark:border-slate-600 transition-all"></span>
              <span class="pin-modal-dot w-3.5 h-3.5 rounded-full border-2 border-slate-300 dark:border-slate-600 transition-all"></span>
              <span class="pin-modal-dot w-3.5 h-3.5 rounded-full border-2 border-slate-300 dark:border-slate-600 transition-all"></span>
              <span class="pin-modal-dot w-3.5 h-3.5 rounded-full border-2 border-slate-300 dark:border-slate-600 transition-all"></span>
            </div>

            <p id="pin-modal-error" class="min-h-4 text-xs font-semibold text-rose-600 dark:text-rose-400 text-center"></p>

            <div class="grid grid-cols-3 gap-3 place-items-center">
              <button type="button" data-action="pin-modal-digit" data-digit="1" class="${keyClass}">1</button>
              <button type="button" data-action="pin-modal-digit" data-digit="2" class="${keyClass}">2</button>
              <button type="button" data-action="pin-modal-digit" data-digit="3" class="${keyClass}">3</button>
              <button type="button" data-action="pin-modal-digit" data-digit="4" class="${keyClass}">4</button>
              <button type="button" data-action="pin-modal-digit" data-digit="5" class="${keyClass}">5</button>
              <button type="button" data-action="pin-modal-digit" data-digit="6" class="${keyClass}">6</button>
              <button type="button" data-action="pin-modal-digit" data-digit="7" class="${keyClass}">7</button>
              <button type="button" data-action="pin-modal-digit" data-digit="8" class="${keyClass}">8</button>
              <button type="button" data-action="pin-modal-digit" data-digit="9" class="${keyClass}">9</button>
              <div class="w-14 h-14"></div>
              <button type="button" data-action="pin-modal-digit" data-digit="0" class="${keyClass}">0</button>
              <button type="button" data-action="pin-modal-backspace" aria-label="Borrar dígito"
                class="w-14 h-14 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 flex items-center justify-center transition-all cursor-pointer">
                <i data-lucide="delete" class="w-5 h-5"></i>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  getActions(): Readonly<Record<string, ViewActionHandler>> {
    return {
      'open-pin-setup': (_el, ctx) => {
        this.openMode('setup', ctx);
      },
      'open-pin-change': (_el, ctx) => {
        this.openMode('change', ctx);
      },
      'open-pin-disable': (_el, ctx) => {
        this.openMode('disable', ctx);
      },
      'pin-modal-digit': (el, ctx) => {
        const digit = el.dataset.digit;
        if (digit && /^\d$/.test(digit)) {
          this.handleDigit(digit, ctx);
        }
      },
      'pin-modal-backspace': () => {
        if (this.isBusy || this.enteredDigits.length === 0) {
          return;
        }
        this.enteredDigits = this.enteredDigits.slice(0, -1);
        this.syncUI();
      },
    };
  }

  private openMode(mode: PinModalMode, ctx: AppViewContext): void {
    this.mode = mode;
    this.step = mode === 'setup' ? 'enter-new' : 'verify-current';
    this.enteredDigits = '';
    this.draftNewPin = '';
    this.errorMessage = '';
    this.isBusy = false;
    ctx.openModal(this.modalId);
    this.syncUI();
  }

  private handleDigit(digit: string, ctx: AppViewContext): void {
    if (this.isBusy || this.enteredDigits.length >= PIN_LENGTH) {
      return;
    }
    this.errorMessage = '';
    this.enteredDigits += digit;
    this.syncUI();

    if (this.enteredDigits.length === PIN_LENGTH) {
      void this.handleStepComplete(ctx);
    }
  }

  private async handleStepComplete(ctx: AppViewContext): Promise<void> {
    this.isBusy = true;
    const pin = this.enteredDigits;
    const currentConfig = ctx.getAppLockConfig();

    try {
      if (this.step === 'verify-current') {
        const ok = await verifyPin(pin, currentConfig.pinSalt, currentConfig.pinHash);
        if (!ok) {
          this.enteredDigits = '';
          this.errorMessage = 'PIN actual incorrecto.';
          return;
        }
        if (this.mode === 'disable') {
          const disabled = createDefaultAppLockConfig();
          await ctx.updateAppLockConfig(disabled);
          ctx.closeModal(this.modalId);
          ctx.showToast('Bloqueo por PIN desactivado');
          return;
        }
        this.enteredDigits = '';
        this.step = 'enter-new';
        return;
      }

      if (this.step === 'enter-new') {
        this.draftNewPin = pin;
        this.enteredDigits = '';
        this.step = 'confirm-new';
        return;
      }

      if (this.step === 'confirm-new') {
        if (pin !== this.draftNewPin) {
          this.enteredDigits = '';
          this.draftNewPin = '';
          this.step = 'enter-new';
          this.errorMessage = 'Los PIN no coinciden. Inténtalo de nuevo.';
          return;
        }
        const pinSalt = generatePinSalt();
        const pinHash = await hashPin(pin, pinSalt);
        const nextConfig: AppLockConfig = {
          enabled: true,
          biometricsEnabled: this.mode === 'change' ? currentConfig.biometricsEnabled : false,
          pinHash,
          pinSalt,
          updatedAt: toIsoTimestamp(),
        };
        await ctx.updateAppLockConfig(nextConfig);
        ctx.closeModal(this.modalId);
        ctx.showToast(this.mode === 'change' ? 'PIN actualizado correctamente' : 'Bloqueo por PIN activado');
      }
    } finally {
      this.isBusy = false;
      this.syncUI();
    }
  }

  private getTitleAndSubtitle(): { readonly title: string; readonly subtitle: string } {
    if (this.mode === 'disable') {
      return {
        title: 'Desactivar bloqueo',
        subtitle: 'Ingresa tu PIN actual para confirmar',
      };
    }
    if (this.step === 'verify-current') {
      return {
        title: 'Cambiar PIN',
        subtitle: 'Ingresa tu PIN actual',
      };
    }
    if (this.step === 'confirm-new') {
      return {
        title: this.mode === 'change' ? 'Cambiar PIN' : 'Configurar PIN',
        subtitle: 'Confirma tu nuevo PIN de 4 dígitos',
      };
    }
    return {
      title: this.mode === 'change' ? 'Cambiar PIN' : 'Configurar PIN',
      subtitle: this.mode === 'change' ? 'Ingresa tu nuevo PIN de 4 dígitos' : 'Crea un PIN de 4 dígitos',
    };
  }

  private syncUI(): void {
    const { title, subtitle } = this.getTitleAndSubtitle();
    byId('pin-modal-title').textContent = title;
    byId('pin-modal-subtitle').textContent = subtitle;
    byId('pin-modal-error').textContent = this.errorMessage;

    const dots = byId('pin-modal-dots').querySelectorAll('.pin-modal-dot');
    dots.forEach((dot, idx) => {
      const filled = idx < this.enteredDigits.length;
      dot.classList.toggle('bg-emerald-600', filled);
      dot.classList.toggle('border-emerald-600', filled);
      dot.classList.toggle('dark:bg-emerald-500', filled);
      dot.classList.toggle('dark:border-emerald-500', filled);
      dot.classList.toggle('scale-110', filled);
      dot.classList.toggle('border-slate-300', !filled);
      dot.classList.toggle('dark:border-slate-600', !filled);
    });
  }
}
