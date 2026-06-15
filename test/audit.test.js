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

test('auditDocs validates anchors through directory index files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'doclink-auditor-'));
  await mkdir(path.join(root, 'guides'));
  await writeFile(path.join(root, 'README.md'), '[Install guide](guides/#install)\n');
  await writeFile(path.join(root, 'guides', 'README.md'), '# Install\n');

  const result = await auditDocs({ root, ignore: [], include: ['.md'] });

  assert.equal(result.summary.errors, 0);
  assert.deepEqual(result.issues, []);
});

test('auditDocs decodes encoded local paths before resolving files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'doclink-auditor-'));
  await mkdir(path.join(root, 'docs'));
  await writeFile(path.join(root, 'README.md'), '[Space guide](docs/space%20guide.md#overview)\n');
  await writeFile(path.join(root, 'docs', 'space guide.md'), '# Overview\n');

  const result = await auditDocs({ root, ignore: [], include: ['.md'] });

  assert.equal(result.summary.errors, 0);
  assert.deepEqual(result.issues, []);
});

test('auditDocs preserves Unicode characters in GitHub-style anchors', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'doclink-auditor-'));
  await writeFile(path.join(root, 'README.md'), [
    '# Café Başlangıç',
    '[Jump to the section](#café-başlangıç)'
  ].join('\n'));

  const result = await auditDocs({ root, ignore: [], include: ['.md'] });

  assert.equal(result.summary.errors, 0);
  assert.deepEqual(result.issues, []);
});

test('auditDocs warns when fragments point at non-Markdown files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'doclink-auditor-'));
  await mkdir(path.join(root, 'assets'));
  await writeFile(path.join(root, 'README.md'), '[Logo symbol](assets/logo.svg#symbol)\n');
  await writeFile(path.join(root, 'assets', 'logo.svg'), '<svg></svg>\n');

  const result = await auditDocs({ root, ignore: [], include: ['.md'] });

  assert.equal(result.summary.errors, 0);
  assert.equal(result.summary.warnings, 1);
  assert.equal(result.issues[0].code, 'anchor-not-checked');
  assert.equal(result.issues[0].severity, 'warning');
});
