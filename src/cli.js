#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { auditDocs } from './audit.js';
import { helpText, parseArgs, UsageError } from './options.js';
import { renderJsonReport, renderTextReport } from './report.js';

async function main() {
  let options;

  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(`${error.message}\n\n${helpText()}\n`);
      process.exitCode = 2;
      return;
    }

    throw error;
  }

  if (options.help) {
    process.stdout.write(`${helpText()}\n`);
    return;
  }

  if (options.version) {
    const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    process.stdout.write(`${packageJson.version}\n`);
    return;
  }

  const result = await auditDocs(options);
  const output = options.format === 'json'
    ? renderJsonReport(result)
    : renderTextReport(result);

  process.stdout.write(output);

  if (result.summary.errors > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exitCode = 1;
});
