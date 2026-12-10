import test from 'node:test';
import assert from 'node:assert/strict';
import { discoveryZh, discoveryEn } from '../src/archive-discovery-ui.ts';
import { organizerZh, organizerEn } from '../src/archive-organizer-ui.ts';

test('中英双语词条及动态占位符严格一致', () => {
  for (const group of [[discoveryZh, discoveryEn], [organizerZh, organizerEn]]) {
    const base = group[0];
    const baseKeys = Object.keys(base).sort();
    for (const dict of group) {
      assert.deepEqual(Object.keys(dict).sort(), baseKeys);
      for (const key of baseKeys) {
        assert.ok(typeof dict[key] === 'string' && dict[key].length > 0, `空值检查: ${key}`);
        assert.deepEqual((base[key].match(/\{\w+\}/g) ?? []).sort(), (dict[key].match(/\{\w+\}/g) ?? []).sort(), key);
      }
    }
  }
});
