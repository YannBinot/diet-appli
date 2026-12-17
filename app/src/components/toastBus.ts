type Listener = (msg: string | null) => void;
const listeners = new Set<Listener>();
let timer: number | undefined;

export function toast(msg: string, ms = 2600) {
  listeners.forEach((l) => l(msg));
  window.clearTimeout(timer);
  timer = window.setTimeout(() => listeners.forEach((l) => l(null)), ms);
}

export function subscribeToast(l: Listener) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
