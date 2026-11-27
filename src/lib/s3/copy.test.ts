import { describe, expect, it } from 'vitest';
import { partSizeFor, shouldUseConditionalCopy } from '@/lib/s3/copy';
import type { ProviderConfig } from '@/types/provider';

const base: ProviderConfig = {
  id: 'p',
  name: 'p',
  type: 's3',
  endpoint: '',
  region: 'us-east-1',
  bucket: 'b',
  prefix: '',
  forcePathStyle: false,
  enabled: true,
  priority: 0,
  accessKeyId: 'k',
  secretCipher: 'c',
  createdAt: '',
  updatedAt: '',
};

describe('copy capability gating', () => {
  it('uses conditional copy only for AWS S3 without an endpoint', () => {
    expect(shouldUseConditionalCopy(base)).toBe(true);
    expect(shouldUseConditionalCopy({ ...base, endpoint: 'https://r2.example.com', type: 'r2' })).toBe(false);
    expect(shouldUseConditionalCopy({ ...base, type: 'minio', endpoint: 'http://localhost:9000' })).toBe(false);
  });

  it('keeps multipart part size within bounds', () => {
    expect(partSizeFor(5 * 1024 ** 3 + 1)).toBeGreaterThanOrEqual(5 * 1024 ** 2);
    expect(partSizeFor(5 * 1024 ** 4)).toBeLessThanOrEqual(5 * 1024 ** 3);
    expect(partSizeFor(5 * 1024 ** 3 + 1)).toBeLessThanOrEqual(5 * 1024 ** 3);
  });
});
