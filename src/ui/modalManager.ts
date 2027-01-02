import { byId } from './dom';
import { ModalId } from './enums';

export type ModalPresentation = 'sheet' | 'dialog';

export interface ModalSpec {
  readonly presentation: ModalPresentation;
}

/**
 * Single declarative registry for all application modals (OCP).
 */
export const MODAL_REGISTRY: Readonly<Record<ModalId, ModalSpec>> = {
  [ModalId.ADD_VARIABLE_INCOME]: { presentation: 'sheet' },
  [ModalId.ADD_DAILY_EXPENSE]: { presentation: 'sheet' },
  [ModalId.ADD_GOAL]: { presentation: 'sheet' },
  [ModalId.CONTRIBUTE_GOAL]: { presentation: 'sheet' },
  [ModalId.ACCOUNT]: { presentation: 'sheet' },
  [ModalId.TRANSFER]: { presentation: 'sheet' },
  [ModalId.EXCHANGE_RATE]: { presentation: 'sheet' },
  [ModalId.RESET]: { presentation: 'dialog' },
  [ModalId.PIN_SETUP]: { presentation: 'dialog' },
};

const MODAL_ID_SET = new Set<string>(Object.keys(MODAL_REGISTRY));

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export class ModalManager {
  private openModals = new Set<ModalId>();
  private beforeOpenHooks = new Map<ModalId, () => void>();
  private previousActiveElement: HTMLElement | null = null;

  isModalId(val: string | undefined): val is ModalId {
    return val !== undefined && MODAL_ID_SET.has(val);
  }

  registerBeforeOpen(id: ModalId, hook: () => void): void {
    this.beforeOpenHooks.set(id, hook);
  }

  open(id: ModalId): void {
    if (this.openModals.size === 0 && document.activeElement instanceof HTMLElement) {
      this.previousActiveElement = document.activeElement;
    }

    this.beforeOpenHooks.get(id)?.();

    const modal = byId(id);
    const panel = modal.querySelector<HTMLElement>('.modal-panel');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    this.openModals.add(id);

    if (panel) {
      const spec = MODAL_REGISTRY[id];
      panel.classList.remove('animate-sheet', 'animate-modal-pop');
      void panel.offsetWidth;
      panel.classList.add(
        spec.presentation === 'dialog' || window.innerWidth >= 640 ? 'animate-modal-pop' : 'animate-sheet',
      );
    }

    const focusTarget =
      modal.querySelector<HTMLElement>('[data-autofocus]') ??
      modal.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    if (focusTarget) {
      window.requestAnimationFrame(() => focusTarget.focus());
    }
  }

  close(id: ModalId): void {
    const modal = byId(id);
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    this.openModals.delete(id);

    if (this.openModals.size === 0 && this.previousActiveElement) {
      const toRestore = this.previousActiveElement;
      this.previousActiveElement = null;
      if (toRestore.isConnected) {
        window.requestAnimationFrame(() => toRestore.focus());
      }
    }
  }

  hasOpenModals(): boolean {
    return this.openModals.size > 0;
  }

  closeTopmost(): boolean {
    if (this.openModals.size === 0) {
      return false;
    }
    const lastOpen = Array.from(this.openModals).pop();
    if (lastOpen) {
      this.close(lastOpen);
      return true;
    }
    return false;
  }

  handleKeydown(event: KeyboardEvent): void {
    if (!this.hasOpenModals()) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeTopmost();
      return;
    }

    if (event.key === 'Tab') {
      const topModalId = Array.from(this.openModals).pop();
      if (!topModalId) {
        return;
      }
      const modal = document.getElementById(topModalId);
      if (!modal) {
        return;
      }
      const focusables = Array.from(modal.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null,
      );
      if (focusables.length === 0) {
        return;
      }
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  handleBackdropClick(target: HTMLElement): boolean {
    const backdropModal = target.dataset.modalBackdrop;
    if (this.isModalId(backdropModal)) {
      this.close(backdropModal);
      return true;
    }
    return false;
  }
}
