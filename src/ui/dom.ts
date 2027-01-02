import { formatMonthLabel } from '../domain/shared/dateUtils';
import type { MonthKey } from '../domain/shared/types';

export function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

export function escapeHtml(str: string): string {
  return str.replace(/[&<>'"]/g, (tag) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
    };
    return map[tag] ?? tag;
  });
}

export function setActiveAttr(
  el: HTMLElement | null,
  isActive: boolean,
  ariaAttr?: 'aria-pressed' | 'aria-current',
): void {
  if (!el) {
    return;
  }
  el.dataset.active = String(isActive);
  if (ariaAttr === 'aria-pressed') {
    el.setAttribute('aria-pressed', String(isActive));
  } else if (ariaAttr === 'aria-current') {
    if (isActive) {
      el.setAttribute('aria-current', 'page');
    } else {
      el.removeAttribute('aria-current');
    }
  }
}

export function resolveOptionalDetail(rawDetail: string, fallbackCategoryLabel: string): string {
  const trimmed = rawDetail.trim();
  return trimmed.length > 0 ? trimmed : fallbackCategoryLabel;
}

export function updateReturnToCurrentMonthButton(
  buttonId: string,
  selectedMonthKey: MonthKey,
  currentMonthKey: MonthKey,
): void {
  const btn = byId(buttonId);
  if (selectedMonthKey === currentMonthKey) {
    btn.classList.add('hidden');
  } else {
    btn.textContent = `Ir a ${formatMonthLabel(currentMonthKey, true)}`;
    btn.classList.remove('hidden');
  }
}
