import type { ModalManager } from './modalManager';

export interface GlobalInteractionsHandlers {
  readonly modals: ModalManager;
  readonly onFlushPendingSave: () => void;
  readonly onCheckMonthRollover: () => void;
  readonly onResize: () => void;
  readonly onAction: (action: string, el: HTMLElement) => void;
  readonly onInlineInput: (action: string, id: string, value: string) => void;
  readonly onInlineFocusOut: (action: string, id: string, inputEl: HTMLInputElement) => void;
}

export function toggleQuickDateField(triggerEl: HTMLElement): void {
  const targetId = triggerEl.dataset.target;
  const container = targetId ? document.getElementById(targetId) : null;
  if (!container) {
    return;
  }
  const isNowHidden = container.classList.toggle('hidden');
  triggerEl.setAttribute('aria-expanded', String(!isNowHidden));
  if (!isNowHidden) {
    const dateInput = container.querySelector<HTMLInputElement>('input[type="datetime-local"]');
    dateInput?.focus();
  }
}

export function scrollHorizontalStrip(triggerEl: HTMLElement): void {
  const direction = Number(triggerEl.dataset.direction ?? '0');
  const container = triggerEl.closest<HTMLElement>('[data-scroll-container]');
  const scrollEl = container?.querySelector<HTMLElement>('[data-horizontal-scroll]');
  if (scrollEl && Number.isFinite(direction) && direction !== 0) {
    scrollEl.scrollBy({ left: direction * 240, behavior: 'smooth' });
  }
}

export function bindGlobalDomInteractions(handlers: GlobalInteractionsHandlers): void {
  window.addEventListener('focus', handlers.onCheckMonthRollover);
  window.addEventListener('pagehide', handlers.onFlushPendingSave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      handlers.onFlushPendingSave();
    } else if (document.visibilityState === 'visible') {
      handlers.onCheckMonthRollover();
    }
  });

  window.addEventListener('resize', handlers.onResize);

  document.addEventListener(
    'wheel',
    (event) => {
      const target = event.target as HTMLElement | null;
      const scrollEl = target?.closest<HTMLElement>('[data-horizontal-scroll]');
      if (!scrollEl || scrollEl.scrollWidth <= scrollEl.clientWidth) {
        return;
      }
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && event.deltaY !== 0) {
        scrollEl.scrollLeft += event.deltaY;
        event.preventDefault();
      }
    },
    { passive: false },
  );

  document.addEventListener('keydown', (event) => {
    if (handlers.modals.hasOpenModals()) {
      handlers.modals.handleKeydown(event);
      return;
    }
    if (event.key === 'Enter') {
      const target = event.target as HTMLElement | null;
      if (target instanceof HTMLInputElement && target.dataset.action?.startsWith('update-')) {
        event.preventDefault();
        target.blur();
      }
    }
  });

  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target || handlers.modals.handleBackdropClick(target)) {
      return;
    }

    const actionEl = target.closest<HTMLElement>('[data-action]');
    const action = actionEl?.dataset.action;
    if (!actionEl || !action) {
      return;
    }
    handlers.onAction(action, actionEl);
  });

  document.addEventListener('input', (event) => {
    const target = event.target as HTMLInputElement | null;
    const action = target?.dataset.action;
    const id = target?.dataset.id;
    if (!target || !action || !id) {
      return;
    }
    handlers.onInlineInput(action, id, target.value);
  });

  document.addEventListener('focusout', (event) => {
    const target = event.target as HTMLInputElement | null;
    const action = target?.dataset.action;
    const id = target?.dataset.id;
    if (!target || !action || !id) {
      return;
    }
    handlers.onInlineFocusOut(action, id, target);
  });
}
