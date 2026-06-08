/**
 * Render audit results as a human-readable terminal report.
 *
 * @param {{summary: object, issues: object[]}} result Audit result.
 * @returns {string}
 */
export function renderTextReport(result) {
  const { summary, issues } = result;
  const lines = [
    `doclink-auditor scanned ${summary.files} files and ${summary.links} links.`
  ];

  if (summary.checkedHttp > 0) {
    lines.push(`I checked ${summary.checkedHttp} remote links.`);
  } else if (summary.skippedHttp > 0) {
    lines.push(`I skipped ${summary.skippedHttp} remote links because --check-http was not enabled.`);
  }

  if (summary.skippedSchemes > 0) {
    lines.push(`I skipped ${summary.skippedSchemes} links with non-document schemes.`);
  }

  const errors = issues.filter((issue) => issue.severity === 'error');
  const warnings = issues.filter((issue) => issue.severity === 'warning');

  if (errors.length === 0 && warnings.length === 0) {
    lines.push('');
    lines.push('I did not find any broken documentation links.');
    return `${lines.join('\n')}\n`;
  }

  appendIssueGroup(lines, 'Errors', errors);
  appendIssueGroup(lines, 'Warnings', warnings);

  return `${lines.join('\n')}\n`;
}

/**
 * Render audit results as pretty-printed JSON with a trailing newline.
 *
 * @param {{summary: object, issues: object[]}} result Audit result.
 * @returns {string}
 */
export function renderJsonReport(result) {
  return `${JSON.stringify(result, null, 2)}\n`;
}

function appendIssueGroup(lines, title, issues) {
  if (issues.length === 0) {
    return;
  }

  lines.push('');
  lines.push(`${title}:`);

  for (const issue of issues) {
    lines.push(`- ${issue.file}:${issue.line}:${issue.column} ${issue.code} ${issue.target}`);
    lines.push(`  ${issue.message}`);
  }
}
