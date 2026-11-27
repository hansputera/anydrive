import { z } from 'zod';
import { TEXT_EXTENSIONS } from '@/lib/constants';
import { extensionOf } from '@/lib/utils';

export const pathNameSchema = z.object({
  path: z.string().max(2048).default(''),
  name: z.string().trim().min(1).max(255),
});

export const fileRefSchema = z.object({
  providerId: z.string().min(1),
  key: z.string().min(1).max(2048),
});

export const renameSchema = z.union([
  z.object({
    providerId: z.string().min(1),
    key: z.string().min(1),
    name: z.string().trim().min(1).max(255),
  }),
  z.object({
    path: z.string().min(1).max(2048),
    name: z.string().trim().min(1).max(255),
  }),
]);

export const moveSchema = z.union([
  z.object({
    path: z.string().max(2048),
    destinationFolder: z.string().max(2048),
  }),
  z.object({
    providerId: z.string().min(1),
    key: z.string().min(1),
    destinationFolder: z.string().max(2048),
  }),
]);

export const shareSchema = z.object({
  files: z.array(fileRefSchema).min(1).max(20),
  expiresInSeconds: z.union([z.literal(3600), z.literal(86400), z.literal(604800)]).default(86400),
});

export const downloadQuerySchema = fileRefSchema;

export const trashSchema = z.object({
  targets: z
    .array(
      z.union([
        z.object({
          kind: z.literal('file'),
          providerId: z.string().min(1),
          key: z.string().min(1).max(2048),
          name: z.string().max(255).optional(),
        }),
        z.object({
          kind: z.literal('folder'),
          path: z.string().min(2).max(2048),
          name: z.string().max(255).optional(),
        }),
      ]),
    )
    .min(1)
    .max(100),
});

export const idsSchema = z.object({ ids: z.array(z.string().min(1)).min(1).max(50) });

export const starSchema = z.object({
  target: z.union([
    z.object({
      kind: z.literal('file'),
      path: z.string().min(1),
      name: z.string().min(1),
      providerId: z.string().min(1),
      providerName: z.string().min(1),
      size: z.number().nonnegative().nullable().optional(),
    }),
    z.object({
      kind: z.literal('folder'),
      path: z.string().min(1),
      name: z.string().min(1),
    }),
  ]),
  starred: z.boolean(),
});

const SAFE_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogg: 'video/ogg',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
};

export function safeContentType(name: string): { type: string; inline: boolean } {
  const ext = extensionOf(name);
  if (SAFE_BY_EXTENSION[ext]) return { type: SAFE_BY_EXTENSION[ext], inline: true };
  if (TEXT_EXTENSIONS[ext]) return { type: 'text/plain; charset=utf-8', inline: true };
  return { type: 'application/octet-stream', inline: false };
}

export function contentDisposition(name: string, inline: boolean): string {
  const fallback = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${inline ? 'inline' : 'attachment'}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
