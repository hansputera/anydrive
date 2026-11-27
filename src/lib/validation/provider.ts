import { z } from 'zod';
import { normalizeRemotePrefix, PathError } from '@/lib/s3/paths';
import { validateEndpoint } from '@/lib/security/ssrf';

export const providerTypeSchema = z.enum(['r2', 's3', 'minio', 'wasabi', 'custom']);

const baseProviderSchema = z.object({
  name: z.string().trim().min(1, 'Enter a display name.').max(80),
  type: providerTypeSchema,
  endpoint: z.string().trim().max(2048).optional().default(''),
  region: z.string().trim().min(1).max(64).default('us-east-1'),
  bucket: z
    .string()
    .trim()
    .min(1, 'Enter a bucket name.')
    .max(200)
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*[a-zA-Z0-9]$/, 'Use a valid bucket name.'),
  prefix: z.string().max(512).optional().default(''),
  forcePathStyle: z.boolean().optional(),
  enabled: z.boolean().optional().default(true),
  accessKeyId: z.string().trim().min(1, 'Enter an access key ID.').max(256).optional(),
  secretAccessKey: z.string().min(1).max(1024).optional(),
});

export const createProviderSchema = baseProviderSchema.extend({
  accessKeyId: z.string().trim().min(1, 'Enter an access key ID.').max(256),
  secretAccessKey: z.string().min(1, 'Enter a secret access key.').max(1024),
});

export const updateProviderSchema = baseProviderSchema.partial().extend({
  name: z.string().trim().min(1).max(80).optional(),
});

export type ProviderInput = z.infer<typeof baseProviderSchema>;

export const PROVIDER_DEFAULTS = {
  r2: { region: 'auto', endpointRequired: true, forcePathStyle: false },
  s3: { region: 'us-east-1', endpointRequired: false, forcePathStyle: false },
  minio: { region: 'us-east-1', endpointRequired: true, forcePathStyle: true },
  wasabi: { region: 'us-east-1', endpointRequired: true, forcePathStyle: false },
  custom: { region: 'us-east-1', endpointRequired: true, forcePathStyle: true },
} as const;

export type NormalizedProviderInput = {
  name: string;
  type: ProviderInput['type'];
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  forcePathStyle: boolean;
  enabled: boolean;
  accessKeyId?: string;
  secretAccessKey?: string;
};

export async function normalizeProviderInput(
  input: z.infer<typeof baseProviderSchema>,
  options: { requireCredentials: boolean },
): Promise<NormalizedProviderInput> {
  const defaults = PROVIDER_DEFAULTS[input.type];
  const region = input.region?.trim() || defaults.region;
  let prefix = '';
  try {
    prefix = normalizeRemotePrefix(input.prefix ?? '');
  } catch (error) {
    if (error instanceof PathError) throw new z.ZodError([{ code: 'custom', path: ['prefix'], message: error.message }]);
    throw error;
  }
  if (defaults.endpointRequired && !input.endpoint?.trim()) {
    throw new z.ZodError([{ code: 'custom', path: ['endpoint'], message: 'Enter an endpoint URL for this provider type.' }]);
  }
  const endpoint = await validateEndpoint(input.endpoint ?? '').catch((error: unknown) => {
    throw new z.ZodError([
      { code: 'custom', path: ['endpoint'], message: error instanceof Error ? error.message : 'Invalid endpoint.' },
    ]);
  });
  if (options.requireCredentials && (!input.accessKeyId || !input.secretAccessKey)) {
    throw new z.ZodError([{ code: 'custom', path: ['secretAccessKey'], message: 'Enter both access keys.' }]);
  }
  return {
    name: input.name,
    type: input.type,
    endpoint,
    region,
    bucket: input.bucket,
    prefix,
    forcePathStyle: input.forcePathStyle ?? defaults.forcePathStyle,
    enabled: input.enabled ?? true,
    accessKeyId: input.accessKeyId,
    secretAccessKey: input.secretAccessKey,
  };
}

export function endpointDefaults(type: ProviderInput['type']) {
  return PROVIDER_DEFAULTS[type];
}
