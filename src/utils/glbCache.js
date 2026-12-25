const bufferPromises = new Map();

/**
 * Fetches a GLB file once and caches the raw ArrayBuffer so multiple Three.js
 * renderers (separate WebGL contexts) can each parse an isolated instance with
 * zero duplicate network downloads and zero cross-context GPU texture errors.
 */
export function fetchGlbArrayBuffer(url, onProgress) {
  if (bufferPromises.has(url)) {
    const cached = bufferPromises.get(url);
    cached.then(() => onProgress?.(100)).catch(() => {});
    return cached;
  }

  const promise = (async () => {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch ${url} (${response.status})`);
    }

    const totalHeader = response.headers.get('content-length');
    const total = totalHeader ? parseInt(totalHeader, 10) : 0;

    if (!response.body || !total) {
      const buf = await response.arrayBuffer();
      onProgress?.(100);
      return buf;
    }

    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      onProgress?.(Math.min(99, Math.round((received / total) * 100)));
    }

    const merged = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    onProgress?.(100);
    return merged.buffer;
  })();

  bufferPromises.set(url, promise);
  promise.catch(() => {
    bufferPromises.delete(url);
  });
  return promise;
}
