// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Primitive = string | number | boolean | bigint | symbol | null | undefined;

/** Supported property value types for a dirty-tracked entity. */
export type SupportedValue =
  Primitive | Array<unknown> | Map<unknown, unknown> | Set<unknown>;

/** Constraint for the plain-object shape passed to `dirtyEntity`. */
export type EntityShape = Record<string, SupportedValue>;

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
 * A dirty-tracked entity: all original properties plus `isDirty`,
 * `dirtyFields`, and `reset()`.
 */
export type DirtyEntity<T extends EntityShape> = T & DirtyEntityMeta;

// ---------------------------------------------------------------------------
// Internal equality helpers
// ---------------------------------------------------------------------------

function shallowArrayEqual(a: unknown[], b: unknown[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!Object.is(a[i], b[i])) return false;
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

type FieldKind = 'primitive' | 'array' | 'map' | 'set';

const META = new Set<string>(['isDirty', 'dirtyFields', 'reset']);

/**
 * Wraps a plain entity object so you can detect which properties are dirty.
 *
 * The entity itself is responsible for its own reactivity — `dirtyEntity`
 * does **not** wrap values in tracked stores. Pass in an object whose
 * properties are already reactive (e.g. a class with `@tracked` fields, or
 * collections that are already `trackedArray` / `trackedMap` / `trackedSet`).
 *
 * - **Primitives** are compared with `Object.is`.
 * - **Arrays** are compared shallowly (element-by-element `Object.is`).
 * - **Maps** are compared shallowly by entry value (`Object.is`).
 * - **Sets** are compared shallowly by membership.
 *
 * Because `isDirty` and `dirtyFields` read from the entity directly they
 * automatically entangle with whatever reactive system the entity uses.
 *
 * @example
 * ```ts
 * const user = dirtyEntity(trackedUser);
 *
 * user.name = 'Bob';
 * user.tags.push('editor');
 *
 * user.isDirty;      // true
 * user.dirtyFields;  // ['name', 'tags']
 *
 * user.reset();
 * user.isDirty;      // false
 * ```
 */
/**
 * Collects all string-keyed data properties for an entity, including
 * accessor descriptors on the prototype chain (e.g. `@tracked` fields).
 * Throws in development if any prototype accessor is found that was NOT
 * captured by `Object.keys()` — this means the accessor is defined on the
 * prototype but no matching own-property value exists on the instance,
 * indicating the property won't be tracked.
 */
function collectKeys(entity: object): string[] {
  const ownKeys = new Set(Object.keys(entity));
  const missed: string[] = [];

  let proto = Object.getPrototypeOf(entity);
  while (proto !== null && proto !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (key === 'constructor' || ownKeys.has(key)) continue;
      const desc = Object.getOwnPropertyDescriptor(proto, key);
      // accessor descriptor = @tracked or any other getter/setter property
      if (desc?.get) missed.push(key);
    }
    proto = Object.getPrototypeOf(proto);
  }

  if (missed.length > 0) {
    throw new Error(
      `[dirtyEntity] Cannot track: [${missed.join(', ')}]. ` +
        `These are accessor descriptors on the prototype (e.g. @tracked) but have no ` +
        `matching own property on the instance. ` +
        `Make sure to initialise every @tracked field in the constructor: ` +
        `\`this.fieldName = initialValue\`.`,
    );
  }

  return [...ownKeys];
}

export function dirtyEntity<T extends EntityShape>(entity: T): DirtyEntity<T> {
  const fieldKinds: Record<string, FieldKind> = {};

  // Plain (non-reactive) snapshots used for dirty comparison
  const snapshots: Record<string, SupportedValue> = {};

  for (const key of collectKeys(entity)) {
    const v = entity[key as keyof T];

    if (Array.isArray(v)) {
      fieldKinds[key] = 'array';
      snapshots[key] = [...v];
    } else if (v instanceof Map) {
      fieldKinds[key] = 'map';
      snapshots[key] = new Map(v);
    } else if (v instanceof Set) {
      fieldKinds[key] = 'set';
      snapshots[key] = new Set(v);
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

    for (const key of Object.keys(entity)) {
      const current = raw[key];

      switch (fieldKinds[key]) {
        case 'primitive':
          if (!Object.is(current, snapshots[key])) dirty.push(key);
          break;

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

        case 'array': {
          const arr = raw[key] as unknown[];
          arr.splice(0, arr.length, ...(snap as unknown[]));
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

  return new Proxy(entity as DirtyEntity<T>, {
    get(target, prop, receiver) {
      if (typeof prop === 'symbol') return Reflect.get(target, prop, receiver);
      if (prop === 'isDirty') return computeDirtyFields().length > 0;
      if (prop === 'dirtyFields') return computeDirtyFields();
      if (prop === 'reset') return reset;
      return Reflect.get(target, prop, receiver);
    },

    set(target, prop, value, receiver) {
      if (typeof prop === 'symbol')
        return Reflect.set(target, prop, value, receiver);
      if (META.has(prop)) return false;
      return Reflect.set(target, prop, value, receiver);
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
}
