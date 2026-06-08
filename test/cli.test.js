import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const cliPath = fileURLToPath(new URL('../src/cli.js', import.meta.url));

test('CLI prints JSON and exits cleanly when links are valid', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'doclink-auditor-'));
  await writeFile(path.join(root, 'README.md'), [
    '# Overview',
    '[Overview](#overview)'
  ].join('\n'));

  const result = spawnSync(process.execPath, [cliPath, '--root', root, '--format', 'json'], {
    encoding: 'utf8'
  });

  assert.equal(result.status, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.summary.files, 1);
  assert.equal(payload.summary.errors, 0);
});

test('CLI exits with 1 when a blocking link issue is found', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'doclink-auditor-'));
  await writeFile(path.join(root, 'README.md'), '[Missing](missing.md)\n');

  const result = spawnSync(process.execPath, [cliPath, '--root', root], {
    encoding: 'utf8'
  });

  assert.equal(result.status, 1);
  assert.match(result.stdout, /missing-local-target/);
});
