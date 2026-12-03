// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Primitive = string | number | boolean | bigint | symbol | null | undefined;

/** Meta-properties added to the wrapped entity. */
export interface DirtyEntityMeta {
  /** `true` when at least one field differs from its original value. */
  readonly isDirty: boolean;
  /** Names of fields that differ from their original values. */
  readonly dirtyFields: string[];
  /** Reset all fields back to the original values provided at creation. */
  reset(): void;
}

/**
 * Supported property value types for a dirty-tracked entity.
 *
 * `DirtyEntityMeta` (not the full `DirtyEntity<object>`) is used here
 * to avoid a circular type alias: SupportedValue → EntityShape → SupportedValue.
 * Runtime detection of nested entities uses the BRAND WeakSet.
 */
export type SupportedValue =
  | Primitive
  | Array<unknown>
  | Map<unknown, unknown>
  | Set<unknown>
  | DirtyEntityMeta; // nested dirty-tracked entity — compared by reference

/** Constraint for the plain-object shape passed to `dirtyEntity`. */
export type EntityShape = Record<string, SupportedValue>;

/**
 * A dirty-tracked entity: all original properties plus `isDirty`,
 * `dirtyFields`, and `reset()`.
 */
export type DirtyEntity<T extends object> = T & DirtyEntityMeta;

// ---------------------------------------------------------------------------
// Internal brand — identifies proxies created by dirtyEntity at runtime
// ---------------------------------------------------------------------------

const BRAND = new WeakSet<object>();

/** Returns true if the value is a proxy produced by `dirtyEntity`. */
function isDirtyEntity(value: unknown): value is DirtyEntity<object> {
  return typeof value === 'object' && value !== null && BRAND.has(value);
}

// ---------------------------------------------------------------------------
// Internal equality helpers
// ---------------------------------------------------------------------------

function shallowArrayEqual(a: unknown[], b: unknown[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const el = a[i];
    if (!Object.is(el, b[i])) return false;
    // Same reference but element is a DirtyEntity with internal changes
    if (isDirtyEntity(el) && el.isDirty) return false;
  }
  return true;
}

function shallowMapEqual(
  a: Map<unknown, unknown>,
  b: Map<unknown, unknown>,
): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    if (!b.has(k) || !Object.is(b.get(k), v)) return false;
  }
  return true;
}

function shallowSetEqual(a: Set<unknown>, b: Set<unknown>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) {
    if (!b.has(v)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

type FieldKind = 'primitive' | 'array' | 'map' | 'set' | 'dirtyEntity';

const META = new Set<string>(['isDirty', 'dirtyFields', 'reset']);

/**
 * Collects all string-keyed data properties for an entity, including
 * accessor descriptors on the prototype chain (e.g. `@tracked` fields).
 *
 * Throws if the entity has own symbol-keyed properties (not supported).
 */
function collectKeys(entity: object): string[] {
  // Symbol keys are not supported
  const symbolKeys = Object.getOwnPropertySymbols(entity);
  if (symbolKeys.length > 0) {
    const names = symbolKeys.map((s) => s.toString()).join(', ');
    throw new Error(
      `[dirtyEntity] Symbol-keyed properties are not supported: [${names}].`,
    );
  }

  const ownKeys = new Set(Object.keys(entity));
  const protoKeys: string[] = [];

  let proto = Object.getPrototypeOf(entity);
  while (proto !== null && proto !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (key === 'constructor' || ownKeys.has(key) || protoKeys.includes(key))
        continue;
      const desc = Object.getOwnPropertyDescriptor(proto, key);
      // accessor descriptor on prototype = @tracked field
      if (desc?.get) protoKeys.push(key);
    }
    proto = Object.getPrototypeOf(proto);
  }

  return [...ownKeys, ...protoKeys];
}

/**
 * Wraps a plain entity object so you can detect which properties are dirty.
 *
 * The entity itself is responsible for its own reactivity — `dirtyEntity`
 * does **not** wrap values in tracked stores. Pass in an object whose
 * properties are already reactive (e.g. a class with `@tracked` fields, or
 * collections that are already `trackedArray` / `trackedMap` / `trackedSet`).
 *
 * Supported field types:
 * - **Primitives** — compared with `Object.is`.
 * - **Arrays** — compared shallowly (element-by-element `Object.is`).
 * - **Maps** — compared shallowly by entry value (`Object.is`).
 * - **Sets** — compared shallowly by membership.
 * - **DirtyEntity** — a nested entity already wrapped by `dirtyEntity`,
 *   compared by reference (`Object.is`). The nested entity manages its own
 *   dirty state; the parent only tracks whether the reference was swapped.
 *
 * Plain objects are **not** allowed as field values. Wrap them with
 * `dirtyEntity()` first if you need to track a nested entity.
 *
 * @example
 * ```ts
 * const address = dirtyEntity({ city: 'NY', zip: '10001' });
 * const user = dirtyEntity({ name: 'Alice', address });
 *
 * user.name = 'Bob';
 * user.address.city = 'LA';   // tracked by address itself
 *
 * user.isDirty;      // true  (name changed)
 * user.dirtyFields;  // ['name']  (address reference didn't change)
 * address.isDirty;   // true  (city changed)
 * ```
 */
export function dirtyEntity<T extends object>(entity: T): DirtyEntity<T> {
  const fieldKinds: Record<string, FieldKind> = {};

  // Plain (non-reactive) snapshots used for dirty comparison
  const snapshots: Record<string, SupportedValue> = {};

  for (const key of collectKeys(entity)) {
    const v = entity[key as keyof T] as SupportedValue;

    if (isDirtyEntity(v)) {
      fieldKinds[key] = 'dirtyEntity';
      snapshots[key] = v; // snapshot is the reference itself
    } else if (Array.isArray(v)) {
      fieldKinds[key] = 'array';
      snapshots[key] = [...v];
    } else if (v instanceof Map) {
      fieldKinds[key] = 'map';
      snapshots[key] = new Map(v);
    } else if (v instanceof Set) {
      fieldKinds[key] = 'set';
      snapshots[key] = new Set(v);
    } else if (typeof v === 'object' && v !== null) {
      // Plain object — tracked by reference only. Internal mutations are
      // not detected. Wrap with dirtyEntity() to track nested changes.
      console.warn(
        `[dirtyEntity] Field "${key}" is a plain object and will only be tracked by reference. ` +
          `Internal mutations will not be detected. ` +
          `Wrap it with dirtyEntity() if you need to track nested changes.`,
      );
      fieldKinds[key] = 'primitive';
      snapshots[key] = v;
    } else {
      fieldKinds[key] = 'primitive';
      snapshots[key] = v;
    }
  }

  // Reads from the entity directly — entangles with the entity's own
  // reactive system so isDirty / dirtyFields are automatically reactive.
  function computeDirtyFields(): string[] {
    const dirty: string[] = [];
    const raw = entity as Record<string, SupportedValue>;

    for (const key of Object.keys(fieldKinds)) {
      const current = raw[key];

      switch (fieldKinds[key]) {
        case 'primitive':
          if (!Object.is(current, snapshots[key])) dirty.push(key);
          break;

        case 'dirtyEntity': {
          const nested = current as DirtyEntity<object>;
          const snap = snapshots[key] as DirtyEntity<object>;
          if (!Object.is(nested, snap) || nested.isDirty) dirty.push(key);
          break;
        }

        case 'array':
          if (
            !shallowArrayEqual(
              current as unknown[],
              snapshots[key] as unknown[],
            )
          )
            dirty.push(key);
          break;

        case 'map':
          if (
            !shallowMapEqual(
              current as Map<unknown, unknown>,
              snapshots[key] as Map<unknown, unknown>,
            )
          )
            dirty.push(key);
          break;

        case 'set':
          if (
            !shallowSetEqual(
              current as Set<unknown>,
              snapshots[key] as Set<unknown>,
            )
          )
            dirty.push(key);
          break;
      }
    }

    return dirty;
  }

  function reset(): void {
    const raw = entity as Record<string, SupportedValue>;

    for (const key of Object.keys(snapshots)) {
      const snap = snapshots[key];

      switch (fieldKinds[key]) {
        case 'primitive':
          raw[key] = snap;
          break;

        case 'dirtyEntity': {
          const snap = snapshots[key] as DirtyEntity<object>;
          if (Object.is(raw[key], snap)) {
            // Same reference — recursively reset the nested entity
            snap.reset();
          } else {
            // Reference was replaced — restore the original reference
            raw[key] = snap;
          }
          break;
        }

        case 'array': {
          const arr = raw[key] as unknown[];
          arr.splice(0, arr.length, ...(snap as unknown[]));
          // Recursively reset any DirtyEntity elements
          for (const el of arr) {
            if (isDirtyEntity(el)) el.reset();
          }
          break;
        }

        case 'map': {
          const map = raw[key] as Map<unknown, unknown>;
          map.clear();
          for (const [k, v] of snap as Map<unknown, unknown>) map.set(k, v);
          break;
        }

        case 'set': {
          const set = raw[key] as Set<unknown>;
          set.clear();
          for (const v of snap as Set<unknown>) set.add(v);
          break;
        }
      }
    }
  }

  const proxy = new Proxy(entity as DirtyEntity<T>, {
    get(target, prop, receiver) {
      if (typeof prop === 'symbol') return Reflect.get(target, prop, receiver);
      if (prop === 'isDirty') return computeDirtyFields().length > 0;
      if (prop === 'dirtyFields') return computeDirtyFields();
      if (prop === 'reset') return reset;
      // Use `target` as receiver so prototype getter/setters (e.g. @tracked)
      // see the entity instance as `this`, not the proxy. This matters when
      // the decorator implementation uses a WeakMap keyed by `this`.
      return Reflect.get(target, prop, target);
    },

    set(target, prop, value, receiver) {
      if (typeof prop === 'symbol')
        return Reflect.set(target, prop, value, receiver);
      if (META.has(prop)) return false;
      // Same reasoning as `get`: ensure the entity instance is `this`.
      return Reflect.set(target, prop, value, target);
    },

    has(target, prop) {
      if (typeof prop === 'symbol') return Reflect.has(target, prop);
      return META.has(prop) || Reflect.has(target, prop);
    },

    ownKeys(target) {
      return [...new Set([...Reflect.ownKeys(target), ...META])];
    },

    getOwnPropertyDescriptor(target, prop) {
      if (typeof prop === 'symbol')
        return Reflect.getOwnPropertyDescriptor(target, prop);
      if (META.has(prop)) {
        return { configurable: true, enumerable: false, writable: false };
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });

  BRAND.add(proxy);
  return proxy;
}
