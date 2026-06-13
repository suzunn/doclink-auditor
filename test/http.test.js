import assert from 'node:assert/strict';
import test from 'node:test';
import { checkHttpUrl } from '../src/http.js';

test('checkHttpUrl falls back to GET when HEAD is not supported', async () => {
  const calls = [];
  const result = await checkHttpUrl('https://example.com/docs', {
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init.method });
      return { status: init.method === 'HEAD' ? 405 : 200 };
    }
  });

  assert.deepEqual(calls, [
    { url: 'https://example.com/docs', method: 'HEAD' },
    { url: 'https://example.com/docs', method: 'GET' }
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.status, 200);
  assert.equal(result.code, 'remote-ok');
});

test('checkHttpUrl treats protected endpoints as warnings', async () => {
  const result = await checkHttpUrl('https://example.com/private', {
    fetchImpl: async () => ({ status: 403 })
  });

  assert.equal(result.ok, false);
  assert.equal(result.severity, 'warning');
  assert.equal(result.code, 'remote-forbidden');
  assert.equal(result.status, 403);
});

test('checkHttpUrl reports failing HTTP statuses as errors', async () => {
  const result = await checkHttpUrl('https://example.com/missing', {
    fetchImpl: async () => ({ status: 404 })
  });

  assert.equal(result.ok, false);
  assert.equal(result.severity, 'error');
  assert.equal(result.code, 'remote-status');
  assert.equal(result.status, 404);
});

test('checkHttpUrl classifies aborts as timeouts', async () => {
  const abortError = new Error('The operation was aborted.');
  abortError.name = 'AbortError';

  const result = await checkHttpUrl('https://example.com/slow', {
    timeoutMs: 25,
    fetchImpl: async () => {
      throw abortError;
    }
  });

  assert.equal(result.ok, false);
  assert.equal(result.severity, 'error');
  assert.equal(result.code, 'remote-timeout');
  assert.match(result.message, /25ms/);
});
