'use client';

export type DropFile = { file: File; relativeDir: string };
export type DropResult = { files: DropFile[]; dirs: string[] };

function readFile(entry: FileSystemFileEntry): Promise<File> {
  const { promise, resolve, reject } = Promise.withResolvers<File>();
  entry.file(resolve, reject);
  return promise;
}

async function readDirectory(entry: FileSystemDirectoryEntry, prefix = ''): Promise<DropResult> {
  const dirPath = `${prefix}${entry.name}/`;
  const result: DropResult = { files: [], dirs: [dirPath] };
  const reader = entry.createReader();
  const entries: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve) => reader.readEntries(resolve));
    if (!batch.length) break;
    entries.push(...batch);
  }
  for (const child of entries) {
    if (child.isFile) {
      const file = await readFile(child as FileSystemFileEntry);
      result.files.push({ file, relativeDir: dirPath });
    } else if (child.isDirectory) {
      const nested = await readDirectory(child as FileSystemDirectoryEntry, dirPath);
      result.files.push(...nested.files);
      result.dirs.push(...nested.dirs);
    }
  }
  return result;
}

export async function collectDropItems(dataTransfer: DataTransfer): Promise<DropResult> {
  const items = [...dataTransfer.items].filter((item) => item.kind === 'file');
  if (!items.length) {
    return { files: [...dataTransfer.files].map((file) => ({ file, relativeDir: '' })), dirs: [] };
  }
  const result: DropResult = { files: [], dirs: [] };
  for (const item of items) {
    const entry = item.webkitGetAsEntry();
    if (!entry) continue;
    if (entry.isFile) {
      result.files.push({ file: await readFile(entry as FileSystemFileEntry), relativeDir: '' });
    } else if (entry.isDirectory) {
      const nested = await readDirectory(entry as FileSystemDirectoryEntry);
      result.files.push(...nested.files);
      result.dirs.push(...nested.dirs);
    }
  }
  return result;
}

export function folderFiles(files: FileList): DropResult {
  const result: DropResult = { files: [], dirs: [] };
  for (const file of files) {
    const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath ?? '';
    const parts = relative.split('/');
    const relativeDir = parts.length > 1 ? `${parts.slice(0, -1).join('/')}/` : '';
    if (relativeDir) {
      const segments = relativeDir.slice(0, -1).split('/');
      let current = '';
      for (const segment of segments) {
        current += `${segment}/`;
        if (!result.dirs.includes(current)) result.dirs.push(current);
      }
    }
    result.files.push({ file, relativeDir });
  }
  return result;
}
