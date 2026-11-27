import { MAX_LOGICAL_SEGMENTS, MAX_S3_KEY_BYTES } from '@/lib/constants';

export class PathError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export function normalizeFolderPath(path: string): string {
  if (!path) return '';
  let value = path.trim();
  if (!value) return '';
  value = value.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '').replace(/\/{2,}/g, '/');
  if (!value) return '';
  const segments = value.split('/');
  if (segments.length > MAX_LOGICAL_SEGMENTS) {
    throw new PathError('PATH_TOO_DEEP', `Paths are limited to ${MAX_LOGICAL_SEGMENTS} levels.`);
  }
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..' || segment.includes('\0')) {
      throw new PathError('INVALID_PATH', 'The path contains an invalid segment.');
    }
  }
  return `${segments.join('/')}/`;
}

export function splitSegments(path: string): string[] {
  const normalized = normalizeFolderPath(path);
  return normalized ? normalized.slice(0, -1).split('/') : [];
}

export function parentOf(key: string): string {
  const normalized = key.endsWith('/') ? key : key;
  const withoutTrailing = normalized.endsWith('/') ? normalized.slice(0, -1) : normalized;
  const index = withoutTrailing.lastIndexOf('/');
  return index === -1 ? '' : `${withoutTrailing.slice(0, index)}/`;
}

export function joinPath(parent: string, name: string): string {
  const folder = parent ? normalizeFolderPath(parent) : '';
  return `${folder}${name}`;
}

export function safeName(input: string): string {
  const name = input.trim();
  if (!name || name.length > 255) {
    throw new PathError('INVALID_NAME', 'Use a name between 1 and 255 characters.');
  }
  if (name === '.' || name === '..' || /[/\\\0]/.test(name) || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new PathError('INVALID_NAME', 'Names cannot contain slashes or control characters.');
  }
  return name;
}

export function assertLogicalKey(key: string): string {
  if (!key || key.endsWith('/')) {
    throw new PathError('INVALID_PATH', 'A file key is required.');
  }
  const segments = key.split('/');
  if (segments.length > MAX_LOGICAL_SEGMENTS + 1) {
    throw new PathError('PATH_TOO_DEEP', `Paths are limited to ${MAX_LOGICAL_SEGMENTS} levels.`);
  }
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..' || /[\u0000-\u001f\u007f]/.test(segment)) {
      throw new PathError('INVALID_PATH', 'The path contains an invalid segment.');
    }
  }
  return key;
}

export function assertPrefix(prefix: string): string {
  if (!prefix) return '';
  if (!prefix.endsWith('/')) {
    throw new PathError('INVALID_PATH', 'Folder paths must end with a slash.');
  }
  const normalized = normalizeFolderPath(prefix);
  if (normalized !== prefix) {
    throw new PathError('INVALID_PATH', 'The path is not normalized.');
  }
  return normalized;
}

export function providerKey(prefix: string, logicalKey: string): string {
  return `${prefix}${logicalKey}`;
}

export function logicalKey(prefix: string, s3Key: string): string {
  return prefix && s3Key.startsWith(prefix) ? s3Key.slice(prefix.length) : s3Key;
}

export function validateS3KeyLength(providerPrefix: string, key: string): void {
  const bytes = Buffer.byteLength(providerPrefix + key, 'utf8');
  if (bytes > MAX_S3_KEY_BYTES) {
    throw new PathError('KEY_TOO_LONG', 'The resulting object key is too long.');
  }
}

export function normalizeRemotePrefix(input: string): string {
  let value = input.trim().replace(/\\/g, '/');
  value = value.replace(/^\/+/, '').replace(/\/{2,}/g, '/');
  if (!value) return '';
  value = value.replace(/\/+$/, '');
  if (!value) return '';
  if (value.length > 512) throw new PathError('INVALID_PREFIX', 'The path prefix is too long.');
  for (const segment of value.split('/')) {
    if (!segment || segment === '.' || segment === '..' || segment.includes('\0')) {
      throw new PathError('INVALID_PREFIX', 'The path prefix contains an invalid segment.');
    }
    if (segment.startsWith('__anydrive_')) {
      throw new PathError('INVALID_PREFIX', 'The path prefix contains a reserved segment.');
    }
  }
  return `${value}/`;
}

export function encodePathForUrl(path: string): string {
  return splitSegments(path).map(encodeURIComponent).join('/');
}

export function fileId(providerId: string, key: string): string {
  return `${providerId}:${key}`;
}

export function folderId(path: string): string {
  return `folder:${path}`;
}

export function fileNameOf(key: string): string {
  return key.slice(key.lastIndexOf('/') + 1);
}
