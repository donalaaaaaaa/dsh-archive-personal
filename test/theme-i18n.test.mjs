import test from 'node:test';
import assert from 'node:assert/strict';
import { zh, en } from '../src/shared/i18n.ts';

test('中英双语词条及动态占位符严格一致', () => {
  const baseKeys = Object.keys(zh).sort();
  assert.deepEqual(Object.keys(en).sort(), baseKeys);
  for (const dict of [zh, en]) {
    for (const key of baseKeys) {
      assert.ok(typeof dict[key] === 'string' && dict[key].length > 0, `空值检查: ${key}`);
      assert.deepEqual((zh[key].match(/\{\w+\}/g) ?? []).sort(), (dict[key].match(/\{\w+\}/g) ?? []).sort(), key);
    }
  }
});
