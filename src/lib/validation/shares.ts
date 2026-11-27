import { z } from 'zod';

export const shareTargetSchema = z.union([
  z.object({
    kind: z.literal('file'),
    providerId: z.string().min(1),
    key: z.string().min(1).max(2048),
    name: z.string().min(1).max(255),
  }),
  z.object({
    kind: z.literal('folder'),
    path: z.string().min(2).max(2048),
    name: z.string().min(1).max(255),
  }),
]);

const shareRecipientSchema = z.object({
  email: z.string().min(1).max(320),
  role: z.union([z.literal('viewer'), z.literal('editor')]),
});

const expirySchema = z.union([
  z.null(),
  z.literal(0),
  z.literal(3600),
  z.literal(86400),
  z.literal(604800),
  z.literal(2592000),
]);

export const createSharesSchema = z.object({
  targets: z.array(shareTargetSchema).min(1).max(20),
  access: z.union([z.literal('anyone'), z.literal('restricted')]).default('restricted'),
  role: z.union([z.literal('viewer'), z.literal('editor')]).default('viewer'),
  allowedEmails: z.array(z.string().max(320)).max(50).default([]),
  recipients: z.array(shareRecipientSchema).max(50).optional(),
  expiresInSeconds: expirySchema.default(604800),
});

export const updateShareSchema = z.object({
  access: z.union([z.literal('anyone'), z.literal('restricted')]),
  role: z.union([z.literal('viewer'), z.literal('editor')]),
  allowedEmails: z.array(z.string().max(320)).max(50),
  recipients: z.array(shareRecipientSchema).max(50).optional(),
  expiresInSeconds: expirySchema,
});
