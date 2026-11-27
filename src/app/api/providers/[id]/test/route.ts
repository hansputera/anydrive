import { NextResponse } from 'next/server';
import { ListObjectsV2Command, type ListObjectsV2CommandOutput } from '@aws-sdk/client-s3';
import { ApiError, assertCanManageProviders, protectedRoute } from '@/lib/auth/api';
import { getProviderConfig } from '@/lib/firestore/providers';
import { createProviderClient } from '@/lib/s3/client';
import { normalizeProviderError } from '@/lib/s3/errors';
import { instrumentedSend } from '@/lib/usage/record';

export const runtime = 'nodejs';

export const POST = protectedRoute<{ id: string }>(async (_req, user, context) => {
  assertCanManageProviders(user);
  const { id } = await context.params;
  const provider = await getProviderConfig(user.uid, id);
  if (!provider) throw new ApiError(404, 'NOT_FOUND', 'Provider not found.');
  const started = Date.now();
  try {
    const client = await createProviderClient(user.uid, provider);
    const response = await instrumentedSend<ListObjectsV2CommandOutput>(
      user.uid,
      provider,
      client,
      new ListObjectsV2Command({ Bucket: provider.bucket, Prefix: provider.prefix, MaxKeys: 1 }),
    );
    return NextResponse.json({ ok: true, latencyMs: Date.now() - started, sampleCount: response.KeyCount ?? 0 });
  } catch (error) {
    const normalized = normalizeProviderError(error);
    return NextResponse.json(
      { error: { code: 'PROVIDER_TEST_FAILED', message: normalized.message, details: { providerCode: normalized.code } } },
      { status: 400 },
    );
  }
});
