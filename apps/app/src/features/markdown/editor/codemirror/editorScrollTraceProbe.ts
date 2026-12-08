/** Development-only invocation observation. One wrapper per exact DOM
 * instance/property; several top-level editors can share a page or Selection.
 * Never patch a prototype or replace arguments, return values or exceptions.
 * Detach restores the original own property (or inherited lookup). */
type Listener = (args: readonly unknown[]) => void;
type Probe = { listeners: Set<Listener>; restore: () => void };
const active = new WeakMap<object, Map<string, Probe>>();

export function observeInvocation(target: object, key: string, listener: Listener): (() => void) | null {
  let properties = active.get(target);
  let probe = properties?.get(key);
  if (!probe) {
    const own = Object.getOwnPropertyDescriptor(target, key);
    let descriptor = own;
    let proto = Object.getPrototypeOf(target);
    while (!descriptor && proto) {
      descriptor = Object.getOwnPropertyDescriptor(proto, key);
      proto = Object.getPrototypeOf(proto);
    }
    const method = descriptor?.value;
    const setter = descriptor?.set;
    const original = typeof method === 'function' ? method : setter;
    if (!descriptor || !original || own?.configurable === false) return null;
    const listeners = new Set<Listener>();
    const wrapper = function(this: object, ...args: unknown[]) {
      for (const notify of listeners) {
        try { notify(args); } catch { /* diagnostics never affect the original call */ }
      }
      return Reflect.apply(original, this, args);
    };
    try {
      Object.defineProperty(target, key, typeof method === 'function'
        ? { configurable: true, enumerable: descriptor.enumerable, writable: true, value: wrapper }
        : { configurable: true, enumerable: descriptor.enumerable, get: descriptor.get, set: wrapper });
    } catch { return null; }
    probe = {
      listeners,
      restore() {
        const current = Object.getOwnPropertyDescriptor(target, key);
        if (current?.value !== wrapper && current?.set !== wrapper) return;
        if (own) Object.defineProperty(target, key, own);
        else Reflect.deleteProperty(target, key);
      },
    };
    if (!properties) active.set(target, properties = new Map());
    properties.set(key, probe);
  }
  const attached = probe;
  const registry = properties!;
  // Distinct registration even if callers supply the same listener function.
  const notify: Listener = args => listener(args);
  attached.listeners.add(notify);
  let detached = false;
  return () => {
    if (detached) return;
    detached = true;
    attached.listeners.delete(notify);
    if (!attached.listeners.size) {
      try { attached.restore(); } finally { registry.delete(key); }
    }
  };
}
