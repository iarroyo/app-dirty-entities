import { tracked } from '@glimmer/tracking';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type DeepTrackedEntity<T extends object> = T & {
  readonly isDirty: boolean;
  readonly dirtyFields: (keyof T)[];
  /** Discard all changes and restore to the original values. */
  reset(): void;
  /** Accept current values as the new baseline (clears dirty state without reverting). */
  clearDirty(): void;
};

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function isWrappableObject(value: unknown): value is object {
  if (typeof value !== 'object' || value === null) return false;
  if (value instanceof Date || value instanceof RegExp) return false;
  return true;
}

function deepClone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value) as T;
  if (value instanceof RegExp) return new RegExp(value.source, value.flags) as T;
  if (Array.isArray(value)) return value.map(deepClone) as unknown as T;
  if (value instanceof Map) {
    return new Map(
      [...value].map(([k, v]) => [deepClone(k), deepClone(v)]),
    ) as unknown as T;
  }
  if (value instanceof Set) {
    return new Set([...value].map(deepClone)) as unknown as T;
  }
  const clone: Record<string, unknown> = {};
  for (const key of Object.keys(value as object)) {
    clone[key] = deepClone((value as Record<string, unknown>)[key]);
  }
  return clone as T;
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => deepEqual(item, b[i]));
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;

  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) {
      if (!b.has(k) || !deepEqual(v, b.get(k))) return false;
    }
    return true;
  }
  if (a instanceof Map !== b instanceof Map) return false;

  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const v of a) {
      if (!b.has(v)) return false;
    }
    return true;
  }
  if (a instanceof Set !== b instanceof Set) return false;

  const keysA = Object.keys(a as object);
  const keysB = Object.keys(b as object);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) =>
    deepEqual(
      (a as Record<string, unknown>)[k],
      (b as Record<string, unknown>)[k],
    ),
  );
}

/**
 * In-place recursive restore of `target` to match `source`.
 * Mutates arrays/maps/sets in-place so proxy references stay valid.
 */
function deepRestore(target: unknown, source: unknown): void {
  if (target === null || source === null) return;
  if (typeof target !== 'object' || typeof source !== 'object') return;

  if (Array.isArray(target) && Array.isArray(source)) {
    target.splice(0, target.length, ...source.map(deepClone));
    return;
  }

  if (target instanceof Map && source instanceof Map) {
    target.clear();
    for (const [k, v] of source) target.set(deepClone(k), deepClone(v));
    return;
  }

  if (target instanceof Set && source instanceof Set) {
    target.clear();
    for (const v of source) target.add(deepClone(v));
    return;
  }

  const src = source as Record<string, unknown>;
  const tgt = target as Record<string, unknown>;

  for (const key of Object.keys(tgt)) {
    if (!(key in src)) delete tgt[key];
  }

  for (const key of Object.keys(src)) {
    const srcVal = src[key];
    const tgtVal = tgt[key];

    if (
      isWrappableObject(srcVal) &&
      isWrappableObject(tgtVal) &&
      (srcVal as object).constructor === (tgtVal as object).constructor
    ) {
      deepRestore(tgtVal, srcVal);
    } else {
      tgt[key] = deepClone(srcVal);
    }
  }
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ARRAY_MUTATORS = new Set([
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'fill',
  'copyWithin',
]);

/**
 * Explicit allowlist of meta-properties surfaced from the tracker.
 * Prevents internal methods (markDirty, unmarkDirty, bumpVersion…) from leaking.
 */
const TRACKER_KEYS = new Set(['isDirty', 'dirtyFields', 'reset', 'clearDirty']);

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

/**
 * Wraps any plain entity object with deep reactive dirty-tracking.
 *
 * **What it tracks**
 * - Primitive property assignments at any depth
 * - Array mutator calls (`push`, `pop`, `splice`, …)
 * - `Map` mutators (`set`, `delete`, `clear`)
 * - `Set` mutators (`add`, `delete`, `clear`)
 * - Nested plain objects at arbitrary depth
 *
 * **Self-canceling mutations** (e.g. `push` then `pop`) are detected by
 * comparing the root-key's current value against the original snapshot after
 * every write, so the entity correctly shows as clean when the state returns
 * to its original value.
 *
 * **Bugs fixed vs. the original proposal**
 * 1. Proxy cache is keyed by `(target, rootKey)` — same nested object
 *    reachable via two root keys now gets an independent proxy per path.
 * 2. Only `isDirty`, `dirtyFields`, `reset`, `clearDirty` are exposed;
 *    internal methods no longer leak through the proxy.
 * 3. Self-canceling mutations no longer leave the entity falsely dirty.
 * 4. `reset()` restores all values to the original snapshot in-place.
 * 5. Root-level data reads consume a reactive `_version` counter so templates
 *    re-render when data changes even if only `entity.name` (not `isDirty`)
 *    is read.
 *
 * @example
 * ```ts
 * const user = trackDeepDirty({
 *   name: 'Alice',
 *   address: { city: 'SF', zip: '94105' },
 *   tags: ['admin'],
 * });
 *
 * user.address.city = 'LA';   // deep mutation
 * user.tags.push('editor');
 *
 * user.isDirty;        // true
 * user.dirtyFields;    // ['address', 'tags']
 *
 * user.reset();        // restores to original
 * user.isDirty;        // false
 *
 * user.address.city = 'LA';
 * user.clearDirty();   // 'LA' becomes the new baseline
 * user.isDirty;        // false
 * ```
 */
export function trackDeepDirty<T extends object>(entity: T): DeepTrackedEntity<T> {
  // `let` so that clearDirty() can re-assign the snapshot reference.
  // All closures that read `snapshot` see the updated value automatically.
  let snapshot = deepClone(entity);

  // ---- Reactive tracker ------------------------------------------------
  // Defined inside trackDeepDirty so methods can close over `entity` and
  // `snapshot` without passing them as arguments.
  class RootTracker {
    @tracked dirtyFields: (keyof T)[] = [];

    // Bumped on every data write so root-level reads in templates always
    // re-evaluate when any value changes, even if dirtyFields doesn't change.
    @tracked _version = 0;

    get isDirty(): boolean {
      return this.dirtyFields.length > 0;
    }

    markDirty(key: keyof T): void {
      if (!this.dirtyFields.includes(key)) {
        this.dirtyFields = [...this.dirtyFields, key];
      }
    }

    unmarkDirty(key: keyof T): void {
      if (this.dirtyFields.includes(key)) {
        this.dirtyFields = this.dirtyFields.filter((k) => k !== key);
      }
    }

    bumpVersion(): void {
      this._version++;
    }

    // Accepts current state as the new baseline without reverting values.
    clearDirty(): void {
      snapshot = deepClone(entity);
      this.dirtyFields = [];
      this._version++;
    }

    // Restores the entity in-place to the snapshot, then clears dirty state.
    reset(): void {
      deepRestore(entity, snapshot);
      this.dirtyFields = [];
      this._version++;
    }
  }

  const tracker = new RootTracker();

  // ---- Proxy cache (keyed by target AND rootKey) -----------------------
  //
  // Bug fixed: the original used WeakMap<target, proxy>, which returned the
  // SAME proxy regardless of which root key was used to reach the target.
  // If the same nested object is reachable via two root keys, mutations on
  // one would have been attributed to whichever root key created the proxy.
  //
  // Fix: key the cache as WeakMap<target, Map<rootKey, proxy>> so each
  // (target, rootKey) pair gets its own proxy.
  const proxyCache = new WeakMap<object, Map<string | undefined, object>>();

  function getCached(target: object, cacheKey: string | undefined): object | undefined {
    return proxyCache.get(target)?.get(cacheKey);
  }

  function setCached(target: object, cacheKey: string | undefined, proxy: object): void {
    if (!proxyCache.has(target)) proxyCache.set(target, new Map());
    proxyCache.get(target)!.set(cacheKey, proxy);
  }

  // ---- Post-mutation hook ----------------------------------------------
  //
  // Called after every write. Compares the root key's current value against
  // the snapshot so that self-canceling mutations (push → pop, etc.) are
  // correctly detected and the field is unmarked dirty when the net result
  // equals the original.
  function afterMutation(rootKey: keyof T): void {
    if (deepEqual(entity[rootKey], (snapshot as T)[rootKey])) {
      tracker.unmarkDirty(rootKey);
    } else {
      tracker.markDirty(rootKey);
    }
    // Always bump so template reads entangled via _version re-evaluate.
    tracker.bumpVersion();
  }

  // ---- Proxy factory ---------------------------------------------------
  function wrap<U extends object>(target: U, rootKey?: keyof T): U {
    const cacheKey = rootKey as string | undefined;
    const cached = getCached(target, cacheKey);
    if (cached) return cached as U;

    const proxy = new Proxy(target, {
      get(obj, prop, receiver) {
        // 1. Pass symbols through unchanged.
        if (typeof prop === 'symbol') return Reflect.get(obj, prop, receiver);

        // 2. Root proxy only: expose tracker meta via an explicit allowlist.
        //    Bug fixed: original used `prop in tracker` which leaked
        //    markDirty, unmarkDirty, bumpVersion, etc.
        if (!rootKey && TRACKER_KEYS.has(prop)) {
          const val = Reflect.get(tracker, prop);
          return typeof val === 'function' ? (val as Function).bind(tracker) : val;
        }

        // 3. Root-level data reads consume `_version` so Glimmer's
        //    auto-tracking entangles each root property read with the
        //    reactive version counter. Any mutation bumps `_version`,
        //    causing templates that read entity data to re-render.
        if (!rootKey) {
          void tracker._version;
        }

        const currentRootKey = rootKey ?? (prop as keyof T);

        // 4. Intercept Array mutators.
        if (Array.isArray(obj) && typeof prop === 'string' && ARRAY_MUTATORS.has(prop)) {
          return (...args: unknown[]) => {
            const result = (obj[prop as keyof typeof obj] as Function).apply(obj, args);
            afterMutation(currentRootKey);
            return result;
          };
        }

        // 5. Intercept Map mutators.
        if (obj instanceof Map) {
          if (prop === 'set') {
            return (k: unknown, v: unknown) => {
              const prevHad = obj.has(k);
              const prevVal = obj.get(k);
              const result = obj.set(k, v);
              if (!prevHad || !Object.is(prevVal, v)) afterMutation(currentRootKey);
              return result;
            };
          }
          if (prop === 'delete') {
            return (k: unknown) => {
              const existed = obj.has(k);
              const result = obj.delete(k);
              if (existed) afterMutation(currentRootKey);
              return result;
            };
          }
          if (prop === 'clear') {
            return () => {
              const wasNonEmpty = obj.size > 0;
              obj.clear();
              if (wasNonEmpty) afterMutation(currentRootKey);
            };
          }
        }

        // 6. Intercept Set mutators.
        if (obj instanceof Set) {
          if (prop === 'add') {
            return (v: unknown) => {
              const existed = obj.has(v);
              const result = obj.add(v);
              if (!existed) afterMutation(currentRootKey);
              return result;
            };
          }
          if (prop === 'delete') {
            return (v: unknown) => {
              const existed = obj.has(v);
              const result = obj.delete(v);
              if (existed) afterMutation(currentRootKey);
              return result;
            };
          }
          if (prop === 'clear') {
            return () => {
              const wasNonEmpty = obj.size > 0;
              obj.clear();
              if (wasNonEmpty) afterMutation(currentRootKey);
            };
          }
        }

        const value = Reflect.get(obj, prop, receiver);

        if (typeof value === 'function') {
          // Bind maps/sets to the raw object so their internal `this` is correct.
          return value.bind(obj instanceof Map || obj instanceof Set ? obj : receiver);
        }

        // 7. Wrap nested objects, pinning them to their root key.
        if (isWrappableObject(value)) {
          return wrap(value, currentRootKey);
        }

        return value;
      },

      set(obj, prop, value, receiver) {
        if (typeof prop === 'symbol') return Reflect.set(obj, prop, value, receiver);

        const currentRootKey = rootKey ?? (prop as keyof T);
        const oldValue = Reflect.get(obj, prop, receiver);
        const result = Reflect.set(obj, prop, value, receiver);

        if (result && !Object.is(oldValue, value)) {
          afterMutation(currentRootKey);
        }

        return result;
      },
    });

    setCached(target, cacheKey, proxy);
    return proxy;
  }

  return wrap(entity) as DeepTrackedEntity<T>;
}
