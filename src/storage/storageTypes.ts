export type StorageSaveResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string };

export const LEGACY_UNIFIED_STORAGE_KEY_V4 = 'finanzameta_mobile_v4';

export class SerialWriteQueue {
  private tail: Promise<void> = Promise.resolve();

  enqueue(task: () => Promise<void>): Promise<StorageSaveResult> {
    const attempt: Promise<StorageSaveResult> = this.tail.then(async () => {
      try {
        await task();
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error && err.message.trim().length > 0
            ? err.message
            : 'No se pudo escribir en el almacenamiento local.';
        return { ok: false, error: message };
      }
    });
    // Keep internal queue alive even if a single write fails
    this.tail = attempt.then(() => undefined);
    return attempt;
  }
}
