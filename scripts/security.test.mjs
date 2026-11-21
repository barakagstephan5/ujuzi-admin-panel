// The admin panel's safety rules: which links may open, when an idle session
// signs out, and removing sessions older versions left in localStorage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDLE_LIMIT_MS, clearLegacySessions, createIdleWatch, safeHref } from '../src/security.js';

test('only plain web links are allowed', () => {
  assert.equal(safeHref('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(safeHref('  http://example.com  '), 'http://example.com/');
  for (const bad of [
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>', 'file:///C:/secret.txt',
    'vbscript:msgbox(1)', '/relative/path', 'example.com', '', '   ', null, undefined, 42, {},
  ]) assert.equal(safeHref(bad), undefined, String(bad));
});

test('an idle session signs out once, after the limit', () => {
  let clock = 0;
  let calls = 0;
  const watch = createIdleWatch({ limitMs: 1000, now: () => clock, onIdle: () => { calls += 1; } });
  clock = 999; assert.equal(watch.check(), false);
  watch.touch();                       // activity at 999
  clock = 1998; assert.equal(watch.check(), false);
  clock = 1999; assert.equal(watch.check(), true);
  clock = 5000; assert.equal(watch.check(), false); // never twice
  watch.touch(); clock = 9000; watch.check();
  assert.equal(calls, 1);
});

test('the default limit is 30 minutes', () => {
  assert.equal(IDLE_LIMIT_MS, 30 * 60 * 1000);
});

test('old saved sessions are removed and nothing else', () => {
  const data = new Map([
    ['sb-abcdef-auth-token', '{"access_token":"x"}'],
    ['sb-abcdef-auth-token-code-verifier', 'v'],
    ['_uk_admin_theme', 'dark'],
    ['_uk_admin_test_phone', '0712345678'],
    ['upload-resume-1', '{}'],
  ]);
  const storage = {
    get length() { return data.size; },
    key: i => [...data.keys()][i] ?? null,
    removeItem: k => { data.delete(k); },
  };
  assert.equal(clearLegacySessions(storage), 2);
  assert.deepEqual([...data.keys()], ['_uk_admin_theme', '_uk_admin_test_phone', 'upload-resume-1']);
  assert.equal(clearLegacySessions(null), 0);
});
