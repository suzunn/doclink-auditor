export const DEFAULT_IGNORE = ['.git', 'node_modules', 'dist', 'coverage'];
export const DEFAULT_INCLUDE = ['.md', '.markdown'];

/**
 * Error type used for invalid CLI options so callers can distinguish usage
 * failures from runtime audit failures.
 */
export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
  }
}

/**
 * Parse CLI arguments into normalized audit options.
 *
 * @param {string[]} argv Command-line arguments without the executable name.
 * @param {object} [env]
 * @param {string} [env.cwd] Default root directory.
 * @returns {object}
 */
export function parseArgs(argv, env = { cwd: process.cwd() }) {
  const options = {
    root: env.cwd,
    format: 'text',
    checkHttp: false,
    timeoutMs: 5000,
    concurrency: 5,
    ignore: [...DEFAULT_IGNORE],
    include: [...DEFAULT_INCLUDE],
    help: false,
    version: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const [flag, inlineValue] = splitInlineValue(arg);

    if (flag === '--help' || flag === '-h') {
      options.help = true;
    } else if (flag === '--version' || flag === '-v') {
      options.version = true;
    } else if (flag === '--root') {
      options.root = readValue(argv, index, inlineValue, flag);
      index += inlineValue === undefined ? 1 : 0;
    } else if (flag === '--format') {
      options.format = readValue(argv, index, inlineValue, flag);
      index += inlineValue === undefined ? 1 : 0;
    } else if (flag === '--check-http') {
      options.checkHttp = true;
    } else if (flag === '--no-check-http') {
      options.checkHttp = false;
    } else if (flag === '--timeout') {
      options.timeoutMs = parsePositiveInteger(readValue(argv, index, inlineValue, flag), flag);
      index += inlineValue === undefined ? 1 : 0;
    } else if (flag === '--concurrency') {
      options.concurrency = parsePositiveInteger(readValue(argv, index, inlineValue, flag), flag);
      index += inlineValue === undefined ? 1 : 0;
    } else if (flag === '--ignore') {
      options.ignore = parseList(readValue(argv, index, inlineValue, flag));
      index += inlineValue === undefined ? 1 : 0;
    } else if (flag === '--include') {
      options.include = parseList(readValue(argv, index, inlineValue, flag));
      index += inlineValue === undefined ? 1 : 0;
    } else {
      throw new UsageError(`Unknown option: ${arg}`);
    }
  }

  if (!['text', 'json'].includes(options.format)) {
    throw new UsageError('--format must be either "text" or "json".');
  }

  if (options.include.length === 0) {
    throw new UsageError('--include must contain at least one file extension.');
  }

  options.include = options.include.map((extension) => (
    extension.startsWith('.') ? extension.toLowerCase() : `.${extension.toLowerCase()}`
  ));

  return options;
}

/**
 * Render the CLI help text.
 *
 * @returns {string}
 */
export function helpText() {
  return [
    'Usage: doclink-auditor [options]',
    '',
    'Options:',
    '  --root <path>          Directory to scan. Defaults to the current directory.',
    '  --format text|json     Output format. Defaults to text.',
    '  --check-http           Probe http:// and https:// links.',
    '  --timeout <ms>         HTTP timeout in milliseconds. Defaults to 5000.',
    '  --concurrency <n>      Maximum concurrent HTTP checks. Defaults to 5.',
    '  --ignore <list>        Comma-separated directory names or relative paths to skip.',
    '  --include <list>       Comma-separated Markdown extensions. Defaults to .md,.markdown.',
    '  --version              Print the package version.',
    '  --help                 Print this help text.'
  ].join('\n');
}

function splitInlineValue(arg) {
  const equalsIndex = arg.indexOf('=');
  if (equalsIndex === -1) {
    return [arg, undefined];
  }

  return [arg.slice(0, equalsIndex), arg.slice(equalsIndex + 1)];
}

function readValue(argv, index, inlineValue, flag) {
  if (inlineValue !== undefined) {
    if (inlineValue === '') {
      throw new UsageError(`${flag} requires a value.`);
    }

    return inlineValue;
  }

  const value = argv[index + 1];
  if (!value || value.startsWith('-')) {
    throw new UsageError(`${flag} requires a value.`);
  }

  return value;
}

function parsePositiveInteger(value, flag) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new UsageError(`${flag} must be a positive integer.`);
  }

  return parsed;
}

function parseList(value) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}
