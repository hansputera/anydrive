'use client';

import { postJson } from '@/lib/api/client';
import type { FileEntry } from '@/types/drive';
import type { InitUploadResponse, UploadPartUrl } from '@/types/usage';

function sendXhr(
  method: string,
  url: string,
  body: Blob | File,
  headers: Record<string, string>,
  onProgress: (loaded: number, total: number) => void,
  signal: AbortSignal,
): Promise<{ etag: string | null }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded, event.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve({ etag: xhr.getResponseHeader('ETag') });
      else reject(new Error(`Upload failed with HTTP ${xhr.status}.`));
    };
    xhr.onerror = () => reject(new Error('The upload was blocked. Check bucket CORS and expose the ETag header.'));
    xhr.onabort = () => reject(new DOMException('Upload canceled', 'AbortError'));
    const abort = () => xhr.abort();
    signal.addEventListener('abort', abort, { once: true });
    xhr.send(body);
  });
}

async function retry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let index = 0; index < attempts; index += 1) {
    try {
      return await fn();
    } catch (error) {
      last = error;
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
    }
  }
  throw last;
}

export async function uploadFile(
  file: File,
  path: string,
  options: {
    signal: AbortSignal;
    onProgress: (progress: number) => void;
    onProvider?: (name: string) => void;
    onUploadId?: (id: string) => void;
    apiBase?: string;
  },
): Promise<FileEntry> {
  const apiBase = options.apiBase ?? '/api/upload';
  const init = await postJson<InitUploadResponse>(`${apiBase}/init`, {
    path,
    name: file.name,
    size: file.size,
    contentType: file.type || 'application/octet-stream',
  });
  options.onProvider?.(init.provider.name);
  options.onUploadId?.(init.uploadId);

  try {
    if (init.mode === 'single') {
      if (!init.url) throw new Error('The provider did not return an upload URL.');
      options.onProgress(0);
      await sendXhr(
        'PUT',
        init.url,
        file,
        { 'Content-Type': file.type || 'application/octet-stream' },
        (loaded, total) => options.onProgress(total ? Math.round((loaded / total) * 100) : 0),
        options.signal,
      );
      options.onProgress(100);
      const response = await postJson<{ entry: FileEntry }>(`${apiBase}/finalize`, { uploadId: init.uploadId });
      return response.entry;
    }

    if (!init.partSize || !init.partCount) throw new Error('The provider did not return multipart details.');
    const partSize = init.partSize;
    const partCount = init.partCount;
    const parts: { partNumber: number; etag: string }[] = [];
    let loadedBytes = 0;
    let cursor = 1;
    const workers = Array.from({ length: Math.min(3, partCount) }, async () => {
      for (;;) {
        const partNumber = cursor;
        cursor += 1;
        if (partNumber > partCount) return;
        const chunk = file.slice((partNumber - 1) * partSize, Math.min(file.size, partNumber * partSize));
        const urls = await postJson<{ parts: UploadPartUrl[] }>(`${apiBase}/parts`, {
          uploadId: init.uploadId,
          partNumbers: [partNumber],
        });
        const url = urls.parts.find((part) => part.partNumber === partNumber)?.url;
        if (!url) throw new Error('The provider did not return a part URL.');
        let reported = 0;
        const result = await retry(() =>
          sendXhr(
            'PUT',
            url,
            chunk,
            {},
            (loaded) => {
              loadedBytes += loaded - reported;
              reported = loaded;
              options.onProgress(Math.min(99, Math.round((loadedBytes / file.size) * 100)));
            },
            options.signal,
          ),
        );
        if (!result.etag) {
          throw new Error('The upload response did not expose an ETag. Add ExposeHeaders: ["ETag"] to the bucket CORS policy.');
        }
        parts.push({ partNumber, etag: result.etag });
      }
    });
    await Promise.all(workers);
    options.onProgress(99);
    const completed = await postJson<{ entry: FileEntry }>(`${apiBase}/complete`, {
      uploadId: init.uploadId,
      parts: parts.sort((a, b) => a.partNumber - b.partNumber),
    });
    options.onProgress(100);
    return completed.entry;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      await postJson(`${apiBase}/abort`, { uploadId: init.uploadId }).catch(() => undefined);
    }
    throw error;
  }
}
