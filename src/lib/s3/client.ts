import 'server-only';
import { S3Client } from '@aws-sdk/client-s3';
import type { ProviderConfig } from '@/types/provider';
import { decryptSecret } from '@/lib/security/encryption';

export async function createProviderClient(uid: string, provider: ProviderConfig): Promise<S3Client> {
  const secret = decryptSecret(uid, provider.id, provider.secretCipher);
  return new S3Client({
    region: provider.region || 'us-east-1',
    endpoint: provider.endpoint || undefined,
    forcePathStyle: provider.forcePathStyle,
    credentials: { accessKeyId: provider.accessKeyId, secretAccessKey: secret },
    maxAttempts: 3,
  });
}

export function providerBucket(provider: ProviderConfig): string {
  return provider.bucket;
}
