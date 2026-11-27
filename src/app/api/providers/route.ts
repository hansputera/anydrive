import { NextResponse, after } from 'next/server';
import { randomUUID } from 'node:crypto';
import { ListObjectsV2Command, type ListObjectsV2CommandOutput } from '@aws-sdk/client-s3';
import { ApiError, assertCanManageProviders, protectedRoute } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { listProviderConfigs, publicProvider } from '@/lib/firestore/providers';
import { encryptSecret, EncryptionUnavailableError } from '@/lib/security/encryption';
import { createProviderSchema, normalizeProviderInput } from '@/lib/validation/provider';
import { createProviderClient } from '@/lib/s3/client';
import { normalizeProviderError } from '@/lib/s3/errors';
import { instrumentedSend } from '@/lib/usage/record';
import { measureStorage } from '@/lib/s3/measure';
import { buildProvidersResponse } from '@/lib/usage/summary';
import { MAX_PROVIDERS } from '@/lib/constants';
import { bustUserCache } from '@/lib/cache';
import type { ProviderConfig } from '@/types/provider';

export const runtime = 'nodejs';
export const maxDuration = 60;

async function testProvider(uid: string, provider: ProviderConfig): Promise<{ latencyMs: number; sampleCount: number }> {
  const started = Date.now();
  const client = await createProviderClient(uid, provider);
  try {
    const response = await instrumentedSend<ListObjectsV2CommandOutput>(
      uid,
      provider,
      client,
      new ListObjectsV2Command({ Bucket: provider.bucket, Prefix: provider.prefix, MaxKeys: 1 }),
    );
    return { latencyMs: Date.now() - started, sampleCount: response.KeyCount ?? 0 };
  } catch (error) {
    const normalized = normalizeProviderError(error);
    throw new ApiError(400, 'PROVIDER_TEST_FAILED', normalized.message, { providerCode: normalized.code });
  }
}

export const GET = protectedRoute(async (_req, user) => {
  return NextResponse.json({
    ...(await buildProvidersResponse(user.uid)),
    canManageProviders: user.canManageProviders,
  });
});

export const POST = protectedRoute(async (req, user) => {
  assertCanManageProviders(user);
  const existing = await listProviderConfigs(user.uid, false);
  if (existing.length >= MAX_PROVIDERS) {
    throw new ApiError(400, 'TOO_MANY_PROVIDERS', `You can connect up to ${MAX_PROVIDERS} providers.`);
  }
  const raw = createProviderSchema.parse(await req.json());
  const input = await normalizeProviderInput(raw, { requireCredentials: true });
  const id = randomUUID();
  let secretCipher: string;
  try {
    secretCipher = encryptSecret(user.uid, id, input.secretAccessKey!);
  } catch (error) {
    if (error instanceof EncryptionUnavailableError) {
      throw new ApiError(500, 'PROVIDER_ENCRYPTION_UNAVAILABLE', error.message);
    }
    throw error;
  }
  const now = new Date().toISOString();
  const provider: ProviderConfig = {
    id,
    name: input.name,
    type: input.type,
    endpoint: input.endpoint,
    region: input.region,
    bucket: input.bucket,
    prefix: input.prefix,
    forcePathStyle: input.forcePathStyle,
    enabled: input.enabled,
    priority: existing.reduce((max, item) => Math.max(max, item.priority), -1) + 1,
    accessKeyId: input.accessKeyId!,
    secretCipher,
    createdAt: now,
    updatedAt: now,
  };

  let test: { latencyMs: number; sampleCount: number } | null = null;
  if (provider.enabled) test = await testProvider(user.uid, provider);

  await getAdminDb().doc(`users/${user.uid}/providers/${id}`).set(provider);
  bustUserCache(user.uid);
  if (provider.enabled) {
    after(async () => {
      try {
        await measureStorage(user.uid, id);
      } catch (error) {
        console.error('[measure]', error instanceof Error ? error.message : 'failed');
      }
    });
  }
  const response = await buildProvidersResponse(user.uid);
  const publicProviderResult =
    response.providers.find((item) => item.id === id) ??
    publicProvider(provider, { storageBytes: null, objectCount: null, measuredAt: null, measuring: null }, {
      uploadEligible: false,
      uploadBlockedReason: 'Storage is being measured.',
      r2Status: null,
    });
  return NextResponse.json({ provider: publicProviderResult, warning: test ? undefined : 'Saved disabled; test it before enabling.' }, { status: 201 });
});

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';
