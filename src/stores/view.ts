'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { DriveEntry } from '@/types/drive';

type SortKey = 'name' | 'modified' | 'size';

type ViewState = {
  layout: 'grid' | 'list';
  sortKey: SortKey;
  sortDirection: 'asc' | 'desc';
  setLayout: (layout: 'grid' | 'list') => void;
  toggleLayout: () => void;
  setSort: (key: SortKey, direction?: 'asc' | 'desc') => void;
};

export const useViewStore = create<ViewState>()(
  persist(
    (set, get) => ({
      layout: 'grid',
      sortKey: 'name',
      sortDirection: 'asc',
      setLayout: (layout) => set({ layout }),
      toggleLayout: () => set({ layout: get().layout === 'grid' ? 'list' : 'grid' }),
      setSort: (sortKey, direction) =>
        set({
          sortKey,
          sortDirection: direction ?? (get().sortKey === sortKey && get().sortDirection === 'asc' ? 'desc' : 'asc'),
        }),
    }),
    { name: 'anydrive-view' },
  ),
);

type UiState = {
  sidebarOpen: boolean;
  detailsOpen: boolean;
  previewEntries: DriveEntry[];
  previewIndex: number;
  uploadRequest: number;
  folderUploadRequest: number;
  newFolderRequest: number;
  setSidebarOpen: (open: boolean) => void;
  setDetailsOpen: (open: boolean) => void;
  openPreview: (entries: DriveEntry[], index?: number) => void;
  closePreview: () => void;
  setPreviewIndex: (index: number) => void;
  requestUpload: () => void;
  requestFolderUpload: () => void;
  requestNewFolder: () => void;
};

export const useUiStore = create<UiState>((set) => ({
  sidebarOpen: false,
  detailsOpen: false,
  previewEntries: [],
  previewIndex: 0,
  uploadRequest: 0,
  folderUploadRequest: 0,
  newFolderRequest: 0,
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setDetailsOpen: (detailsOpen) => set({ detailsOpen }),
  openPreview: (previewEntries, index = 0) => set({ previewEntries, previewIndex: index }),
  closePreview: () => set({ previewEntries: [], previewIndex: 0 }),
  setPreviewIndex: (previewIndex) => set({ previewIndex }),
  requestUpload: () => set((state) => ({ uploadRequest: state.uploadRequest + 1 })),
  requestFolderUpload: () => set((state) => ({ folderUploadRequest: state.folderUploadRequest + 1 })),
  requestNewFolder: () => set((state) => ({ newFolderRequest: state.newFolderRequest + 1 })),
}));
