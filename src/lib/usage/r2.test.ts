import { describe, expect, it } from 'vitest';
import { R2_FREE_TIER, R2_PAUSE_RATIO, R2_WARNING_RATIO } from '@/lib/constants';
import { getR2Status } from '@/lib/usage/r2';
import type { ProviderConfig, ProviderUsage } from '@/types/provider';
import type { R2UsageDoc } from '@/types/usage';

const provider: ProviderConfig = {
  id: 'r2a',
  name: 'R2',
  type: 'r2',
  endpoint: 'https://account.r2.cloudflarestorage.com',
  region: 'auto',
  bucket: 'b',
  prefix: '',
  forcePathStyle: false,
  enabled: true,
  priority: 0,
  accessKeyId: 'key',
  secretCipher: 'x',
  createdAt: '',
  updatedAt: '',
};

function state(storageBytes: number | null): ProviderUsage {
  return { storageBytes, objectCount: 1, measuredAt: storageBytes == null ? null : '2026-01-01T00:00:00.000Z', measuring: null };
}

function usage(overrides: Partial<R2UsageDoc> = {}): R2UsageDoc {
  return { accountId: 'a', accountHost: 'h', month: '2026-01', classA: 0, classB: 0, updatedAt: '', ...overrides };
}

const empty = { bytes: 0, classA: 0 };

describe('R2 status', () => {
  it('warns at 70%, pauses at 80%, and exceeds at 100%', () => {
    expect(R2_WARNING_RATIO).toBeCloseTo(0.7);
    expect(R2_PAUSE_RATIO).toBeCloseTo(0.8);
    const warning = getR2Status([{ provider, state: state(0) }], usage({ classA: 700_000 }), empty);
    expect(warning.level).toBe('warning');
    expect(warning.uploadBlocked).toBe(false);
    const paused = getR2Status([{ provider, state: state(0) }], usage({ classA: 800_000 }), empty);
    expect(paused.level).toBe('paused');
    expect(paused.uploadBlocked).toBe(true);
    const exceeded = getR2Status([{ provider, state: state(0) }], usage({ classA: 1_000_000 }), empty);
    expect(exceeded.level).toBe('exceeded');
  });

  it('includes in-flight reservations and projected upload size', () => {
    const storage = getR2Status(
      [{ provider, state: state(7_900_000_000) }],
      usage({ classA: 100_000 }),
      { bytes: 0, classA: 0 },
      { sizeBytes: 200_000_000, estimatedClassAOps: 1 },
    );
    expect(storage.ratios.storage).toBeGreaterThan(R2_PAUSE_RATIO);
    expect(storage.uploadBlocked).toBe(true);

    const inFlight = getR2Status(
      [{ provider, state: state(7_900_000_000) }],
      usage({ classA: 0 }),
      { bytes: 100_000_000, classA: 0 },
      { sizeBytes: 0, estimatedClassAOps: 1 },
    );
    expect(inFlight.level).toBe('paused');
  });

  it('fails closed when storage is unmeasured', () => {
    const status = getR2Status([{ provider, state: state(null) }], usage(), empty);
    expect(status.level).toBe('unmeasured');
    expect(status.uploadBlocked).toBe(true);
    expect(status.storageUnknown).toBe(true);
  });

  it('uses the decimal 10 GB storage limit', () => {
    expect(R2_FREE_TIER.storageBytes).toBe(10_000_000_000);
    const status = getR2Status([{ provider, state: state(9_600_000_000) }], usage(), empty, {
      sizeBytes: 1_000_000_000,
      estimatedClassAOps: 1,
    });
    expect(status.uploadBlocked).toBe(true);
  });
});
