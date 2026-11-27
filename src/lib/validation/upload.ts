import { z } from 'zod';

export const initUploadSchema = z.object({
  path: z.string().max(2048).default(''),
  name: z.string().trim().min(1).max(255),
  size: z.number().int().min(0).max(5 * 1024 ** 4),
  contentType: z.string().max(255).optional().default('application/octet-stream'),
});

export const partsSchema = z.object({
  uploadId: z.string().min(1),
  partNumbers: z.array(z.number().int().min(1).max(10_000)).min(1).max(50),
});

export const completeUploadSchema = z.object({
  uploadId: z.string().min(1),
  parts: z
    .array(
      z.object({
        partNumber: z.number().int().min(1).max(10_000),
        etag: z.string().min(1).max(500),
      }),
    )
    .min(1)
    .max(10_000),
});

export const uploadIdSchema = z.object({ uploadId: z.string().min(1) });
