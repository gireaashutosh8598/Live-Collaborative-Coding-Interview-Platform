async function executeCode({ config, language, source, testCases, fetchImplementation = fetch }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  timeout.unref?.();

  try {
    const response = await fetchImplementation(`${config.executionServiceUrl}/internal/executions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-execution-token': config.executionServiceToken
      },
      body: JSON.stringify({ language, source, testCases }),
      signal: controller.signal
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.error || 'Execution service request failed');
      error.status = 502;
      throw error;
    }
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { executeCode };
