# dirtyEntity

A snapshot-based dirty-tracking utility for Ember / Glimmer. Wraps any reactive entity — a plain `trackedObject`, a class with `@tracked` fields, or a mix — and adds three read-only properties: `isDirty`, `dirtyFields`, and `reset()`.

---

## Basic usage

```ts
import { dirtyEntity } from 'app-dirty-entities/utils/dirty-entity';
import { trackedObject } from '@ember/reactive/collections';

const user = dirtyEntity(
  trackedObject({ name: 'Alice', age: 30 })
);

user.isDirty;      // false
user.dirtyFields;  // []

user.name = 'Bob';
user.isDirty;      // true
user.dirtyFields;  // ['name']

user.reset();
user.name;         // 'Alice'
user.isDirty;      // false
```

---

## API

| Property | Type | Description |
|---|---|---|
| `isDirty` | `boolean` | `true` when at least one field differs from its initial value |
| `dirtyFields` | `string[]` | Names of all fields that have changed |
| `reset()` | `() => void` | Restores all fields to their initial values |

All three are injected by the proxy and do not exist on the original entity.

---

## Supported field types

| Type | Dirty check | Reset behaviour |
|---|---|---|
| Primitive (`string`, `number`, `boolean`, …) | `Object.is` | Assign snapshot value |
| `Array` / `trackedArray` | Shallow element-by-element `Object.is` | `splice` to snapshot contents |
| `Map` / `trackedMap` | Shallow entry value `Object.is` | `clear` + restore entries |
| `Set` / `trackedSet` | Shallow membership check | `clear` + restore members |
| Nested `DirtyEntity` (single field) | Reference equality + `nested.isDirty` | Same ref → `nested.reset()`; replaced ref → restore original |
| Array of `DirtyEntity` elements | Per-element `Object.is` + `element.isDirty` | Splice to snapshot, then `element.reset()` on each |

**Plain objects are supported but only tracked by reference.** The utility emits a warning at creation time and falls back to `Object.is` comparison (same behaviour as a primitive):

```
[dirtyEntity] Field "address" is a plain object and will only be tracked by reference.
Internal mutations will not be detected.
Wrap it with dirtyEntity() if you need to track nested changes.
```

```ts
const address = { city: 'NY' };
const user = dirtyEntity({ address }); // ⚠ warns

address.city = 'LA';   // internal mutation — NOT detected
user.isDirty;          // false

user.address = { city: 'LA' }; // reference replaced — detected
user.isDirty;                  // true
```

---

## Reactivity

`dirtyEntity` does **not** manage reactivity itself. The entity you pass in is responsible for its own reactive properties. `isDirty` and `dirtyFields` automatically stay reactive because `computeDirtyFields()` reads the entity's tracked fields — consuming their Glimmer tags — so any write that dirties a tag also invalidates those computations.

Supported reactive containers:

```ts
import { trackedObject, trackedArray } from '@ember/reactive/collections';

// Plain reactive object
const user = dirtyEntity(trackedObject({ name: 'Alice' }));

// Class with @tracked fields (recommended)
class User {
  @tracked name = '';
  tags: string[] = [];
  constructor(data: UserShape) {
    this.name = data.name;
    this.tags = trackedArray([...data.tags]) as unknown as string[];
  }
}
const user = dirtyEntity(new User(data));
```

### @tracked and the proxy receiver

Ember's `decorator-transforms` compiles `@tracked` to use a **WeakMap keyed by `this`** inside the generated getter/setter. The proxy passes `target` (the entity instance) as the receiver on all `Reflect.get` / `Reflect.set` calls so the WeakMap lookup always uses the entity — not the proxy — as the key.

---

## Nesting entities

### Single nested entity

```ts
const address = dirtyEntity(new Address(data));
const user    = dirtyEntity(new User({ address }));

address.city = 'LA';

user.isDirty;      // true  — propagates from nested entity
user.dirtyFields;  // ['address']
address.isDirty;   // true

user.reset();      // calls address.reset() recursively
address.isDirty;   // false
address.city;      // original value
```

### Array of nested entities

```ts
const tags = [dirtyEntity(new Tag('ts')), dirtyEntity(new Tag('ember'))];
const user = dirtyEntity(new User({ tags }));

tags[0].label = 'typescript';

user.isDirty;     // true
user.dirtyFields; // ['tags']

user.reset();     // splices array back, then calls tag.reset() on each element
tags[0].label;    // 'ts'
```

### Why you must wrap manually

The utility never auto-wraps nested objects. Detection of a nested entity relies on the **`BRAND` WeakSet**: every proxy returned by `dirtyEntity()` is registered in a module-private `WeakSet<object>`. The `isDirtyEntity()` guard checks `BRAND.has(value)` — a plain class instance or object never passes this check.

```ts
const BRAND = new WeakSet<object>();

function isDirtyEntity(value: unknown): value is DirtyEntity<object> {
  return typeof value === 'object' && value !== null && BRAND.has(value);
}

// At the end of dirtyEntity():
BRAND.add(proxy);
return proxy;
```

Auto-wrapping is intentionally avoided for three reasons:

1. **Intent** — not every nested object should be an entity. Auto-wrapping would silently add tracking to objects used as pure value containers.
2. **Transparency** — you can inspect any value and know immediately whether it is tracked.
3. **Shared references** — a `Tag` instance might appear in multiple parent entities. Auto-wrapping at insertion time would create unexpected shared state between parents.

Concretely:

```ts
// ✗ internal changes NOT detected — tag is not branded
const tag  = new Tag('typescript');
const user = dirtyEntity({ tags: [tag] });
tag.label  = 'ts';
user.isDirty; // false

// ✓ internal changes ARE detected — tag is branded
const tag  = dirtyEntity(new Tag('typescript'));
const user = dirtyEntity({ tags: [tag] });
tag.label  = 'ts';
user.isDirty; // true
```

---

## Validation

The utility validates the entity at creation time and throws for unsupported shapes.

| Violation | Behaviour |
|---|---|
| Symbol-keyed property | Throws: `Symbol-keyed properties are not supported: [Symbol(id)]` |
| Plain object field value | Warns and falls back to reference-only tracking |

---

## How dirty fields are discovered

`computeDirtyFields()` iterates over every tracked key and compares the current value against the snapshot taken at creation:

```
primitives  →  Object.is(current, snapshot)
arrays      →  element-by-element Object.is + element.isDirty for DirtyEntity elements
maps        →  entry-by-entry Object.is on values
sets        →  membership check
dirtyEntity →  !Object.is(current, snapshot) || current.isDirty
```

Because `computeDirtyFields()` *reads* every field, Glimmer's auto-tracking consumes those fields' tags. When any field changes, its tag is dirtied, `isDirty` and `dirtyFields` become stale, and Glimmer re-renders every template binding that consumed them.
