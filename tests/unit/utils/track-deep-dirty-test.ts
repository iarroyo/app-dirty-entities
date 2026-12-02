import { trackDeepDirty } from 'app-dirty-entities/utils/track-deep-dirty';
import { module, test } from 'qunit';
import { setupTest } from 'app-dirty-entities/tests/helpers';

module('Unit | Utility | track-deep-dirty', function (hooks) {
  setupTest(hooks);

  // -------------------------------------------------------------------------
  // Initial state
  // -------------------------------------------------------------------------

  module('initial state', function () {
    test('isDirty is false on creation', function (assert) {
      const e = trackDeepDirty({ name: 'Alice', age: 30 });
      assert.false(e.isDirty);
    });

    test('dirtyFields is empty on creation', function (assert) {
      const e = trackDeepDirty({ name: 'Alice', age: 30 });
      assert.deepEqual(e.dirtyFields, []);
    });

    test('primitive values are readable', function (assert) {
      const e = trackDeepDirty({ name: 'Alice', age: 30, active: true });
      assert.strictEqual(e.name, 'Alice');
      assert.strictEqual(e.age, 30);
      assert.true(e.active);
    });

    test('nested object values are readable', function (assert) {
      const e = trackDeepDirty({ address: { city: 'SF', zip: '94105' } });
      assert.strictEqual(e.address.city, 'SF');
    });
  });

  // -------------------------------------------------------------------------
  // Primitives
  // -------------------------------------------------------------------------

  module('primitives', function () {
    test('setting a primitive marks it dirty', function (assert) {
      const e = trackDeepDirty({ name: 'Alice' });
      e.name = 'Bob';
      assert.true(e.isDirty);
      assert.deepEqual(e.dirtyFields, ['name']);
    });

    test('setting a primitive to the same value does not mark it dirty', function (assert) {
      const e = trackDeepDirty({ name: 'Alice' });
      e.name = 'Alice';
      assert.false(e.isDirty);
    });

    test('reverting a primitive to its original removes it from dirtyFields', function (assert) {
      const e = trackDeepDirty({ name: 'Alice' });
      e.name = 'Bob';
      assert.true(e.isDirty);
      e.name = 'Alice';
      assert.false(e.isDirty);
      assert.deepEqual(e.dirtyFields, []);
    });

    test('only the changed primitive appears in dirtyFields', function (assert) {
      const e = trackDeepDirty({ name: 'Alice', age: 30 });
      e.age = 31;
      assert.deepEqual(e.dirtyFields, ['age']);
    });
  });

  // -------------------------------------------------------------------------
  // Nested objects (deep tracking)
  // -------------------------------------------------------------------------

  module('nested objects', function () {
    test('mutating a nested property marks the root key dirty', function (assert) {
      const e = trackDeepDirty({ address: { city: 'SF', zip: '94105' } });
      e.address.city = 'LA';
      assert.true(e.isDirty);
      assert.deepEqual(e.dirtyFields, ['address']);
    });

    test('reverting a nested property removes the root key from dirtyFields', function (assert) {
      const e = trackDeepDirty({ address: { city: 'SF' } });
      e.address.city = 'LA';
      e.address.city = 'SF';
      assert.false(e.isDirty);
    });

    test('two root keys with different nested changes are both tracked', function (assert) {
      const e = trackDeepDirty({
        home: { city: 'SF' },
        work: { city: 'NY' },
      });
      e.home.city = 'LA';
      e.work.city = 'Chicago';
      assert.deepEqual(e.dirtyFields, ['home', 'work']);
    });

    test('deeply nested mutations (3+ levels) attribute to the root key', function (assert) {
      const e = trackDeepDirty({ config: { db: { host: 'localhost' } } });
      e.config.db.host = 'prod.db';
      assert.deepEqual(e.dirtyFields, ['config']);
    });

    test('original entity object is mutated in place', function (assert) {
      const original = { name: 'Alice' };
      const e = trackDeepDirty(original);
      e.name = 'Bob';
      assert.strictEqual(original.name, 'Bob');
    });
  });

  // -------------------------------------------------------------------------
  // Self-canceling mutations (bug fix)
  // -------------------------------------------------------------------------

  module('self-canceling mutations', function () {
    test('push then pop leaves entity clean', function (assert) {
      const e = trackDeepDirty({ tags: ['a', 'b'] });
      e.tags.push('c');
      e.tags.pop();
      assert.false(e.isDirty);
    });

    test('nested property set then revert leaves entity clean', function (assert) {
      const e = trackDeepDirty({ address: { city: 'SF' } });
      e.address.city = 'LA';
      e.address.city = 'SF';
      assert.false(e.isDirty);
    });

    test('map set then delete of same key leaves entity clean', function (assert) {
      const e = trackDeepDirty({ meta: new Map<string, string>() });
      e.meta.set('key', 'val');
      e.meta.delete('key');
      assert.false(e.isDirty);
    });

    test('set add then delete of same value leaves entity clean', function (assert) {
      const e = trackDeepDirty({ roles: new Set<string>() });
      e.roles.add('admin');
      e.roles.delete('admin');
      assert.false(e.isDirty);
    });

    test('primitive set then reverted leaves entity clean', function (assert) {
      const e = trackDeepDirty({ count: 0 });
      e.count = 5;
      e.count = 0;
      assert.false(e.isDirty);
    });
  });

  // -------------------------------------------------------------------------
  // Arrays
  // -------------------------------------------------------------------------

  module('arrays', function () {
    test('push marks dirty', function (assert) {
      const e = trackDeepDirty({ tags: ['a'] });
      e.tags.push('b');
      assert.deepEqual(e.dirtyFields, ['tags']);
    });

    test('pop marks dirty', function (assert) {
      const e = trackDeepDirty({ tags: ['a', 'b'] });
      e.tags.pop();
      assert.true(e.isDirty);
    });

    test('splice marks dirty', function (assert) {
      const e = trackDeepDirty({ tags: ['a', 'b', 'c'] });
      e.tags.splice(1, 1);
      assert.true(e.isDirty);
    });

    test('sort marks dirty when order changes', function (assert) {
      const e = trackDeepDirty({ nums: [3, 1, 2] });
      e.nums.sort();
      assert.true(e.isDirty);
    });

    test('nested array tracked to root key', function (assert) {
      const e = trackDeepDirty({ config: { items: [1, 2, 3] } });
      e.config.items.push(4);
      assert.deepEqual(e.dirtyFields, ['config']);
    });
  });

  // -------------------------------------------------------------------------
  // Maps
  // -------------------------------------------------------------------------

  module('maps', function () {
    test('set a new entry marks dirty', function (assert) {
      const e = trackDeepDirty({ meta: new Map<string, string>([['k', 'v']]) });
      e.meta.set('k2', 'v2');
      assert.deepEqual(e.dirtyFields, ['meta']);
    });

    test('update an existing entry marks dirty', function (assert) {
      const e = trackDeepDirty({ meta: new Map([['k', 'v']]) });
      e.meta.set('k', 'changed');
      assert.true(e.isDirty);
    });

    test('set with the same value does not mark dirty', function (assert) {
      const e = trackDeepDirty({ meta: new Map([['k', 'v']]) });
      e.meta.set('k', 'v');
      assert.false(e.isDirty);
    });

    test('delete an existing entry marks dirty', function (assert) {
      const e = trackDeepDirty({ meta: new Map([['k', 'v']]) });
      e.meta.delete('k');
      assert.true(e.isDirty);
    });

    test('clear a non-empty map marks dirty', function (assert) {
      const e = trackDeepDirty({ meta: new Map([['k', 'v']]) });
      e.meta.clear();
      assert.true(e.isDirty);
    });

    test('clear an already-empty map does not mark dirty', function (assert) {
      const e = trackDeepDirty({ meta: new Map<string, string>() });
      e.meta.clear();
      assert.false(e.isDirty);
    });
  });

  // -------------------------------------------------------------------------
  // Sets
  // -------------------------------------------------------------------------

  module('sets', function () {
    test('add a new value marks dirty', function (assert) {
      const e = trackDeepDirty({ roles: new Set(['admin']) });
      e.roles.add('editor');
      assert.deepEqual(e.dirtyFields, ['roles']);
    });

    test('add an existing value does not mark dirty', function (assert) {
      const e = trackDeepDirty({ roles: new Set(['admin']) });
      e.roles.add('admin');
      assert.false(e.isDirty);
    });

    test('delete an existing value marks dirty', function (assert) {
      const e = trackDeepDirty({ roles: new Set(['admin']) });
      e.roles.delete('admin');
      assert.true(e.isDirty);
    });

    test('clear a non-empty set marks dirty', function (assert) {
      const e = trackDeepDirty({ roles: new Set(['admin']) });
      e.roles.clear();
      assert.true(e.isDirty);
    });
  });

  // -------------------------------------------------------------------------
  // Shared references (bug fix)
  // -------------------------------------------------------------------------

  module('shared references', function () {
    test('mutating a shared nested object through one key only marks that key dirty', function (assert) {
      const addr = { city: 'SF' };
      const e = trackDeepDirty({ home: addr, work: addr });

      e.work.city = 'NYC';

      // Only 'work' should be dirty, not 'home'
      assert.deepEqual(e.dirtyFields, ['work']);
      assert.false(e.dirtyFields.includes('home' as never));
    });

    test('mutating through the other shared key marks only that key', function (assert) {
      const addr = { city: 'SF' };
      const e = trackDeepDirty({ home: addr, work: addr });

      e.home.city = 'LA';

      assert.deepEqual(e.dirtyFields, ['home']);
    });
  });

  // -------------------------------------------------------------------------
  // Internal method leakage (bug fix)
  // -------------------------------------------------------------------------

  module('no internal method leakage', function () {
    test('markDirty is not accessible on the proxy', function (assert) {
      const e = trackDeepDirty({ name: 'Alice' }) as unknown as Record<string, unknown>;
      assert.strictEqual(e['markDirty'], undefined);
    });

    test('unmarkDirty is not accessible on the proxy', function (assert) {
      const e = trackDeepDirty({ name: 'Alice' }) as unknown as Record<string, unknown>;
      assert.strictEqual(e['unmarkDirty'], undefined);
    });

    test('_version is not accessible on the proxy', function (assert) {
      const e = trackDeepDirty({ name: 'Alice' }) as unknown as Record<string, unknown>;
      assert.strictEqual(e['_version'], undefined);
    });
  });

  // -------------------------------------------------------------------------
  // reset()
  // -------------------------------------------------------------------------

  module('reset()', function () {
    test('reset restores a changed primitive', function (assert) {
      const e = trackDeepDirty({ name: 'Alice' });
      e.name = 'Bob';
      e.reset();
      assert.strictEqual(e.name, 'Alice');
      assert.false(e.isDirty);
    });

    test('reset restores a changed nested property', function (assert) {
      const e = trackDeepDirty({ address: { city: 'SF' } });
      e.address.city = 'LA';
      e.reset();
      assert.strictEqual(e.address.city, 'SF');
      assert.false(e.isDirty);
    });

    test('reset restores array contents', function (assert) {
      const e = trackDeepDirty({ tags: ['a', 'b'] });
      e.tags.push('c');
      e.reset();
      assert.deepEqual([...e.tags], ['a', 'b']);
      assert.false(e.isDirty);
    });

    test('reset restores map contents', function (assert) {
      const e = trackDeepDirty({ meta: new Map([['k', 'v']]) });
      e.meta.set('k', 'changed');
      e.meta.set('extra', 'x');
      e.reset();
      assert.strictEqual(e.meta.get('k'), 'v');
      assert.false(e.meta.has('extra'));
      assert.false(e.isDirty);
    });

    test('reset restores set contents', function (assert) {
      const e = trackDeepDirty({ roles: new Set(['admin']) });
      e.roles.add('editor');
      e.roles.delete('admin');
      e.reset();
      assert.true(e.roles.has('admin'));
      assert.false(e.roles.has('editor'));
      assert.false(e.isDirty);
    });

    test('reset clears all dirty fields at once', function (assert) {
      const e = trackDeepDirty({ name: 'Alice', age: 30, address: { city: 'SF' } });
      e.name = 'Bob';
      e.age = 99;
      e.address.city = 'LA';
      e.reset();
      assert.false(e.isDirty);
      assert.deepEqual(e.dirtyFields, []);
    });

    test('the entity can be reset multiple times', function (assert) {
      const e = trackDeepDirty({ name: 'Alice' });
      e.name = 'Bob';
      e.reset();
      e.name = 'Carol';
      assert.true(e.isDirty);
      e.reset();
      assert.strictEqual(e.name, 'Alice');
      assert.false(e.isDirty);
    });
  });

  // -------------------------------------------------------------------------
  // clearDirty()
  // -------------------------------------------------------------------------

  module('clearDirty()', function () {
    test('clearDirty clears dirty state without reverting values', function (assert) {
      const e = trackDeepDirty({ name: 'Alice' });
      e.name = 'Bob';
      e.clearDirty();
      assert.false(e.isDirty);
      assert.strictEqual(e.name, 'Bob');
    });

    test('after clearDirty the current values become the new baseline', function (assert) {
      const e = trackDeepDirty({ name: 'Alice' });
      e.name = 'Bob';
      e.clearDirty();

      // 'Bob' is now the baseline — reverting to 'Alice' makes it dirty
      e.name = 'Alice';
      assert.true(e.isDirty);
      assert.deepEqual(e.dirtyFields, ['name']);

      // Going back to 'Bob' (new baseline) makes it clean again
      e.name = 'Bob';
      assert.false(e.isDirty);
    });

    test('clearDirty works on nested objects too', function (assert) {
      const e = trackDeepDirty({ address: { city: 'SF' } });
      e.address.city = 'LA';
      e.clearDirty();
      assert.false(e.isDirty);

      e.address.city = 'NY';
      assert.deepEqual(e.dirtyFields, ['address']); // dirty relative to 'LA' now
    });
  });
});
