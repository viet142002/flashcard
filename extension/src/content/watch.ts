// Reports a selection only once it is final: after the mouse button is released, or when made with the keyboard or touch.
export function watchSelection(doc: Document, o: {
  onStart(): void;
  onSettled(): void;
  isOwn(e: Event): boolean;
  defer?(fn: () => void): void;
}): () => void {
  const defer = o.defer ?? ((fn: () => void) => { setTimeout(fn, 0); }); // the selection is updated just after mouseup
  let dragging = false;
  let queued = false;
  let stopped = false;
  const settle = () => {
    if (queued) return;
    queued = true;
    defer(() => { queued = false; if (!stopped && !dragging) o.onSettled(); });
  };
  const down = (e: Event) => {
    if ((e as MouseEvent).button !== 0 || o.isOwn(e)) return;
    dragging = true;
    o.onStart();
  };
  const up = () => { if (!dragging) return; dragging = false; settle(); };
  const change = () => { if (!dragging) settle(); };
  const blur = () => { dragging = false; };

  doc.addEventListener('mousedown', down, true);
  doc.addEventListener('mouseup', up, true);
  doc.addEventListener('selectionchange', change);
  doc.defaultView?.addEventListener('blur', blur);
  return () => {
    stopped = true;
    doc.removeEventListener('mousedown', down, true);
    doc.removeEventListener('mouseup', up, true);
    doc.removeEventListener('selectionchange', change);
    doc.defaultView?.removeEventListener('blur', blur);
  };
}
