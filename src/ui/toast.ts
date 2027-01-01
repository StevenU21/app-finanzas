import { byId } from './dom';

export class ToastManager {
  private timer: number | undefined;
  private activeUndo: (() => void) | null = null;

  show(message: string, isError = false, undoAction?: () => void): void {
    const toast = byId('toast');
    const pill = document.getElementById('toast-pill');
    const okIcon = document.getElementById('toast-icon-ok');
    const errIcon = document.getElementById('toast-icon-err');
    const undoBtn = document.getElementById('toast-undo-btn');
    byId('toast-msg').textContent = message;

    this.activeUndo = undoAction ?? null;

    if (okIcon) {
      okIcon.classList.toggle('hidden', isError);
      okIcon.classList.toggle('flex', !isError);
    }
    if (errIcon) {
      errIcon.classList.toggle('hidden', !isError);
      errIcon.classList.toggle('flex', isError);
    }
    if (undoBtn) {
      undoBtn.classList.toggle('hidden', !undoAction);
    }
    if (pill) {
      pill.classList.toggle('border-rose-500/50', isError);
      pill.classList.toggle('border-transparent', !isError);
      pill.classList.toggle('dark:border-slate-700', !isError);
    }

    toast.classList.remove('-translate-y-10', 'opacity-0');
    toast.classList.toggle('pointer-events-none', !undoAction);
    toast.classList.toggle('pointer-events-auto', Boolean(undoAction));

    if (this.timer !== undefined) {
      window.clearTimeout(this.timer);
    }
    const duration = undoAction ? 5000 : isError ? 3600 : 2500;
    this.timer = window.setTimeout(() => {
      this.hide();
    }, duration);
  }

  triggerUndo(): void {
    const action = this.activeUndo;
    if (!action) {
      return;
    }
    this.activeUndo = null;
    this.hide();
    action();
  }

  private hide(): void {
    if (this.timer !== undefined) {
      window.clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.activeUndo = null;
    const toast = document.getElementById('toast');
    if (toast) {
      toast.classList.add('-translate-y-10', 'opacity-0', 'pointer-events-none');
      toast.classList.remove('pointer-events-auto');
    }
    document.getElementById('toast-undo-btn')?.classList.add('hidden');
  }
}
