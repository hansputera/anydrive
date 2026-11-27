import type { ProviderType } from '@/types/provider';

export type NormalizedProviderError = { code: string; message: string; status?: number };

function statusOf(error: unknown): number | undefined {
  if (error && typeof error === 'object' && '$metadata' in error) {
    const metadata = error.$metadata;
    if (metadata && typeof metadata === 'object' && 'httpStatusCode' in metadata) {
      const status = metadata.httpStatusCode;
      if (typeof status === 'number') return status;
    }
  }
  return undefined;
}

export function normalizeProviderError(error: unknown): NormalizedProviderError {
  const status = statusOf(error);
  const name =
    error && typeof error === 'object' && 'name' in error && typeof error.name === 'string'
      ? error.name
      : 'UnknownError';
  const raw =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message
      : 'The provider could not be reached.';

  if (name === 'NoSuchBucket') return { code: 'NO_SUCH_BUCKET', message: 'The bucket does not exist.' };
  if (name === 'AccessDenied' || status === 403) {
    return { code: 'ACCESS_DENIED', message: 'The provider denied access. Check the key permissions and bucket policy.' };
  }
  if (name === 'InvalidAccessKeyId') {
    return { code: 'INVALID_ACCESS_KEY', message: 'The access key ID is not valid.' };
  }
  if (name === 'SignatureDoesNotMatch') {
    return { code: 'SIGNATURE_MISMATCH', message: 'The secret access key is not valid.' };
  }
  if (name === 'NotFound' || name === 'NoSuchKey' || status === 404) {
    return { code: 'NOT_FOUND', message: 'The object was not found.' };
  }
  if (name === 'NetworkingError' || name === 'TimeoutError' || name === 'AbortError') {
    return { code: 'NETWORK_ERROR', message: 'The provider could not be reached. Check the endpoint and network.' };
  }
  if (status === 429) {
    return { code: 'RATE_LIMITED', message: 'The provider is rate limiting requests. Try again shortly.' };
  }
  return {
    code: 'PROVIDER_ERROR',
    message: `Provider error: ${raw.slice(0, 200)}`,
    status,
  };
}

export function providerColor(type: ProviderType): string {
  switch (type) {
    case 'r2':
      return 'var(--provider-r2)';
    case 's3':
      return 'var(--provider-s3)';
    case 'minio':
      return 'var(--provider-minio)';
    case 'wasabi':
      return 'var(--provider-wasabi)';
    default:
      return 'var(--provider-custom)';
  }
}
