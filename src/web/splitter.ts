import { el, viewState } from './bridge';

export interface SplitterOptions {
  /** Saved-state key, e.g. "log.details". */
  readonly name: string;
  /** CSS custom property on `host` that holds the width, e.g. "--log-detail-width". */
  readonly property: string;
  /** The grid container: its custom property is set and its width bounds the pane. */
  readonly host: HTMLElement;
  /** The pane being resized (measured for keyboard steps). */
  readonly pane: HTMLElement;
  /** 'start' = the pane before the splitter (grows when dragging right); 'end' = the pane after it (grows when dragging left). */
  readonly side: 'start' | 'end';
  readonly min: number;
  /** Largest width for the current host width. */
  readonly max: (hostWidth: number) => number;
  readonly label: string;
  /** 'x' (default): a vertical bar that resizes widths; 'y': a horizontal bar that resizes heights. */
  readonly axis?: 'x' | 'y';
}
/**
 * IntelliJ IDEA's draggable divider between two panes: drag with the mouse, arrow keys (Shift = faster), Home / End,
 * double-click (or Enter) to restore the default width. The width is remembered per panel.
 */
export function splitter(o: SplitterOptions): HTMLElement {
  const saved = viewState<number>(`splitter:${o.name}`);
  const y = o.axis === 'y', size = (b?: DOMRect) => (y ? b?.height : b?.width), at = (e: PointerEvent) => y ? e.clientY : e.clientX;
  const bar = el('div'); bar.className = y ? 'bw-splitter bw-splitter-y' : 'bw-splitter'; bar.tabIndex = 0;
  bar.setAttribute('role', 'separator'); bar.setAttribute('aria-orientation', y ? 'horizontal' : 'vertical'); bar.setAttribute('aria-label', o.label); bar.title = o.label;
  const hostBox = () => o.host.getBoundingClientRect?.();
  const paneBox = () => o.pane.getBoundingClientRect?.();
  let width: number | undefined;
  const apply = (next: number | undefined, save = true) => {
    const hostWidth = size(hostBox()) ?? 0;
    if (next === undefined) { width = undefined; o.host.style?.removeProperty?.(o.property); }
    else {
      const max = hostWidth ? Math.max(o.min, o.max(hostWidth)) : Number.POSITIVE_INFINITY;
      width = Math.round(Math.max(o.min, Math.min(max, next)));
      o.host.style?.setProperty?.(o.property, `${width}px`);
    }
    bar.setAttribute('aria-valuenow', String(width ?? Math.round(size(paneBox()) ?? 0)));
    if (save) saved.set(width);
  };
  const initial = saved.get(); if (typeof initial === 'number' && Number.isFinite(initial)) apply(initial, false);
  let dragging = false, grab = 0, start = 0;
  bar.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0) return;
    dragging = true; grab = at(e); start = width ?? size(paneBox()) ?? o.min;
    bar.classList.add('bw-splitter-active'); o.host.classList.add('bw-resizing');
    bar.setPointerCapture?.(e.pointerId); e.preventDefault();
  });
  bar.addEventListener('pointermove', (e: PointerEvent) => {
    if (!dragging) return;
    const moved = at(e) - grab; apply(o.side === 'start' ? start + moved : start - moved, false);
  });
  const stop = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false; bar.classList.remove('bw-splitter-active'); o.host.classList.remove('bw-resizing');
    bar.releasePointerCapture?.(e.pointerId); saved.set(width);
  };
  bar.addEventListener('pointerup', stop); bar.addEventListener('pointercancel', stop);
  bar.addEventListener('lostpointercapture', stop);
  bar.addEventListener('dblclick', () => apply(undefined));
  bar.addEventListener('keydown', (e: KeyboardEvent) => {
    const step = e.shiftKey ? 64 : 16, now = width ?? size(paneBox()) ?? o.min, toward = o.side === 'start' ? 1 : -1, max = o.max(size(hostBox()) ?? 0);
    if (e.key === (y ? 'ArrowUp' : 'ArrowLeft')) apply(now - step * toward);
    else if (e.key === (y ? 'ArrowDown' : 'ArrowRight')) apply(now + step * toward);
    else if (e.key === 'Home') apply(o.side === 'start' ? o.min : max);
    else if (e.key === 'End') apply(o.side === 'start' ? max : o.min);
    else if (e.key === 'Enter') apply(undefined);
    else return;
    e.preventDefault();
  });
  return bar;
}
