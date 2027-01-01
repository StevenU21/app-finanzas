import { ModalId } from '../domain/enums';
import { byId } from './dom';

const ALL_MODALS: readonly ModalId[] = [
  ModalId.ADD_FIXED_INCOME,
  ModalId.ADD_VARIABLE_INCOME,
  ModalId.ADD_EXPENSE,
  ModalId.ADD_DAILY_EXPENSE,
  ModalId.ADD_GOAL,
  ModalId.EXCHANGE_RATE,
  ModalId.RESET,
];

export class ModalManager {
  private openModals = new Set<ModalId>();
  private beforeOpenHooks = new Map<ModalId, () => void>();

  isModalId(val: string | undefined): val is ModalId {
    return val !== undefined && (ALL_MODALS as readonly string[]).includes(val);
  }

  registerBeforeOpen(id: ModalId, hook: () => void): void {
    this.beforeOpenHooks.set(id, hook);
  }

  open(id: ModalId): void {
    this.beforeOpenHooks.get(id)?.();

    const modal = byId(id);
    const panel = modal.querySelector<HTMLElement>('.modal-panel');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    this.openModals.add(id);

    if (panel) {
      panel.classList.remove('animate-sheet', 'animate-modal-pop');
      void panel.offsetWidth;
      panel.classList.add(id === ModalId.RESET || window.innerWidth >= 640 ? 'animate-modal-pop' : 'animate-sheet');
    }

    const focusTarget = modal.querySelector<HTMLElement>('[data-autofocus]');
    if (focusTarget) {
      window.requestAnimationFrame(() => focusTarget.focus());
    }
  }

  close(id: ModalId): void {
    const modal = byId(id);
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    this.openModals.delete(id);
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

  handleBackdropClick(target: HTMLElement): boolean {
    const backdropModal = target.dataset.modalBackdrop;
    if (this.isModalId(backdropModal)) {
      this.close(backdropModal);
      return true;
    }
    return false;
  }
}
