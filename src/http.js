/**
 * Probe a remote URL with HEAD first and GET as a fallback for servers that do
 * not support HEAD.
 *
 * @param {string} url Remote URL to check.
 * @param {object} [options]
 * @param {number} [options.timeoutMs] Request timeout in milliseconds.
 * @param {Function} [options.fetchImpl] Fetch implementation to use.
 * @returns {Promise<{ok: boolean, severity: string, code: string, message: string, status?: number}>}
 */
export async function checkHttpUrl(url, options = {}) {
  const timeoutMs = options.timeoutMs || 5000;
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  if (!fetchImpl) {
    return {
      ok: false,
      severity: 'warning',
      code: 'http-unavailable',
      message: 'I could not check the remote link because this Node.js runtime does not expose fetch.'
    };
  }

  try {
    let response = await request(fetchImpl, url, 'HEAD', timeoutMs);

    if (response.status === 405 || response.status === 501) {
      response = await request(fetchImpl, url, 'GET', timeoutMs);
    }

    if (response.status >= 200 && response.status < 400) {
      return {
        ok: true,
        status: response.status,
        severity: 'info',
        code: 'remote-ok',
        message: `The remote link returned HTTP ${response.status}.`
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        status: response.status,
        severity: 'warning',
        code: 'remote-forbidden',
        message: `The remote link returned HTTP ${response.status}, so I treated it as protected rather than broken.`
      };
    }

    return {
      ok: false,
      status: response.status,
      severity: 'error',
      code: 'remote-status',
      message: `The remote link returned HTTP ${response.status}.`
    };
  } catch (error) {
    const timedOut = error.name === 'AbortError';
    return {
      ok: false,
      severity: 'error',
      code: timedOut ? 'remote-timeout' : 'remote-error',
      message: timedOut
        ? `The remote link did not respond within ${timeoutMs}ms.`
        : `I could not check the remote link: ${error.message}`
    };
  }
}

async function request(fetchImpl, url, method, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetchImpl(url, {
      method,
      redirect: 'follow',
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
}
