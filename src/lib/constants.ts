export const MAX_PROVIDERS = 20;
export const LIST_PAGE_SIZE = 250;
export const MAX_LIST_PAGES = 5;
export const SEARCH_PAGE_SIZE = 1_000;
export const MAX_SEARCH_TOTAL = 200;
export const MAX_FOLDER_TRANSFER_OBJECTS = 1_000;
export const FOLDER_COPY_CONCURRENCY = 8;
export const MAX_FOLDER_PURGE_OBJECTS = 10_000;
export const MAX_LOGICAL_SEGMENTS = 20;
export const MAX_S3_KEY_BYTES = 1_024;
export const SINGLE_UPLOAD_LIMIT = 8 * 1024 * 1024;
export const MAX_UPLOAD_SIZE = 5 * 1024 ** 4;
export const MULTIPART_MIN_PART = 8 * 1024 * 1024;
export const MULTIPART_MAX_PART = 5 * 1024 ** 3;
export const MULTIPART_MAX_PARTS = 10_000;

export const R2_FREE_TIER = {
  storageBytes: 10_000_000_000,
  classA: 1_000_000,
  classB: 10_000_000,
} as const;

export const R2_LIMITS_LABEL = '10 GB-month · 1M Class A · 10M Class B';

export function readRatioEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return value / 100;
}

const warning = Math.min(0.99, Math.max(0.01, readRatioEnv('R2_WARNING_PERCENT', 0.7)));
const pause = Math.min(1, Math.max(0.01, readRatioEnv('R2_PAUSE_PERCENT', 0.8)));
export const R2_WARNING_RATIO = warning;
export const R2_PAUSE_RATIO = Math.max(pause, warning);
export const R2_EXCEEDED_RATIO = 1;

export const PROVIDER_TYPE_LABEL = {
  r2: 'Cloudflare R2',
  s3: 'Amazon S3',
  minio: 'MinIO',
  wasabi: 'Wasabi',
  custom: 'Custom S3',
} as const;

export const UPLOAD_CONCURRENCY = 3;
export const FILE_UPLOAD_CONCURRENCY = 2;
export const UPLOAD_EXPIRY_MS = 6 * 60 * 60 * 1_000;

export const SAFE_INLINE_TYPES: Record<string, true> = {
  'image/png': true,
  'image/jpeg': true,
  'image/gif': true,
  'image/webp': true,
  'image/avif': true,
  'image/bmp': true,
  'application/pdf': true,
  'video/mp4': true,
  'video/webm': true,
  'video/ogg': true,
  'audio/mpeg': true,
  'audio/wav': true,
  'audio/ogg': true,
  'audio/flac': true,
  'audio/mp4': true,
  'text/plain; charset=utf-8': true,
};

export const TEXT_EXTENSIONS: Record<string, true> = {
  txt: true,
  md: true,
  json: true,
  xml: true,
  csv: true,
  html: true,
  htm: true,
  css: true,
  js: true,
  ts: true,
  tsx: true,
  jsx: true,
  yml: true,
  yaml: true,
  log: true,
  sh: true,
  py: true,
  go: true,
  rs: true,
  java: true,
  sql: true,
  svg: true,
};
