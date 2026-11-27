import type { DriveEntry, FileEntry, FolderEntry } from '@/types/drive';

export function mergeEntries(entries: DriveEntry[]): DriveEntry[] {
  const folders = new Map<string, FolderEntry>();
  const files = new Map<string, FileEntry>();
  for (const entry of entries) {
    if (entry.kind === 'folder') {
      const existing = folders.get(entry.path);
      if (!existing) {
        folders.set(entry.path, { ...entry });
      } else {
        for (let index = 0; index < entry.providerIds.length; index += 1) {
          const id = entry.providerIds[index];
          if (!existing.providerIds.includes(id)) {
            existing.providerIds.push(id);
            existing.providerNames.push(entry.providerNames[index]);
            existing.providerTypes.push(entry.providerTypes[index]);
          }
        }
        if (entry.lastModified && (!existing.lastModified || entry.lastModified > existing.lastModified)) {
          existing.lastModified = entry.lastModified;
        }
      }
    } else {
      files.set(entry.id, entry);
    }
  }
  const folderList = [...folders.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
  const fileList = [...files.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
  return [...folderList, ...fileList];
}
