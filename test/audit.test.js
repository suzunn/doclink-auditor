import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { auditDocs } from '../src/audit.js';

test('auditDocs reports missing files, missing anchors, and unresolved references', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'doclink-auditor-'));
  await mkdir(path.join(root, 'docs'));
  await writeFile(path.join(root, 'README.md'), [
    '# Start',
    '[Usage](docs/usage.md#install)',
    '[Missing file](docs/missing.md)',
    '[Bad anchor](docs/usage.md#missing-section)',
    '[Top](#start)',
    '[Guide][guide]',
    '[No definition][lost]',
    '',
    '[guide]: docs/usage.md#api'
  ].join('\n'));
  await writeFile(path.join(root, 'docs', 'usage.md'), [
    '# Install',
    '## API'
  ].join('\n'));

  const result = await auditDocs({ root, ignore: [], include: ['.md'] });
  const codes = result.issues.map((issue) => issue.code).sort();

  assert.equal(result.summary.files, 2);
  assert.equal(result.summary.errors, 3);
  assert.deepEqual(codes, [
    'missing-anchor',
    'missing-local-target',
    'missing-reference-definition'
  ]);
});

test('auditDocs can check remote links through an injected checker', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'doclink-auditor-'));
  await writeFile(path.join(root, 'README.md'), '[Remote](https://example.com/missing)\n');

  const result = await auditDocs({
    root,
    checkHttp: true,
    checkHttpUrl: async () => ({
      ok: false,
      severity: 'error',
      code: 'remote-status',
      status: 404,
      message: 'The remote link returned HTTP 404.'
    })
  });

  assert.equal(result.summary.checkedHttp, 1);
  assert.equal(result.summary.errors, 1);
  assert.equal(result.issues[0].code, 'remote-status');
});
