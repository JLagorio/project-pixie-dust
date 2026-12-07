/**
 * LIFO Escape-key stack so pressing Escape only closes the topmost open popover,
 * inline editor, select menu, date picker, drawer, or dialog.
 */
type EscapeHandler = () => void;

const stack: Array<{ id: number; handler: EscapeHandler }> = [];
let nextId = 1;
let listenerAttached = false;

function ensureListener() {
  if (listenerAttached || typeof window === "undefined") return;
  listenerAttached = true;
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || stack.length === 0) return;
    const top = stack[stack.length - 1];
    if (!top) return;
    e.preventDefault();
    e.stopPropagation();
    top.handler();
  });
}

export function registerEscapeHandler(handler: EscapeHandler): () => void {
  ensureListener();
  const id = nextId++;
  stack.push({ id, handler });
  return () => {
    const idx = stack.findIndex((item) => item.id === id);
    if (idx >= 0) stack.splice(idx, 1);
  };
}
