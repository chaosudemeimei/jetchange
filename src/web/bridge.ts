declare function acquireVsCodeApi(): { postMessage(value: unknown): void; getState?(): unknown; setState?(value: unknown): void };
let api: ReturnType<typeof acquireVsCodeApi> | undefined;
/** Call once per document. Use discriminated unions in both directions. */
export function bridge<ToHost, ToView>() {
  api = acquireVsCodeApi();
  const port = api;
  return { send: (message: ToHost) => port.postMessage(message), listen: (handler: (message: ToView) => void) => window.addEventListener('message', (e: MessageEvent<ToView>) => handler(e.data)) };
}
/** One key of the webview's saved state (survives hiding and reloading the panel). Optional: test hosts may not keep state. */
export function viewState<T>(key: string): { get(): T | undefined; set(value: T | undefined): void } {
  const all = () => { try { const s = api?.getState?.(); return s && typeof s === 'object' ? s as Record<string, unknown> : {}; } catch { return {}; } };
  return {
    get: () => all()[key] as T | undefined,
    set: value => { try { const next = { ...all() }; if (value === undefined) delete next[key]; else next[key] = value; api?.setState?.(next); } catch { /* state is optional */ } }
  };
}
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag); if (text !== undefined) element.textContent = text; return element;
}
