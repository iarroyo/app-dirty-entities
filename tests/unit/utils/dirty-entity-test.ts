import { dirtyEntity } from 'app-dirty-entities/utils/dirty-entity';
import { module, test } from 'qunit';
import { setupTest } from 'app-dirty-entities/tests/helpers';

module('Unit | Utility | dirty-entity', function (hooks) {
  setupTest(hooks);

  // -------------------------------------------------------------------------
  // Initial state
  // -------------------------------------------------------------------------

  module('initial state', function () {
    test('isDirty is false on creation', function (assert) {
      const e = dirtyEntity({ name: 'Alice', age: 30 });
      assert.false(e.isDirty);
    });

    test('dirtyFields is empty on creation', function (assert) {
      const e = dirtyEntity({ name: 'Alice', age: 30 });
      assert.deepEqual(e.dirtyFields, []);
    });

    test('initial primitive values are accessible', function (assert) {
      const e = dirtyEntity({ name: 'Alice', age: 30, active: true });
      assert.strictEqual(e.name, 'Alice');
      assert.strictEqual(e.age, 30);
      assert.true(e.active);
    });

    test('initial array values are accessible', function (assert) {
      const e = dirtyEntity({ tags: ['a', 'b'] });
      assert.deepEqual([...e.tags], ['a', 'b']);
    });

    test('initial Map values are accessible', function (assert) {
      const e = dirtyEntity({ meta: new Map([['key', 'val']]) });
      assert.strictEqual(e.meta.get('key'), 'val');
    });

    test('initial Set values are accessible', function (assert) {
      const e = dirtyEntity({ roles: new Set(['admin', 'user']) });
      assert.true(e.roles.has('admin'));
    });
  });

  // -------------------------------------------------------------------------
  // Primitives
  // -------------------------------------------------------------------------

  module('primitives', function () {
    test('setting a primitive marks it dirty', function (assert) {
      const e = dirtyEntity({ name: 'Alice' });
      e.name = 'Bob';
      assert.true(e.isDirty);
      assert.deepEqual(e.dirtyFields, ['name']);
    });

    test('setting a primitive to the same value does not mark it dirty', function (assert) {
      const e = dirtyEntity({ name: 'Alice' });
      e.name = 'Alice';
      assert.false(e.isDirty);
    });

    test('only the changed primitive appears in dirtyFields', function (assert) {
      const e = dirtyEntity({ name: 'Alice', age: 30 });
      e.age = 31;
      assert.deepEqual(e.dirtyFields, ['age']);
    });

    test('null and undefined primitives are supported', function (assert) {
      const e = dirtyEntity({ value: null as null | string });
      assert.false(e.isDirty);
      e.value = 'hello';
      assert.true(e.isDirty);
    });

    test('number 0 and boolean false are not considered dirty', function (assert) {
      const e = dirtyEntity({ count: 0, flag: false });
      assert.false(e.isDirty);
    });
  });

  // -------------------------------------------------------------------------
  // Arrays
  // -------------------------------------------------------------------------

  module('arrays', function () {
    test('pushing to an array marks it dirty', function (assert) {
      const e = dirtyEntity({ tags: ['a', 'b'] });
      e.tags.push('c');
      assert.true(e.isDirty);
      assert.deepEqual(e.dirtyFields, ['tags']);
    });

    test('removing from an array marks it dirty', function (assert) {
      const e = dirtyEntity({ tags: ['a', 'b'] });
      e.tags.pop();
      assert.true(e.isDirty);
    });

    test('mutating then restoring an array removes it from dirtyFields', function (assert) {
      const e = dirtyEntity({ tags: ['a', 'b'] });
      e.tags.push('c');
      e.tags.pop();
      assert.false(e.isDirty);
    });

    test('replacing an array property marks it dirty', function (assert) {
      const e = dirtyEntity({ tags: ['a', 'b'] as string[] });
      e.tags = ['x', 'y', 'z'];
      assert.deepEqual([...e.tags], ['x', 'y', 'z']);
      assert.true(e.isDirty);
    });
  });

  // -------------------------------------------------------------------------
  // Maps
  // -------------------------------------------------------------------------

  module('maps', function () {
    test('setting a new map entry marks it dirty', function (assert) {
      const e = dirtyEntity({ meta: new Map<string, string>([['k', 'v']]) });
      e.meta.set('k2', 'v2');
      assert.true(e.isDirty);
      assert.deepEqual(e.dirtyFields, ['meta']);
    });

    test('updating an existing map entry marks it dirty', function (assert) {
      const e = dirtyEntity({ meta: new Map([['k', 'v']]) });
      e.meta.set('k', 'changed');
      assert.true(e.isDirty);
    });

    test('deleting a map entry marks it dirty', function (assert) {
      const e = dirtyEntity({ meta: new Map([['k', 'v']]) });
      e.meta.delete('k');
      assert.true(e.isDirty);
    });
  });

  // -------------------------------------------------------------------------
  // Sets
  // -------------------------------------------------------------------------

  module('sets', function () {
    test('adding a value to a set marks it dirty', function (assert) {
      const e = dirtyEntity({ roles: new Set(['admin']) });
      e.roles.add('editor');
      assert.true(e.isDirty);
      assert.deepEqual(e.dirtyFields, ['roles']);
    });

    test('deleting a value from a set marks it dirty', function (assert) {
      const e = dirtyEntity({ roles: new Set(['admin']) });
      e.roles.delete('admin');
      assert.true(e.isDirty);
    });
  });

  // -------------------------------------------------------------------------
  // Mixed entity
  // -------------------------------------------------------------------------

  module('mixed entity', function () {
    test('tracks multiple dirty fields simultaneously', function (assert) {
      const e = dirtyEntity({
        name: 'Alice',
        tags: ['a'],
        meta: new Map([['k', 'v']]),
        roles: new Set(['admin']),
      });

      e.name = 'Bob';
      e.tags.push('b');
      e.meta.set('k', 'changed');

      assert.true(e.isDirty);
      assert.deepEqual(e.dirtyFields, ['name', 'tags', 'meta']);
    });
  });

  // -------------------------------------------------------------------------
  // validation
  // -------------------------------------------------------------------------

  module('validation', function () {
    test('throws when entity has symbol-keyed properties', function (assert) {
      const sym = Symbol('id');
      const entity = { name: 'Alice', [sym]: 42 } as unknown as Record<
        string,
        string
      >;
      assert.throws(
        () => dirtyEntity(entity),
        /Symbol-keyed properties are not supported/,
      );
    });

    test('warns when a field value is a plain object', function (assert) {
      const original = console.warn;
      const warnings: string[] = [];
      console.warn = (...args: unknown[]) => warnings.push(String(args[0]));

      const address = { city: 'NY' };
      dirtyEntity({ address } as unknown as Record<string, string>);

      console.warn = original;
      assert.true(warnings.some((w) => w.includes('Field "address"')));
      assert.true(warnings.some((w) => w.includes('only be tracked by reference')));
    });

    test('plain object field is clean when the same reference is kept', function (assert) {
      const address = { city: 'NY' };
      const e = dirtyEntity({ address } as unknown as Record<string, string>);
      assert.false(e.isDirty);
    });

    test('plain object field is dirty when the reference is replaced', function (assert) {
      const e = dirtyEntity(
        { address: { city: 'NY' } } as unknown as Record<string, string>,
      );
      (e as unknown as Record<string, unknown>)['address'] = { city: 'LA' };
      assert.true(e.isDirty);
      assert.deepEqual(e.dirtyFields, ['address']);
    });

    test('plain object field internal mutation is NOT detected', function (assert) {
      const address = { city: 'NY' };
      const e = dirtyEntity({ address } as unknown as Record<string, string>);
      address.city = 'LA'; // mutate in-place — reference unchanged
      assert.false(e.isDirty);
    });
  });

  // -------------------------------------------------------------------------
  // nested DirtyEntity
  // -------------------------------------------------------------------------

  module('nested DirtyEntity', function () {
    test('accepts a DirtyEntity field without throwing', function (assert) {
      const address = dirtyEntity({ city: 'NY' });
      assert.ok(dirtyEntity({ name: 'Alice', address }));
    });

    test('is clean when nested reference is unchanged and nested entity is clean', function (assert) {
      const address = dirtyEntity({ city: 'NY' });
      const user = dirtyEntity({ name: 'Alice', address });
      assert.false(user.isDirty);
    });

    test('is dirty when nested entity has internal changes', function (assert) {
      const address = dirtyEntity({ city: 'NY' });
      const user = dirtyEntity({ name: 'Alice', address });
      address.city = 'LA';
      assert.true(user.isDirty);
      assert.deepEqual(user.dirtyFields, ['address']);
    });

    test('is dirty when nested reference is replaced', function (assert) {
      const address = dirtyEntity({ city: 'NY' });
      const user = dirtyEntity({ name: 'Alice', address });
      user.address = dirtyEntity({ city: 'LA' });
      assert.true(user.isDirty);
      assert.deepEqual(user.dirtyFields, ['address']);
    });

    test('reset() recursively resets a nested dirty entity', function (assert) {
      const address = dirtyEntity({ city: 'NY' });
      const user = dirtyEntity({ name: 'Alice', address });
      address.city = 'LA';
      user.reset();
      assert.false(user.isDirty);
      assert.false(address.isDirty);
      assert.strictEqual(address.city, 'NY');
    });

    test('reset() restores the original nested reference', function (assert) {
      const address = dirtyEntity({ city: 'NY' });
      const user = dirtyEntity({ name: 'Alice', address });
      const original = user.address;
      user.address = dirtyEntity({ city: 'LA' });
      user.reset();
      assert.false(user.isDirty);
      assert.strictEqual(user.address, original);
    });
  });

  // -------------------------------------------------------------------------
  // array of DirtyEntities
  // -------------------------------------------------------------------------

  module('array of DirtyEntities', function () {
    test('is clean when all elements are clean', function (assert) {
      const tags = [dirtyEntity({ label: 'ts' }), dirtyEntity({ label: 'ember' })];
      const user = dirtyEntity({ name: 'Alice', tags });
      assert.false(user.isDirty);
    });

    test('is dirty when an element has internal changes', function (assert) {
      const tags = [dirtyEntity({ label: 'ts' }), dirtyEntity({ label: 'ember' })];
      const user = dirtyEntity({ name: 'Alice', tags });
      tags[0]!.label = 'typescript';
      assert.true(user.isDirty);
      assert.deepEqual(user.dirtyFields, ['tags']);
    });

    test('is dirty when an element is replaced in the array', function (assert) {
      const tags = [dirtyEntity({ label: 'ts' })];
      const user = dirtyEntity({ name: 'Alice', tags });
      user.tags[0] = dirtyEntity({ label: 'ember' });
      assert.true(user.isDirty);
    });

    test('is dirty when an element is added', function (assert) {
      const tags = [dirtyEntity({ label: 'ts' })];
      const user = dirtyEntity({ name: 'Alice', tags });
      user.tags.push(dirtyEntity({ label: 'ember' }));
      assert.true(user.isDirty);
    });

    test('reset() restores the array and resets dirty elements', function (assert) {
      const tags = [dirtyEntity({ label: 'ts' }), dirtyEntity({ label: 'ember' })];
      const user = dirtyEntity({ name: 'Alice', tags });
      tags[0]!.label = 'typescript';
      user.reset();
      assert.false(user.isDirty);
      assert.false(tags[0]!.isDirty);
      assert.strictEqual(tags[0]!.label, 'ts');
    });

    test('reset() removes added elements and resets remaining', function (assert) {
      const original = dirtyEntity({ label: 'ts' });
      const user = dirtyEntity({ name: 'Alice', tags: [original] });
      user.tags.push(dirtyEntity({ label: 'ember' }));
      original.label = 'typescript';
      user.reset();
      assert.false(user.isDirty);
      assert.strictEqual(user.tags.length, 1);
      assert.strictEqual(user.tags[0]!.label, 'ts');
    });
  });

  // -------------------------------------------------------------------------
  // reset()
  // -------------------------------------------------------------------------

  module('reset()', function () {
    test('reset clears dirty state for primitives', function (assert) {
      const e = dirtyEntity({ name: 'Alice' });
      e.name = 'Bob';
      e.reset();
      assert.false(e.isDirty);
      assert.strictEqual(e.name, 'Alice');
    });

    test('reset restores original array contents', function (assert) {
      const e = dirtyEntity({ tags: ['a', 'b'] });
      e.tags.push('c');
      e.reset();
      assert.false(e.isDirty);
      assert.deepEqual([...e.tags], ['a', 'b']);
    });

    test('reset restores original map contents', function (assert) {
      const e = dirtyEntity({ meta: new Map([['k', 'v']]) });
      e.meta.set('k', 'changed');
      e.meta.set('extra', 'value');
      e.reset();
      assert.false(e.isDirty);
      assert.strictEqual(e.meta.get('k'), 'v');
      assert.false(e.meta.has('extra'));
    });

    test('reset restores original set contents', function (assert) {
      const e = dirtyEntity({ roles: new Set(['admin']) });
      e.roles.add('editor');
      e.roles.delete('admin');
      e.reset();
      assert.false(e.isDirty);
      assert.true(e.roles.has('admin'));
      assert.false(e.roles.has('editor'));
    });

    test('reset clears all dirty fields at once', function (assert) {
      const e = dirtyEntity({ name: 'Alice', age: 30, tags: ['x'] });
      e.name = 'Bob';
      e.age = 99;
      e.tags.push('y');
      e.reset();
      assert.false(e.isDirty);
      assert.deepEqual(e.dirtyFields, []);
    });

    test('the same entity can be reset multiple times', function (assert) {
      const e = dirtyEntity({ name: 'Alice' });
      e.name = 'Bob';
      e.reset();
      e.name = 'Carol';
      assert.true(e.isDirty);
      e.reset();
      assert.false(e.isDirty);
      assert.strictEqual(e.name, 'Alice');
    });
  });
});
