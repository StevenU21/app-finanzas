export type RegisteredActionHandler = (el: HTMLElement) => void;

/**
 * O(1) declarative action router (OCP): eliminates giant switch blocks and
 * O(N) linear scans across views/modals on every click event.
 */
export class ActionDispatcher {
  private readonly handlers = new Map<string, RegisteredActionHandler>();

  register(action: string, handler: RegisteredActionHandler): void {
    if (this.handlers.has(action)) {
      throw new Error(`Duplicate UI action handler registered for "${action}".`);
    }
    this.handlers.set(action, handler);
  }

  registerMany(map: Readonly<Record<string, RegisteredActionHandler>>): void {
    for (const [action, handler] of Object.entries(map)) {
      this.register(action, handler);
    }
  }

  has(action: string): boolean {
    return this.handlers.has(action);
  }

  dispatch(action: string, el: HTMLElement): boolean {
    const handler = this.handlers.get(action);
    if (!handler) {
      return false;
    }
    handler(el);
    return true;
  }
}
