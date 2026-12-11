import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveTo } from '../../src/lib/useDragArrange';

test('moveTo: dropping an item on another puts it in that spot, the rest shift along', () => {
  assert.deepEqual(moveTo(['a', 'b', 'c', 'd'], 'a', 'c'), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveTo(['a', 'b', 'c', 'd'], 'd', 'b'), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moveTo(['a', 'b'], 'a', 'a'), ['a', 'b']);
  assert.deepEqual(moveTo(['a', 'b'], 'x', 'a'), ['a', 'b']);
});
