import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || Number.isNaN(bytes)) return '—';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** i;
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

export function formatRelative(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  const diff = Date.now() - date.getTime();
  const abs = Math.abs(diff);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (abs < minute) return 'just now';
  if (abs < hour) return `${Math.floor(abs / minute)} min ago`;
  if (abs < day) return `${Math.floor(abs / hour)} hr ago`;
  if (abs < 7 * day) return `${Math.floor(abs / day)} d ago`;
  return formatDate(date);
}

export function extensionOf(name: string): string {
  const index = name.lastIndexOf('.');
  if (index <= 0 || index === name.length - 1) return '';
  return name.slice(index + 1).toLowerCase();
}

export type FileCategory = 'image' | 'pdf' | 'docx' | 'video' | 'audio' | 'text' | 'archive' | 'other';

const IMAGE: Record<string, true> = { png: true, jpg: true, jpeg: true, gif: true, webp: true, avif: true, bmp: true, svg: true };
const VIDEO: Record<string, true> = { mp4: true, webm: true, ogg: true, mov: true, m4v: true };
const AUDIO: Record<string, true> = { mp3: true, wav: true, ogg: true, flac: true, m4a: true, aac: true };
const TEXT: Record<string, true> = {
  txt: true, md: true, json: true, xml: true, csv: true, html: true, htm: true, css: true,
  js: true, ts: true, tsx: true, jsx: true, yml: true, yaml: true, log: true, sh: true,
  py: true, go: true, rs: true, java: true, sql: true,
};
const ARCHIVE: Record<string, true> = { zip: true, tar: true, gz: true, rar: true, '7z': true, bz2: true, xz: true };

export function fileCategoryOf(name: string, contentType?: string | null): FileCategory {
  const ext = extensionOf(name);
  if (IMAGE[ext] || contentType?.startsWith('image/')) return 'image';
  if (ext === 'pdf' || contentType === 'application/pdf') return 'pdf';
  if (
    ext === 'docx' ||
    contentType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (VIDEO[ext] || contentType?.startsWith('video/')) return 'video';
  if (AUDIO[ext] || contentType?.startsWith('audio/')) return 'audio';
  if (TEXT[ext] || contentType?.startsWith('text/')) return 'text';
  if (ARCHIVE[ext]) return 'archive';
  return 'other';
}

export function stripExtension(name: string): string {
  const index = name.lastIndexOf('.');
  return index > 0 ? name.slice(0, index) : name;
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function truncateMiddle(value: string, max = 48): string {
  if (value.length <= max) return value;
  const half = Math.floor((max - 3) / 2);
  return `${value.slice(0, half)}...${value.slice(-half)}`;
}

export function safeNext(next: string | null | undefined): string {
  if (!next) return '/drive';
  if (!next.startsWith('/') || next.startsWith('//')) return '/drive';
  if (next.includes('\\')) return '/drive';
  if (next === '/login' || next.startsWith('/login?') || next.startsWith('/login/')) return '/drive';
  return next;
}
