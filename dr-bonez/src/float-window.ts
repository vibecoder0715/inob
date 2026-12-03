// A small non-modal window, like a desktop sub-window: drag it by its title bar, minimize it to
// the title bar (button or double-click), and close it. It stays inside the viewport.

export interface FloatWindow {
  readonly element: HTMLElement;
  readonly body: HTMLElement;
  readonly isOpen: boolean;
  readonly isMinimized: boolean;
  open(): void;
  close(): void;
  setMinimized(on: boolean): void;
  /** Keep the window on screen (call after the viewport changes). */
  clampToView(): void;
  dispose(): void;
}

export interface FloatWindowOptions {
  id: string;
  title: string;
  /** Called after open, close, or minimize changes. */
  onChange?: (w: FloatWindow) => void;
  /** Where focus goes when the window closes. */
  returnFocus?: () => HTMLElement | null;
}

/** Top-left that keeps a w x h box inside a vw x vh viewport (with a margin). Pure. */
export function clampWindow(x: number, y: number, w: number, h: number, vw: number, vh: number, margin = 8): { x: number; y: number } {
  const maxX = Math.max(margin, vw - w - margin), maxY = Math.max(margin, vh - h - margin);
  return { x: Math.min(maxX, Math.max(margin, x)), y: Math.min(maxY, Math.max(margin, y)) };
}

export function createFloatWindow(doc: Document, o: FloatWindowOptions): FloatWindow {
  const win = doc.createElement("section");
  win.className = "bz-window";
  win.id = o.id;
  win.setAttribute("role", "dialog");
  win.setAttribute("aria-modal", "false");
  win.setAttribute("aria-labelledby", `${o.id}-title`);
  win.hidden = true;

  const bar = doc.createElement("header");
  bar.className = "bz-window__bar";
  const title = doc.createElement("h2");
  title.className = "bz-window__title";
  title.id = `${o.id}-title`;
  title.textContent = o.title;
  const minBtn = doc.createElement("button");
  minBtn.type = "button";
  minBtn.className = "bz-window__btn bz-window__btn--min";
  const closeBtn = doc.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "bz-window__btn bz-window__btn--close";
  closeBtn.setAttribute("aria-label", `Close ${o.title}`);
  closeBtn.textContent = "✕";
  const tools = doc.createElement("div");
  tools.className = "bz-window__tools";
  tools.append(minBtn, closeBtn);
  bar.append(title, tools);

  const body = doc.createElement("div");
  body.className = "bz-window__body";
  body.id = `${o.id}-body`;
  minBtn.setAttribute("aria-controls", body.id);
  win.append(bar, body);

  let minimized = false;
  let pos: { x: number; y: number } | null = null;
  const view = () => ({ w: doc.defaultView?.innerWidth ?? 1024, h: doc.defaultView?.innerHeight ?? 768 });
  const place = (x: number, y: number) => {
    const v = view();
    const p = clampWindow(x, y, win.offsetWidth || 320, win.offsetHeight || 48, v.w, v.h);
    pos = p;
    win.style.left = `${Math.round(p.x)}px`;
    win.style.top = `${Math.round(p.y)}px`;
  };
  const syncMin = () => {
    win.classList.toggle("is-minimized", minimized);
    body.hidden = minimized;
    minBtn.textContent = minimized ? "▢" : "—";
    minBtn.setAttribute("aria-label", minimized ? `Restore ${o.title}` : `Minimize ${o.title}`);
    minBtn.setAttribute("aria-expanded", String(!minimized));
  };
  syncMin();

  // ---- drag by the title bar ----
  let drag: { id: number; dx: number; dy: number } | null = null;
  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest("button") || (e.pointerType === "mouse" && e.button !== 0)) return;
    const r = win.getBoundingClientRect();
    drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
    try { bar.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    win.classList.add("is-dragging");
    e.preventDefault();
  };
  const onMove = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) place(e.clientX - drag.dx, e.clientY - drag.dy); };
  const onUp = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) { drag = null; win.classList.remove("is-dragging"); } };
  bar.addEventListener("pointerdown", onDown);
  bar.addEventListener("pointermove", onMove);
  bar.addEventListener("pointerup", onUp);
  bar.addEventListener("pointercancel", onUp);
  bar.addEventListener("dblclick", (e) => { if (!(e.target as HTMLElement).closest("button")) api.setMinimized(!minimized); });
  minBtn.addEventListener("click", () => api.setMinimized(!minimized));
  closeBtn.addEventListener("click", () => api.close());
  const onResize = () => { if (!win.hidden && pos) place(pos.x, pos.y); };
  doc.defaultView?.addEventListener("resize", onResize);

  const api: FloatWindow = {
    element: win,
    body,
    get isOpen() { return !win.hidden; },
    get isMinimized() { return minimized; },
    open() {
      const first = win.hidden && !pos;
      win.hidden = false;
      if (first) { const v = view(); place(v.w - (win.offsetWidth || 340) - 20, 76); }
      else if (pos) place(pos.x, pos.y);
      o.onChange?.(api);
    },
    close() {
      const had = win.contains(doc.activeElement);
      win.hidden = true;
      if (had) o.returnFocus?.()?.focus();
      o.onChange?.(api);
    },
    setMinimized(on) {
      minimized = on;
      syncMin();
      if (pos) place(pos.x, pos.y);
      o.onChange?.(api);
    },
    clampToView: onResize,
    dispose() { doc.defaultView?.removeEventListener("resize", onResize); win.remove(); },
  };
  return api;
}
