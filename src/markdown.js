/**
 * Create a GitHub-style heading slug from Markdown heading text.
 *
 * @param {string} text Heading text to slugify.
 * @returns {string}
 */
export function slugifyHeading(text) {
  const plain = text
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)]\([^)]+\)/g, '$1')
    .replace(/\s+#*\s*$/, '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return plain || 'section';
}

/**
 * Build the set of anchor IDs available in a Markdown document.
 *
 * @param {string} content Markdown source.
 * @returns {Set<string>} GitHub-style heading slugs and inline HTML anchors.
 */
export function buildAnchorIndex(content) {
  const anchors = new Set();
  const counts = new Map();
  const lines = content.split(/\r?\n/);
  let fenced = false;

  for (const line of lines) {
    if (isFence(line)) {
      fenced = !fenced;
      continue;
    }

    if (fenced) {
      continue;
    }

    const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*$/);
    if (heading) {
      const base = slugifyHeading(heading[2]);
      const count = counts.get(base) || 0;
      counts.set(base, count + 1);
      anchors.add(count === 0 ? base : `${base}-${count}`);
    }

    for (const anchor of extractHtmlAnchors(line)) {
      anchors.add(anchor);
    }
  }

  return anchors;
}

/**
 * Extract inline links, image links, reference definitions, reference links, and
 * HTTP autolinks from Markdown content while ignoring fenced and inline code.
 *
 * @param {string} content Markdown source.
 * @param {string} file Source file path attached to each returned link.
 * @returns {object[]}
 */
export function extractMarkdownLinks(content, file) {
  const definitions = collectReferenceDefinitions(content);
  const links = [];
  const lines = content.split(/\r?\n/);
  let fenced = false;

  lines.forEach((line, index) => {
    if (isFence(line)) {
      fenced = !fenced;
      return;
    }

    if (fenced) {
      return;
    }

    const referenceDefinition = line.match(/^ {0,3}\[([^\]]+)]:\s*(.+?)\s*$/);
    if (referenceDefinition) {
      links.push({
        file,
        line: index + 1,
        column: line.indexOf(referenceDefinition[2]) + 1,
        kind: 'reference-definition',
        text: referenceDefinition[1],
        target: parseLinkDestination(referenceDefinition[2]),
        raw: referenceDefinition[0]
      });
      return;
    }

    const masked = maskInlineCode(line);
    links.push(...extractInlineLinks(line, masked, index + 1, file));
    links.push(...extractReferenceLinks(line, masked, index + 1, file, definitions));
    links.push(...extractAutolinks(line, masked, index + 1, file));
  });

  return links;
}

/**
 * Normalize a reference label the same way Markdown reference matching does.
 *
 * @param {string} label Reference label text.
 * @returns {string}
 */
export function normalizeReferenceLabel(label) {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Decode and trim a URL fragment before anchor lookup.
 *
 * @param {string} fragment Fragment with or without a leading hash.
 * @returns {string}
 */
export function normalizeFragment(fragment) {
  if (!fragment) {
    return '';
  }

  const withoutHash = fragment.startsWith('#') ? fragment.slice(1) : fragment;
  try {
    return decodeURIComponent(withoutHash).trim();
  } catch {
    return withoutHash.trim();
  }
}

function collectReferenceDefinitions(content) {
  const definitions = new Map();
  const lines = content.split(/\r?\n/);
  let fenced = false;

  lines.forEach((line) => {
    if (isFence(line)) {
      fenced = !fenced;
      return;
    }

    if (fenced) {
      return;
    }

    const match = line.match(/^ {0,3}\[([^\]]+)]:\s*(.+?)\s*$/);
    if (match) {
      definitions.set(normalizeReferenceLabel(match[1]), parseLinkDestination(match[2]));
    }
  });

  return definitions;
}

function extractInlineLinks(line, masked, lineNumber, file) {
  const links = [];

  for (let index = 0; index < masked.length; index += 1) {
    const isImage = masked[index] === '!' && masked[index + 1] === '[';
    const startsLink = masked[index] === '[' || isImage;
    if (!startsLink) {
      continue;
    }

    const openBracket = isImage ? index + 1 : index;
    const closeBracket = findClosing(masked, openBracket, '[', ']');
    if (closeBracket === -1 || masked[closeBracket + 1] !== '(') {
      continue;
    }

    const closeParen = findClosing(masked, closeBracket + 1, '(', ')');
    if (closeParen === -1) {
      continue;
    }

    const rawTarget = line.slice(closeBracket + 2, closeParen);
    links.push({
      file,
      line: lineNumber,
      column: index + 1,
      kind: isImage ? 'image' : 'inline',
      text: line.slice(openBracket + 1, closeBracket),
      target: parseLinkDestination(rawTarget),
      raw: line.slice(index, closeParen + 1)
    });

    index = closeParen;
  }

  return links;
}

function extractReferenceLinks(line, masked, lineNumber, file, definitions) {
  const links = [];

  for (let index = 0; index < masked.length; index += 1) {
    const isImage = masked[index] === '!' && masked[index + 1] === '[';
    const startsReference = masked[index] === '[' || isImage;
    if (!startsReference) {
      continue;
    }

    if (!isImage && index > 0 && masked[index - 1] === '!') {
      continue;
    }

    const openBracket = isImage ? index + 1 : index;
    const closeText = findClosing(masked, openBracket, '[', ']');
    if (closeText === -1) {
      continue;
    }

    const text = line.slice(openBracket + 1, closeText);
    if (masked[closeText + 1] !== '[') {
      const normalized = normalizeReferenceLabel(text);
      const target = definitions.get(normalized);
      if (!target) {
        continue;
      }

      links.push({
        file,
        line: lineNumber,
        column: index + 1,
        kind: isImage ? 'image-reference' : 'reference',
        text,
        label: text,
        target,
        raw: line.slice(index, closeText + 1)
      });

      index = closeText;
      continue;
    }

    const closeLabel = findClosing(masked, closeText + 1, '[', ']');
    if (closeLabel === -1) {
      continue;
    }

    const label = line.slice(closeText + 2, closeLabel) || text;
    const normalized = normalizeReferenceLabel(label);
    const target = definitions.get(normalized);

    links.push({
      file,
      line: lineNumber,
      column: index + 1,
      kind: target ? (isImage ? 'image-reference' : 'reference') : 'missing-reference',
      text,
      label,
      target: target || '',
      raw: line.slice(index, closeLabel + 1)
    });

    index = closeLabel;
  }

  return links;
}

function extractAutolinks(line, masked, lineNumber, file) {
  const links = [];
  const expression = /<https?:\/\/[^>\s]+>/gi;
  let match;

  while ((match = expression.exec(masked)) !== null) {
    links.push({
      file,
      line: lineNumber,
      column: match.index + 1,
      kind: 'autolink',
      text: match[0].slice(1, -1),
      target: line.slice(match.index + 1, match.index + match[0].length - 1),
      raw: line.slice(match.index, match.index + match[0].length)
    });
  }

  return links;
}

function parseLinkDestination(raw) {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }

  if (trimmed.startsWith('<')) {
    const end = trimmed.indexOf('>');
    return end === -1 ? trimmed.slice(1).trim() : trimmed.slice(1, end).trim();
  }

  let depth = 0;
  for (let index = 0; index < trimmed.length; index += 1) {
    const character = trimmed[index];
    if (character === '(') {
      depth += 1;
    } else if (character === ')') {
      depth -= 1;
    } else if (/\s/.test(character) && depth === 0) {
      return trimmed.slice(0, index);
    }
  }

  return trimmed;
}

function findClosing(value, openIndex, open, close) {
  let depth = 0;

  for (let index = openIndex; index < value.length; index += 1) {
    if (value[index] === '\\') {
      index += 1;
      continue;
    }

    if (value[index] === open) {
      depth += 1;
    } else if (value[index] === close) {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }

  return -1;
}

function maskInlineCode(line) {
  return line.replace(/`[^`]*`/g, (match) => ' '.repeat(match.length));
}

function isFence(line) {
  return /^ {0,3}(```|~~~)/.test(line);
}

function extractHtmlAnchors(line) {
  const anchors = [];
  const expressions = [
    /<a\s+[^>]*(?:id|name)=["']([^"']+)["'][^>]*>/gi,
    /<h[1-6]\s+[^>]*id=["']([^"']+)["'][^>]*>/gi
  ];

  for (const expression of expressions) {
    let match;
    while ((match = expression.exec(line)) !== null) {
      anchors.push(match[1]);
    }
  }

  return anchors;
}
