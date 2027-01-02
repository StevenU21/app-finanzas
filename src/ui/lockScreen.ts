import { authenticateWithBiometrics } from '../infrastructure/native/biometricBridge';
import { verifyPin } from '../infrastructure/security/pinCrypto';
import type { AppLockConfig } from '../infrastructure/storage/appLockRepository';
import { renderIcons } from './icons';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30_000;
const PIN_LENGTH = 4;

export interface LockScreenCallbacks {
  readonly getConfig: () => AppLockConfig;
  readonly isBiometricAvailable: () => boolean;
  readonly onBiometricPromptStateChange: (inFlight: boolean) => void;
  readonly onUnlock: () => void;
}

export class LockScreen {
  private overlayEl: HTMLElement | null = null;
  private locked = false;
  private enteredDigits = '';
  private failedAttempts = 0;
  private lockoutUntilMs = 0;
  private lockoutTimerId: number | null = null;
  private isVerifying = false;
  private errorMessage = '';
  private readonly handleKeydownBound: (event: KeyboardEvent) => void;

  constructor(private readonly callbacks: LockScreenCallbacks) {
    this.handleKeydownBound = (event) => this.handleKeydown(event);
  }

  mount(): void {
    const existing = document.getElementById('app-lock-overlay');
    if (existing) {
      this.overlayEl = existing;
      return;
    }

    const overlay = document.createElement('div');
    overlay.id = 'app-lock-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Pantalla de bloqueo');
    overlay.className =
      'fixed inset-0 z-[100] hidden flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 px-6 py-8 select-none';
    overlay.innerHTML = this.renderInnerHtml();

    overlay.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-lock-key]');
      if (!target) {
        return;
      }
      const key = target.dataset.lockKey;
      if (!key) {
        return;
      }
      if (key === 'backspace') {
        this.handleBackspace();
      } else if (key === 'biometric') {
        void this.promptBiometrics();
      } else if (/^\d$/.test(key)) {
        this.handleDigit(key);
      }
    });

    document.body.appendChild(overlay);
    this.overlayEl = overlay;
    renderIcons(overlay);
    document.addEventListener('keydown', this.handleKeydownBound);
  }

  isLocked(): boolean {
    return this.locked;
  }

  lock(autoPromptBiometrics = true): void {
    const config = this.callbacks.getConfig();
    if (!config.enabled) {
      return;
    }
    this.mount();
    const alreadyLocked = this.locked;
    this.locked = true;
    this.enteredDigits = '';
    this.errorMessage = '';
    this.isVerifying = false;

    const appRoot = document.getElementById('app-root');
    if (appRoot) {
      appRoot.setAttribute('aria-hidden', 'true');
    }

    if (this.overlayEl) {
      this.overlayEl.classList.remove('hidden');
      this.overlayEl.classList.add('flex');
      this.syncUI();
    }

    if (
      autoPromptBiometrics &&
      !alreadyLocked &&
      config.biometricsEnabled &&
      this.callbacks.isBiometricAvailable()
    ) {
      window.requestAnimationFrame(() => {
        if (this.locked) {
          void this.promptBiometrics();
        }
      });
    }
  }

  unlock(): void {
    this.locked = false;
    this.enteredDigits = '';
    this.errorMessage = '';
    this.failedAttempts = 0;
    this.lockoutUntilMs = 0;
    this.isVerifying = false;
    this.clearLockoutTimer();

    const appRoot = document.getElementById('app-root');
    if (appRoot) {
      appRoot.removeAttribute('aria-hidden');
    }

    if (this.overlayEl) {
      this.overlayEl.classList.add('hidden');
      this.overlayEl.classList.remove('flex');
    }

    this.callbacks.onUnlock();
  }

  private renderInnerHtml(): string {
    const digitButtonClass =
      'w-16 h-16 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 text-2xl font-bold text-slate-900 dark:text-slate-100 shadow-xs flex items-center justify-center transition-all cursor-pointer tabular-nums';

    return `
      <div class="w-full max-w-xs flex flex-col items-center gap-6">
        <div class="flex flex-col items-center gap-2.5 text-center">
          <div class="w-14 h-14 rounded-2xl bg-emerald-600 text-white shadow-sm flex items-center justify-center">
            <i data-lucide="lock" class="w-7 h-7"></i>
          </div>
          <div>
            <h1 class="text-xl font-extrabold text-slate-900 dark:text-slate-100">FinanzaMeta</h1>
            <p class="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">Ingresa tu PIN para desbloquear</p>
          </div>
        </div>

        <div id="lock-pin-dots" class="flex items-center justify-center gap-4 py-1" aria-live="polite">
          <span class="lock-dot w-3.5 h-3.5 rounded-full border-2 border-slate-300 dark:border-slate-600 transition-all"></span>
          <span class="lock-dot w-3.5 h-3.5 rounded-full border-2 border-slate-300 dark:border-slate-600 transition-all"></span>
          <span class="lock-dot w-3.5 h-3.5 rounded-full border-2 border-slate-300 dark:border-slate-600 transition-all"></span>
          <span class="lock-dot w-3.5 h-3.5 rounded-full border-2 border-slate-300 dark:border-slate-600 transition-all"></span>
        </div>

        <p id="lock-error-msg" class="min-h-5 text-xs font-semibold text-rose-600 dark:text-rose-400 text-center"></p>

        <div class="grid grid-cols-3 gap-4 place-items-center">
          <button type="button" data-lock-key="1" class="${digitButtonClass}">1</button>
          <button type="button" data-lock-key="2" class="${digitButtonClass}">2</button>
          <button type="button" data-lock-key="3" class="${digitButtonClass}">3</button>
          <button type="button" data-lock-key="4" class="${digitButtonClass}">4</button>
          <button type="button" data-lock-key="5" class="${digitButtonClass}">5</button>
          <button type="button" data-lock-key="6" class="${digitButtonClass}">6</button>
          <button type="button" data-lock-key="7" class="${digitButtonClass}">7</button>
          <button type="button" data-lock-key="8" class="${digitButtonClass}">8</button>
          <button type="button" data-lock-key="9" class="${digitButtonClass}">9</button>
          <div class="w-16 h-16 flex items-center justify-center">
            <button type="button" id="lock-biometric-btn" data-lock-key="biometric" aria-label="Desbloquear con huella o biometría"
              class="hidden w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 active:scale-95 flex items-center justify-center transition-all cursor-pointer">
              <i data-lucide="fingerprint" class="w-7 h-7"></i>
            </button>
          </div>
          <button type="button" data-lock-key="0" class="${digitButtonClass}">0</button>
          <button type="button" data-lock-key="backspace" aria-label="Borrar dígito"
            class="w-16 h-16 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 active:scale-95 flex items-center justify-center transition-all cursor-pointer">
            <i data-lucide="delete" class="w-6 h-6"></i>
          </button>
        </div>
      </div>
    `;
  }

  private handleKeydown(event: KeyboardEvent): void {
    if (!this.locked) {
      return;
    }
    if (/^\d$/.test(event.key)) {
      event.preventDefault();
      this.handleDigit(event.key);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      this.handleBackspace();
    }
  }

  private isLockedOut(): boolean {
    return Date.now() < this.lockoutUntilMs;
  }

  private handleDigit(digit: string): void {
    if (!this.locked || this.isVerifying || this.isLockedOut()) {
      return;
    }
    if (this.enteredDigits.length >= PIN_LENGTH) {
      return;
    }
    this.errorMessage = '';
    this.enteredDigits += digit;
    this.syncUI();

    if (this.enteredDigits.length === PIN_LENGTH) {
      void this.verifyEnteredPin();
    }
  }

  private handleBackspace(): void {
    if (!this.locked || this.isVerifying || this.enteredDigits.length === 0) {
      return;
    }
    this.enteredDigits = this.enteredDigits.slice(0, -1);
    this.syncUI();
  }

  private async verifyEnteredPin(): Promise<void> {
    this.isVerifying = true;
    const candidate = this.enteredDigits;
    const config = this.callbacks.getConfig();
    const ok = await verifyPin(candidate, config.pinSalt, config.pinHash);
    this.isVerifying = false;

    if (!this.locked) {
      return;
    }

    if (ok) {
      this.unlock();
      return;
    }

    this.enteredDigits = '';
    this.failedAttempts += 1;
    if (this.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      this.lockoutUntilMs = Date.now() + LOCKOUT_DURATION_MS;
      this.failedAttempts = 0;
      this.startLockoutTimer();
    } else {
      const remaining = MAX_FAILED_ATTEMPTS - this.failedAttempts;
      this.errorMessage = `PIN incorrecto. ${remaining} ${remaining === 1 ? 'intento restante' : 'intentos restantes'}.`;
    }
    this.syncUI();
  }

  private startLockoutTimer(): void {
    this.clearLockoutTimer();
    this.updateLockoutMessage();
    this.lockoutTimerId = window.setInterval(() => {
      if (!this.isLockedOut()) {
        this.clearLockoutTimer();
        this.errorMessage = '';
        this.syncUI();
        return;
      }
      this.updateLockoutMessage();
    }, 1000);
  }

  private updateLockoutMessage(): void {
    const secs = Math.max(1, Math.ceil((this.lockoutUntilMs - Date.now()) / 1000));
    this.errorMessage = `Demasiados intentos. Espera ${secs} s.`;
    const errorEl = this.overlayEl?.querySelector('#lock-error-msg');
    if (errorEl) {
      errorEl.textContent = this.errorMessage;
    }
  }

  private clearLockoutTimer(): void {
    if (this.lockoutTimerId !== null) {
      window.clearInterval(this.lockoutTimerId);
      this.lockoutTimerId = null;
    }
  }

  private async promptBiometrics(): Promise<void> {
    const config = this.callbacks.getConfig();
    if (!this.locked || !config.enabled || !config.biometricsEnabled || !this.callbacks.isBiometricAvailable()) {
      return;
    }

    this.callbacks.onBiometricPromptStateChange(true);
    try {
      const result = await authenticateWithBiometrics();
      if (this.locked && result.verified) {
        this.unlock();
      }
    } finally {
      this.callbacks.onBiometricPromptStateChange(false);
    }
  }

  private syncUI(): void {
    if (!this.overlayEl) {
      return;
    }

    const dots = this.overlayEl.querySelectorAll('.lock-dot');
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

    const errorEl = this.overlayEl.querySelector('#lock-error-msg');
    if (errorEl) {
      errorEl.textContent = this.errorMessage;
    }

    const bioBtn = this.overlayEl.querySelector('#lock-biometric-btn');
    const config = this.callbacks.getConfig();
    const showBio = config.enabled && config.biometricsEnabled && this.callbacks.isBiometricAvailable();
    bioBtn?.classList.toggle('hidden', !showBio);
  }
}
