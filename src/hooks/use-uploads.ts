'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { uploadFile } from '@/lib/upload/client';
import { useUploadStore } from '@/stores/upload';

const controllers = new Map<string, AbortController>();

export function useUploadManager() {
  const queryClient = useQueryClient();
  const rows = useUploadStore((state) => state.rows);
  const add = useUploadStore((state) => state.add);
  const update = useUploadStore((state) => state.update);
  const active = useRef(new Set<string>());
  const pumpRef = useRef<() => void>(() => undefined);

  const invalidate = useCallback(() => {
    for (const key of ['files', 'providers', 'search', 'trash', 'folders']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  }, [queryClient]);

  const start = useCallback(
    async (id: string) => {
      if (active.current.has(id)) return;
      const row = useUploadStore.getState().rows.find((item) => item.id === id);
      if (!row || row.status === 'done' || row.status === 'canceled') return;
      active.current.add(id);
      const controller = new AbortController();
      controllers.set(id, controller);
      update(id, { status: 'uploading', progress: 0, error: null });
      try {
        const entry = await uploadFile(row.file, row.path, {
          signal: controller.signal,
          onProgress: (progress) => update(id, { progress, status: progress >= 100 ? 'completing' : 'uploading' }),
          onProvider: (providerName) => update(id, { providerName }),
          onUploadId: (remoteUploadId) => update(id, { remoteUploadId }),
        });
        update(id, { status: 'done', progress: 100, error: null, providerName: entry.providerName, remoteUploadId: null });
        invalidate();
      } catch (error) {
        const canceled = error instanceof DOMException && error.name === 'AbortError';
        update(id, {
          status: canceled ? 'canceled' : 'error',
          error: canceled ? null : error instanceof Error ? error.message : 'Upload failed.',
        });
      } finally {
        active.current.delete(id);
        controllers.delete(id);
        pumpRef.current();
      }
    },
    [invalidate, update],
  );

  const pump = useCallback(async () => {
    const state = useUploadStore.getState();
    const running = state.rows.filter((row) => row.status === 'uploading' || row.status === 'completing').length;
    const slots = 2 - running;
    if (slots <= 0) return;
    const queued = state.rows.filter((row) => row.status === 'queued').slice(0, slots);
    for (const row of queued) void start(row.id);
  }, [start]);

  useEffect(() => {
    pumpRef.current = () => void pump();
    void pump();
  }, [rows, pump]);

  const enqueue = useCallback(
    (items: { file: File; path: string }[]) => {
      if (!items.length) return;
      add(items);
      queueMicrotask(() => void pump());
    },
    [add, pump],
  );

  const retry = useCallback(
    (id: string) => {
      update(id, { status: 'queued', progress: 0, error: null });
      queueMicrotask(() => void pump());
    },
    [pump, update],
  );

  const cancel = useCallback((id: string) => {
    controllers.get(id)?.abort();
    const row = useUploadStore.getState().rows.find((item) => item.id === id);
    if (row && (row.status === 'queued' || row.status === 'uploading' || row.status === 'completing')) {
      useUploadStore.getState().update(id, { status: 'canceled', error: null });
    }
  }, []);

  return { rows, enqueue, retry, cancel, invalidate };
}
