import 'server-only';
import { ListObjectsV2Command, type ListObjectsV2CommandOutput } from '@aws-sdk/client-s3';
import { cacheGet, cacheSet } from '@/lib/cache';
import { listProviderConfigs } from '@/lib/firestore/providers';
import { mergeEntries } from '@/lib/s3/merge';
import {
  assertActive,
  getTrashFileIndex,
  getTrashFolderIndex,
  getTrashForParent,
  isFileTrashed,
  isHiddenByFolders,
} from '@/lib/firestore/trash';
import { createProviderClient } from '@/lib/s3/client';
import { decodeCursor, encodeCursor, initialCursor, type Cursor } from '@/lib/s3/cursor';
import { normalizeProviderError, type NormalizedProviderError } from '@/lib/s3/errors';
import {
  fileNameOf,
  logicalKey as stripProviderPrefix,
  providerKey,
} from '@/lib/s3/paths';
import { instrumentedSend } from '@/lib/usage/record';
import { LIST_PAGE_SIZE, MAX_SEARCH_TOTAL } from '@/lib/constants';
import type {
  DriveEntry,
  FileEntry,
  FolderEntry,
  ListPage,
  ProviderFailure,
  SearchResponse,
  TrashRecord,
} from '@/types/drive';
import type { ProviderConfig } from '@/types/provider';

export class InvalidCursorError extends Error {
  status = 400;
  code = 'INVALID_CURSOR';
  constructor() {
    super('This page cursor is invalid or expired. Refresh the folder.');
  }
}

function failure(provider: ProviderConfig, error: NormalizedProviderError): ProviderFailure {
  return {
    providerId: provider.id,
    providerName: provider.name,
    code: error.code,
    message: error.message,
  };
}

function folderFromPath(path: string, provider: ProviderConfig, modified: string | null): FolderEntry {
  return {
    kind: 'folder',
    id: `folder:${path}`,
    name: path.slice(0, -1).slice(path.lastIndexOf('/', path.length - 2) + 1),
    path,
    parent: path.slice(0, path.lastIndexOf('/', path.length - 2) + 1),
    providerIds: [provider.id],
    providerNames: [provider.name],
    providerTypes: [provider.type],
    lastModified: modified,
  };
}

function mergeFolder(target: FolderEntry, provider: ProviderConfig, modified: string | null): void {
  if (!target.providerIds.includes(provider.id)) {
    target.providerIds.push(provider.id);
    target.providerNames.push(provider.name);
    target.providerTypes.push(provider.type);
  }
  if (modified && (!target.lastModified || modified > target.lastModified)) target.lastModified = modified;
}

function directTrashKeys(records: TrashRecord[]): {
  folders: Set<string>;
  files: Set<string>;
} {
  const folders = new Set<string>();
  const files = new Set<string>();
  for (const record of records) {
    if (record.kind === 'folder') folders.add(record.path);
    else if (record.providerId) files.add(`${record.providerId}:${record.path}`);
  }
  return { folders, files };
}

export async function listUnified(
  uid: string,
  prefix: string,
  rawCursor: string | null,
  refresh = false,
): Promise<ListPage> {
  await assertActive(uid, undefined, prefix);
  const providers = await listProviderConfigs(uid, true);
  if (!providers.length) return { entries: [], nextCursor: null, providerErrors: [] };

  const cacheKey = `u:${uid}:files:${prefix}:${rawCursor ?? 'first'}:${providers.map((p) => p.id).join(',')}`;
  if (!refresh) {
    const cached = cacheGet<ListPage>(cacheKey);
    if (cached) return cached;
  }

  let cursor: Cursor;
  if (rawCursor) {
    const decoded = decodeCursor(rawCursor);
    if (!decoded) throw new InvalidCursorError();
    cursor = decoded;
  } else {
    cursor = initialCursor(providers.map((p) => p.id));
  }
  for (const provider of providers) {
    if (!cursor.states[provider.id]) cursor.states[provider.id] = { done: false, attempts: 0 };
  }

  const trashRecords = await getTrashForParent(uid, prefix);
  const trash = directTrashKeys(trashRecords);
  const errors: ProviderFailure[] = [];

  const results = await Promise.all(
    providers.map(async (provider) => {
      const state = cursor.states[provider.id];
      if (state.done) return { provider, entries: [] as DriveEntry[], error: null as ProviderFailure | null };
      try {
        const client = await createProviderClient(uid, provider);
        const response = await instrumentedSend<ListObjectsV2CommandOutput>(
          uid,
          provider,
          client,
          new ListObjectsV2Command({
            Bucket: provider.bucket,
            Prefix: providerKey(provider.prefix, prefix),
            Delimiter: '/',
            MaxKeys: LIST_PAGE_SIZE,
            ContinuationToken: state.token,
          }),
        );
        const entries: DriveEntry[] = [];
        for (const item of response.CommonPrefixes ?? []) {
          if (!item.Prefix) continue;
          const path = stripProviderPrefix(provider.prefix, item.Prefix);
          if (!path.startsWith(prefix) || path === prefix) continue;
          entries.push(folderFromPath(path, provider, null));
        }
        for (const item of response.Contents ?? []) {
          if (!item.Key) continue;
          const key = stripProviderPrefix(provider.prefix, item.Key);
          if (!key.startsWith(prefix)) continue;
          if (item.Key.endsWith('/')) {
            if (key === prefix) continue;
            entries.push(folderFromPath(key, provider, item.LastModified?.toISOString() ?? null));
            continue;
          }
          entries.push({
            kind: 'file',
            id: `${provider.id}:${key}`,
            providerId: provider.id,
            providerName: provider.name,
            providerType: provider.type,
            key,
            name: fileNameOf(key),
            parent: key.slice(0, key.lastIndexOf('/') + 1),
            size: item.Size ?? 0,
            lastModified: item.LastModified?.toISOString() ?? '',
            etag: item.ETag?.replace(/"/g, '') ?? null,
            contentType: null,
          });
        }
        state.token = response.NextContinuationToken;
        state.done = !response.NextContinuationToken;
        state.attempts = 0;
        return { provider, entries, error: null };
      } catch (error) {
        state.token = undefined;
        state.attempts += 1;
        state.done = state.attempts >= 3;
        return { provider, entries: [] as DriveEntry[], error: failure(provider, normalizeProviderError(error)) };
      }
    }),
  );

  const allEntries: DriveEntry[] = [];
  for (const result of results) {
    allEntries.push(...result.entries);
    if (result.error) errors.push(result.error);
  }
  const visible = mergeEntries(allEntries).filter((entry) => {
    if (entry.kind === 'folder') return !trash.folders.has(entry.path);
    return !trash.files.has(`${entry.providerId}:${entry.key}`) && !isHiddenByFolders(entry.key, trash.folders);
  });

  const page: ListPage = {
    entries: visible,
    nextCursor: Object.values(cursor.states).some((state) => !state.done) ? encodeCursor(cursor) : null,
    providerErrors: errors,
  };
  cacheSet(cacheKey, page);
  return page;
}

export async function searchDrive(uid: string, query: string): Promise<SearchResponse> {
  const providers = await listProviderConfigs(uid, true);
  const folderTrash = await getTrashFolderIndex(uid);
  const fileTrash = await getTrashFileIndex(uid);
  const errors: ProviderFailure[] = [];
  const files = new Map<string, FileEntry>();
  const folders = new Map<string, FolderEntry>();
  let scanned = 0;
  let truncated = false;
  const lowerQuery = query.toLowerCase();

  await Promise.all(
    providers.map(async (provider) => {
      let token: string | undefined;
      let pages = 0;
      try {
        const client = await createProviderClient(uid, provider);
        while (pages < 5 && files.size + folders.size < MAX_SEARCH_TOTAL) {
          const response = await instrumentedSend<ListObjectsV2CommandOutput>(
            uid,
            provider,
            client,
            new ListObjectsV2Command({
              Bucket: provider.bucket,
              Prefix: provider.prefix,
              MaxKeys: 1000,
              ContinuationToken: token,
            }),
          );
          pages += 1;
          for (const item of response.Contents ?? []) {
            scanned += 1;
            if (!item.Key) continue;
            const key = stripProviderPrefix(provider.prefix, item.Key);
            if (!key) continue;
            const parts = key.endsWith('/') ? key.slice(0, -1).split('/') : key.split('/').slice(0, -1);
            let current = '';
            for (const part of parts) {
              current += `${part}/`;
              if (!folders.has(current) && !isHiddenByFolders(current, folderTrash)) {
                folders.set(current, folderFromPath(current, provider, null));
              } else if (folders.has(current)) {
                mergeFolder(folders.get(current)!, provider, null);
              }
            }
            if (item.Key.endsWith('/')) continue;
            if (
              isHiddenByFolders(key, folderTrash) ||
              (await isFileTrashed(uid, provider.id, key, folderTrash, fileTrash.paths, fileTrash.truncated))
            ) {
              continue;
            }
            const name = fileNameOf(key);
            if (!name.toLowerCase().includes(lowerQuery) && !key.toLowerCase().includes(lowerQuery)) continue;
            files.set(`${provider.id}:${key}`, {
              kind: 'file',
              id: `${provider.id}:${key}`,
              providerId: provider.id,
              providerName: provider.name,
              providerType: provider.type,
              key,
              name,
              parent: key.slice(0, key.lastIndexOf('/') + 1),
              size: item.Size ?? 0,
              lastModified: item.LastModified?.toISOString() ?? '',
              etag: item.ETag?.replace(/"/g, '') ?? null,
              contentType: null,
            });
            if (files.size + folders.size >= MAX_SEARCH_TOTAL) {
              truncated = true;
              break;
            }
          }
          token = response.NextContinuationToken;
          if (!token) break;
        }
        if (token) truncated = true;
      } catch (error) {
        errors.push(failure(provider, normalizeProviderError(error)));
      }
    }),
  );

  const folderMatches = [...folders.values()].filter(
    (folder) => folder.name.toLowerCase().includes(lowerQuery) || folder.path.toLowerCase().includes(lowerQuery),
  );
  const entries = mergeEntries([...folderMatches, ...files.values()]).slice(0, MAX_SEARCH_TOTAL);
  return { query, entries, providerErrors: errors, truncated, scanned };
}

export async function listFolderChildren(uid: string, prefix: string): Promise<{
  folders: FolderEntry[];
  providerErrors: ProviderFailure[];
  truncated: boolean;
}> {
  await assertActive(uid, undefined, prefix);
  const providers = await listProviderConfigs(uid, true);
  const folderTrash = await getTrashFolderIndex(uid);
  const errors: ProviderFailure[] = [];
  const folders = new Map<string, FolderEntry>();
  let truncated = false;

  await Promise.all(
    providers.map(async (provider) => {
      try {
        const client = await createProviderClient(uid, provider);
        const response = await instrumentedSend<ListObjectsV2CommandOutput>(
          uid,
          provider,
          client,
          new ListObjectsV2Command({
            Bucket: provider.bucket,
            Prefix: providerKey(provider.prefix, prefix),
            Delimiter: '/',
            MaxKeys: 1000,
          }),
        );
        if (response.IsTruncated) truncated = true;
        for (const item of response.CommonPrefixes ?? []) {
          if (!item.Prefix) continue;
          const path = stripProviderPrefix(provider.prefix, item.Prefix);
          if (!path.startsWith(prefix) || path === prefix || isHiddenByFolders(path, folderTrash)) continue;
          const existing = folders.get(path);
          if (existing) mergeFolder(existing, provider, null);
          else folders.set(path, folderFromPath(path, provider, null));
        }
      } catch (error) {
        errors.push(failure(provider, normalizeProviderError(error)));
      }
    }),
  );

  return { folders: [...folders.values()].sort((a, b) => a.name.localeCompare(b.name)), providerErrors: errors, truncated };
}
