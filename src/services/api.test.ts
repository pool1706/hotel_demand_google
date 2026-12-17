import assert from 'node:assert/strict';
import test from 'node:test';

import { parseApiPayload } from './api.ts';

test('parses valid 200 JSON dataset payload', () => {
  const result = parseApiPayload<{ hasDataset: boolean }>(
    '{"hasDataset":true}',
    200,
    'application/json',
    '/api/dataset/upload',
  );
  assert.equal(result.hasDataset, true);
});

test('surfaces HTML proxy redirect cleanly instead of blaming FastAPI JSON', () => {
  assert.throws(
    () =>
      parseApiPayload(
        '<!DOCTYPE html><html><head><title>Session Check</title></head><body>Redirect</body></html>',
        200,
        'text/html; charset=utf-8',
        'https://example.run.app/__cookie_check.html',
      ),
    (err: Error) => {
      assert.match(err.message, /Received HTML \("Session Check"\) instead of JSON/);
      assert.match(err.message, /redirected to/);
      return true;
    },
  );
});

test('extracts FastAPI detail string and Pydantic validation detail arrays', () => {
  assert.throws(
    () =>
      parseApiPayload(
        '{"detail":"CSV must contain at least 2 columns."}',
        400,
        'application/json',
        '/api/dataset/upload',
      ),
    /CSV must contain at least 2 columns\./,
  );

  assert.throws(
    () =>
      parseApiPayload(
        '{"detail":[{"loc":["body","file"],"msg":"Field required"}]}',
        422,
        'application/json',
        '/api/dataset/upload',
      ),
    /body\.file: Field required/,
  );
});

test('reports actual diagnostic info when 200 response has malformed non-HTML body', () => {
  assert.throws(
    () =>
      parseApiPayload(
        '{"hasDataset": true',
        200,
        'application/json',
        '/api/dataset/upload',
      ),
    (err: Error) => {
      assert.match(err.message, /Backend returned malformed JSON \(HTTP 200/);
      return true;
    },
  );
});
