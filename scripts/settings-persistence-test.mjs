/**
 * Settings persistence tests: a saved Chat Behavior value must survive the
 * sanitize pass on the next settings load.
 *
 * Run: node scripts/settings-persistence-test.mjs
 */
import { loadTs } from './lib/load-ts.mjs';

const rows = new Map();
globalThis.window = {
  inkwell: {
    dbCall: async (op, payload = {}) => {
      if (op === 'getAllSettings') return { ok: true, data: Object.fromEntries(rows) };
      if (op === 'setSetting') {
        rows.set(String(payload.key), String(payload.value));
        return { ok: true, data: true };
      }
      throw new Error(`unexpected db op: ${op}`);
    },
    appInfo: async () => ({ ok: true, data: { version: '1.3.8' } })
  }
};

const { useSettings } = await loadTs('src/store.ts');
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

// A previous session saved 0 = follow the model's own ceiling. Opening
// Chat Behavior again used to clamp this to 64.
rows.set('maxTokens', JSON.stringify(0));
await useSettings.getState().load();
check('load: saved Max tokens 0 stays 0', useSettings.getState().maxTokens === 0, String(useSettings.getState().maxTokens));

// Change the field the way BehaviorSection does, then reload as on the next visit.
useSettings.getState().set('maxTokens', 8192);
await useSettings.getState().load();
check('reload: saved 8192 stays 8192', useSettings.getState().maxTokens === 8192, String(useSettings.getState().maxTokens));

useSettings.getState().set('maxTokens', 32);
await useSettings.getState().load();
check('reload: a short cap stays 32', useSettings.getState().maxTokens === 32, String(useSettings.getState().maxTokens));

useSettings.getState().set('maxTokens', 999999);
await useSettings.getState().load();
check('reload: above ceiling clamps to 200000', useSettings.getState().maxTokens === 200000, String(useSettings.getState().maxTokens));

rows.set('maxTokens', JSON.stringify('bad'));
await useSettings.getState().load();
check('load: corrupt value falls back to 4096', useSettings.getState().maxTokens === 4096, String(useSettings.getState().maxTokens));

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed === 0 ? `ALL SETTINGS-PERSISTENCE TESTS PASSED (${results.length})` : `${failed} CHECK(S) FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
