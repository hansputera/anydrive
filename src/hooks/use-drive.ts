'use client';

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api/client';
import type { DriveEntry, FilesResponse, FoldersResponse, SearchResponse, StarRecord, TrashRecord } from '@/types/drive';
import type { ProviderSettingsResponse } from '@/types/provider';

export function useProviders() {
  return useQuery({
    queryKey: ['providers'],
    queryFn: () => apiFetch<ProviderSettingsResponse>('/api/providers'),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

export function useFiles(prefix: string) {
  return useInfiniteQuery({
    queryKey: ['files', prefix],
    queryFn: ({ pageParam }) =>
      apiFetch<FilesResponse>(
        `/api/files?prefix=${encodeURIComponent(prefix)}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : '&refresh=1'}`,
      ),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 8_000,
  });
}

export function useSearch(query: string) {
  return useQuery({
    queryKey: ['search', query],
    queryFn: () => apiFetch<SearchResponse>(`/api/search?q=${encodeURIComponent(query)}`),
    enabled: query.trim().length >= 2,
    staleTime: 30_000,
  });
}

export function useStars() {
  return useQuery({
    queryKey: ['stars'],
    queryFn: () => apiFetch<{ stars: StarRecord[] }>('/api/stars'),
    staleTime: 15_000,
  });
}

export function useTrash() {
  return useQuery({
    queryKey: ['trash'],
    queryFn: () => apiFetch<{ records: TrashRecord[]; totalFiles: number; knownBytes: number }>('/api/trash'),
    staleTime: 15_000,
  });
}

export function useFolderChildren(prefix: string, enabled = true) {
  return useQuery({
    queryKey: ['folders', prefix],
    queryFn: () => apiFetch<FoldersResponse>(`/api/files/folders?prefix=${encodeURIComponent(prefix)}`),
    enabled,
    staleTime: 15_000,
  });
}

export function useInvalidateDrive() {
  const client = useQueryClient();
  return () => {
    for (const key of ['files', 'search', 'providers', 'stars', 'trash', 'folders']) {
      void client.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function mergePages(pages: FilesResponse[]): DriveEntry[] {
  const folders = new Map<string, Extract<DriveEntry, { kind: 'folder' }>>();
  const files = new Map<string, Extract<DriveEntry, { kind: 'file' }>>();
  for (const page of pages) {
    for (const entry of page.entries) {
      if (entry.kind === 'folder') {
        const existing = folders.get(entry.path);
        if (existing) {
          for (let index = 0; index < entry.providerIds.length; index += 1) {
            const id = entry.providerIds[index];
            if (!existing.providerIds.includes(id)) {
              existing.providerIds.push(id);
              existing.providerNames.push(entry.providerNames[index]);
              existing.providerTypes.push(entry.providerTypes[index]);
            }
          }
        } else {
          folders.set(entry.path, { ...entry });
        }
      } else {
        files.set(entry.id, entry);
      }
    }
  }
  return [...folders.values(), ...files.values()];
}

export function sortEntries(entries: DriveEntry[], key: 'name' | 'modified' | 'size', direction: 'asc' | 'desc') {
  const multiplier = direction === 'asc' ? 1 : -1;
  return [...entries].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    let result = 0;
    if (key === 'name') result = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    if (key === 'modified') {
      const aTime = a.kind === 'file' ? a.lastModified : a.lastModified;
      const bTime = b.kind === 'file' ? b.lastModified : b.lastModified;
      result = (aTime ?? '').localeCompare(bTime ?? '');
    }
    if (key === 'size') {
      const aSize = a.kind === 'file' ? a.size : -1;
      const bSize = b.kind === 'file' ? b.size : -1;
      result = aSize - bSize;
    }
    return result * multiplier;
  });
}
