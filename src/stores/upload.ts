'use client';

import { create } from 'zustand';

export type UploadStatus = 'queued' | 'uploading' | 'completing' | 'done' | 'error' | 'canceled';

export type UploadRow = {
  id: string;
  name: string;
  size: number;
  path: string;
  file: File;
  providerName: string | null;
  status: UploadStatus;
  progress: number;
  error: string | null;
  remoteUploadId: string | null;
};

type UploadState = {
  rows: UploadRow[];
  add: (items: { file: File; path: string }[]) => string[];
  update: (id: string, patch: Partial<UploadRow>) => void;
  remove: (id: string) => void;
  clearCompleted: () => void;
};

export const useUploadStore = create<UploadState>((set) => ({
  rows: [],
  add: (items) => {
    const ids = items.map(() => crypto.randomUUID());
    set((state) => ({
      rows: [
        ...state.rows,
        ...items.map((item, index) => ({
          id: ids[index],
          name: item.file.name,
          size: item.file.size,
          path: item.path,
          file: item.file,
          providerName: null,
          status: 'queued' as const,
          progress: 0,
          error: null,
          remoteUploadId: null,
        })),
      ],
    }));
    return ids;
  },
  update: (id, patch) =>
    set((state) => ({ rows: state.rows.map((row) => (row.id === id ? { ...row, ...patch } : row)) })),
  remove: (id) => set((state) => ({ rows: state.rows.filter((row) => row.id !== id) })),
  clearCompleted: () =>
    set((state) => ({ rows: state.rows.filter((row) => !['done', 'canceled'].includes(row.status)) })),
}));
