import { byId } from './dom';

export class ToastManager {
  private timer: number | undefined;

  show(message: string, isError = false): void {
    const toast = byId('toast');
    const pill = document.getElementById('toast-pill');
    const okIcon = document.getElementById('toast-icon-ok');
    const errIcon = document.getElementById('toast-icon-err');
    byId('toast-msg').textContent = message;

    if (okIcon) {
      okIcon.classList.toggle('hidden', isError);
      okIcon.classList.toggle('flex', !isError);
    }
    if (errIcon) {
      errIcon.classList.toggle('hidden', !isError);
      errIcon.classList.toggle('flex', isError);
    }
    if (pill) {
      pill.classList.toggle('border-rose-500/50', isError);
      pill.classList.toggle('border-transparent', !isError);
      pill.classList.toggle('dark:border-slate-700', !isError);
    }

    toast.classList.remove('-translate-y-10', 'opacity-0');

    if (this.timer !== undefined) {
      window.clearTimeout(this.timer);
    }
    this.timer = window.setTimeout(() => {
      toast.classList.add('-translate-y-10', 'opacity-0');
    }, isError ? 3600 : 2500);
  }
}
