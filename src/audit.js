import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { findMarkdownFiles, toPosix } from './files.js';
import { buildAnchorIndex, extractMarkdownLinks, normalizeFragment } from './markdown.js';
import { checkHttpUrl } from './http.js';

const SKIPPED_SCHEMES = new Set(['mailto:', 'tel:', 'data:', 'javascript:', 'ftp:']);

/**
 * Audit a Markdown tree for missing files, missing anchors, unresolved
 * references, and optionally unreachable remote links.
 *
 * @param {object} [options]
 * @param {string} [options.root] Directory used as the audit root.
 * @param {string[]} [options.files] Relative files to scan instead of walking root.
 * @param {string[]} [options.ignore] Directory names or relative paths to skip.
 * @param {string[]} [options.include] Markdown file extensions to include.
 * @param {boolean} [options.checkHttp] Whether to probe remote HTTP links.
 * @param {number} [options.timeoutMs] Remote link timeout in milliseconds.
 * @param {number} [options.concurrency] Maximum parallel remote link checks.
 * @param {Function} [options.checkHttpUrl] Optional remote checker for tests.
 * @returns {Promise<{summary: object, issues: object[]}>}
 */
export async function auditDocs(options = {}) {
  const root = path.resolve(options.root || process.cwd());
  const include = options.include || ['.md', '.markdown'];
  const files = options.files
    ? options.files.map((file) => path.resolve(root, file))
    : await findMarkdownFiles(root, { ignore: options.ignore, include });

  const documents = new Map();
  const issues = [];
  const httpTasks = [];
  const summary = {
    root,
    files: files.length,
    links: 0,
    checkedHttp: 0,
    skippedHttp: 0,
    skippedSchemes: 0,
    errors: 0,
    warnings: 0
  };

  for (const file of files) {
    await loadDocument(file, documents);
  }

  for (const file of files) {
    const document = documents.get(file);
    const links = extractMarkdownLinks(document.content, file);

    for (const link of links) {
      summary.links += 1;

      if (link.kind === 'missing-reference') {
        issues.push(createIssue(root, link, {
          code: 'missing-reference-definition',
          severity: 'error',
          message: `I could not find a reference definition for [${link.label}].`
        }));
        continue;
      }

      if (!link.target) {
        issues.push(createIssue(root, link, {
          code: 'empty-target',
          severity: 'error',
          message: 'I found a link with an empty destination.'
        }));
        continue;
      }

      if (isHttpTarget(link.target)) {
        if (options.checkHttp) {
          httpTasks.push(link);
        } else {
          summary.skippedHttp += 1;
        }
        continue;
      }

      if (hasSkippedScheme(link.target)) {
        summary.skippedSchemes += 1;
        continue;
      }

      issues.push(...await validateLocalLink(root, file, link, documents, include));
    }
  }

  const httpResults = await mapLimit(httpTasks, options.concurrency || 5, async (link) => {
    const result = await (options.checkHttpUrl || checkHttpUrl)(link.target, {
      timeoutMs: options.timeoutMs || 5000
    });

    summary.checkedHttp += 1;

    if (!result.ok) {
      return createIssue(root, link, {
        code: result.code,
        severity: result.severity,
        message: result.message,
        status: result.status
      });
    }

    return null;
  });

  issues.push(...httpResults.filter(Boolean));

  summary.errors = issues.filter((issue) => issue.severity === 'error').length;
  summary.warnings = issues.filter((issue) => issue.severity === 'warning').length;

  return {
    summary,
    issues
  };
}

async function validateLocalLink(root, sourceFile, link, documents, include) {
  const issues = [];
  const target = splitTarget(link.target);
  const sourceDirectory = path.dirname(sourceFile);
  const rawPath = target.pathPart || '';
  const resolvedPath = rawPath ? path.resolve(sourceDirectory, safeDecodePath(rawPath)) : sourceFile;
  const targetInfo = await resolveTarget(resolvedPath);

  if (!targetInfo.exists) {
    issues.push(createIssue(root, link, {
      code: 'missing-local-target',
      severity: 'error',
      message: 'I could not find the linked file.'
    }));
    return issues;
  }

  if (!target.fragment) {
    return issues;
  }

  const anchorFile = targetInfo.anchorFile || targetInfo.path;
  if (!isIncludedMarkdown(anchorFile, include)) {
    issues.push(createIssue(root, link, {
      code: 'anchor-not-checked',
      severity: 'warning',
      message: 'I found a fragment on a non-Markdown target, so I could not validate the anchor.'
    }));
    return issues;
  }

  const document = await loadDocument(anchorFile, documents);
  const anchor = normalizeFragment(target.fragment);
  if (!document.anchors.has(anchor)) {
    issues.push(createIssue(root, link, {
      code: 'missing-anchor',
      severity: 'error',
      message: `I could not find the #${anchor} anchor in the linked Markdown file.`
    }));
  }

  return issues;
}

async function loadDocument(file, documents) {
  if (documents.has(file)) {
    return documents.get(file);
  }

  const content = await readFile(file, 'utf8');
  const document = {
    content,
    anchors: buildAnchorIndex(content)
  };
  documents.set(file, document);
  return document;
}

async function resolveTarget(targetPath) {
  try {
    const targetStats = await stat(targetPath);
    if (targetStats.isFile()) {
      return { exists: true, path: targetPath, anchorFile: targetPath };
    }

    if (targetStats.isDirectory()) {
      const anchorFile = await findDirectoryIndex(targetPath);
      return { exists: true, path: targetPath, anchorFile };
    }
  } catch {
    return { exists: false, path: targetPath };
  }

  return { exists: false, path: targetPath };
}

async function findDirectoryIndex(directory) {
  const candidates = ['README.md', 'readme.md', 'index.md'];

  for (const candidate of candidates) {
    const absolute = path.join(directory, candidate);
    try {
      const candidateStats = await stat(absolute);
      if (candidateStats.isFile()) {
        return absolute;
      }
    } catch {
      continue;
    }
  }

  return null;
}

function splitTarget(target) {
  const hashIndex = target.indexOf('#');
  const beforeHash = hashIndex === -1 ? target : target.slice(0, hashIndex);
  const afterHash = hashIndex === -1 ? '' : target.slice(hashIndex + 1);
  const queryIndex = beforeHash.indexOf('?');

  return {
    pathPart: queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex),
    fragment: afterHash
  };
}

function safeDecodePath(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isHttpTarget(target) {
  return /^https?:\/\//i.test(target);
}

function hasSkippedScheme(target) {
  const match = target.match(/^[a-z][a-z0-9+.-]*:/i);
  return Boolean(match && SKIPPED_SCHEMES.has(match[0].toLowerCase()));
}

function isIncludedMarkdown(file, include) {
  return Boolean(file && include.includes(path.extname(file).toLowerCase()));
}

function createIssue(root, link, issue) {
  return {
    file: toPosix(path.relative(root, link.file)),
    line: link.line,
    column: link.column,
    target: link.target,
    code: issue.code,
    severity: issue.severity,
    message: issue.message,
    status: issue.status
  };
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current], current);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, runWorker);
  await Promise.all(workers);
  return results;
}
