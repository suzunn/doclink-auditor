import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

export async function findMarkdownFiles(root, options = {}) {
  const resolvedRoot = path.resolve(root);
  const include = new Set((options.include || ['.md', '.markdown']).map((item) => item.toLowerCase()));
  const ignore = options.ignore || [];
  const rootStats = await stat(resolvedRoot);

  if (rootStats.isFile()) {
    return include.has(path.extname(resolvedRoot).toLowerCase()) ? [resolvedRoot] : [];
  }

  const files = [];
  await walk(resolvedRoot, resolvedRoot, include, ignore, files);
  return files.sort((left, right) => left.localeCompare(right));
}

async function walk(root, directory, include, ignore, files) {
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    const relative = path.relative(root, absolute);

    if (entry.isDirectory()) {
      if (!shouldIgnore(relative, entry.name, ignore)) {
        await walk(root, absolute, include, ignore, files);
      }
    } else if (entry.isFile() && include.has(path.extname(entry.name).toLowerCase())) {
      files.push(absolute);
    }
  }
}

function shouldIgnore(relative, basename, ignore) {
  const normalizedRelative = toPosix(relative);

  return ignore.some((pattern) => {
    const normalizedPattern = toPosix(pattern).replace(/\/+$/, '');
    return normalizedPattern === basename
      || normalizedRelative === normalizedPattern
      || normalizedRelative.startsWith(`${normalizedPattern}/`);
  });
}

export function toPosix(value) {
  return value.split(path.sep).join('/');
}
