import 'server-only';
import { listProviderConfigs, getProviderState } from '@/lib/firestore/providers';
import {
  getR2Status,
  getR2Usage,
  getReservation,
  r2AccountId,
  r2AccountHost,
  type R2Requested,
  type R2Reservation,
} from '@/lib/usage/r2';
import type { ProviderConfig, ProviderUsage, R2Status, UploadAvailability } from '@/types/provider';
import type { R2UsageDoc } from '@/types/usage';

export type UploadCandidate = {
  provider: ProviderConfig;
  r2Status: R2Status | null;
  accountProviders: { provider: ProviderConfig; state: ProviderUsage }[];
  usage: R2UsageDoc | null;
  reservation: R2Reservation;
};

export type UploadSelection = {
  candidates: UploadCandidate[];
  availability: UploadAvailability;
  disabledReasons: Record<string, string | null>;
  statuses: Record<string, R2Status | null>;
};

async function loadR2Context(
  uid: string,
  allEnabled: ProviderConfig[],
  requested: R2Requested,
): Promise<Map<string, { status: R2Status; accountProviders: { provider: ProviderConfig; state: ProviderUsage }[]; usage: R2UsageDoc; reservation: R2Reservation }>> {
  const accounts = new Map<string, ProviderConfig[]>();
  for (const provider of allEnabled) {
    if (provider.type !== 'r2' || !provider.endpoint) continue;
    const accountId = r2AccountId(provider.endpoint);
    const list = accounts.get(accountId) ?? [];
    list.push(provider);
    accounts.set(accountId, list);
  }

  const result = new Map<string, { status: R2Status; accountProviders: { provider: ProviderConfig; state: ProviderUsage }[]; usage: R2UsageDoc; reservation: R2Reservation }>();
  await Promise.all(
    [...accounts.entries()].map(async ([accountId, providers]) => {
      const [usage, reservation, ...states] = await Promise.all([
        getR2Usage(uid, accountId),
        getReservation(uid, accountId),
        ...providers.map((provider) => getProviderState(uid, provider.id)),
      ]);
      const accountProviders = providers.map((provider, index) => ({ provider, state: states[index] }));
      const status = getR2Status(accountProviders, usage, reservation, requested);
      result.set(accountId, { status, accountProviders, usage, reservation });
    }),
  );
  return result;
}

export async function selectUploadProvider(uid: string, requested: R2Requested): Promise<UploadSelection> {
  const enabled = await listProviderConfigs(uid, true);
  const r2Context = await loadR2Context(uid, enabled, requested);
  const candidates: UploadCandidate[] = [];
  const disabledReasons: Record<string, string | null> = {};
  const statuses: Record<string, R2Status | null> = {};

  for (const provider of enabled) {
    if (provider.type === 'r2' && provider.endpoint) {
      const context = r2Context.get(r2AccountId(provider.endpoint));
      if (!context) continue;
      statuses[provider.id] = context.status;
      if (context.status.uploadBlocked) {
        disabledReasons[provider.id] = context.status.reason;
        continue;
      }
      candidates.push({
        provider,
        r2Status: context.status,
        accountProviders: context.accountProviders,
        usage: context.usage,
        reservation: context.reservation,
      });
    } else {
      statuses[provider.id] = null;
      disabledReasons[provider.id] = null;
      candidates.push({
        provider,
        r2Status: null,
        accountProviders: [],
        usage: null,
        reservation: { bytes: 0, classA: 0 },
      });
    }
  }

  const availability: UploadAvailability =
    candidates.length > 0
      ? {
          canUpload: true,
          nextProviderId: candidates[0].provider.id,
          nextProviderName: candidates[0].provider.name,
          reason: null,
        }
      : {
          canUpload: false,
          nextProviderId: null,
          nextProviderName: null,
          reason:
            enabled.length === 0
              ? 'Connect a storage provider to upload files.'
              : 'No storage provider is accepting uploads right now.',
        };

  return { candidates, availability, disabledReasons, statuses };
}

export async function getR2AccountsSummary(uid: string, providers: ProviderConfig[]) {
  const accounts = new Map<string, ProviderConfig[]>();
  for (const provider of providers) {
    if (provider.type !== 'r2' || !provider.endpoint) continue;
    const accountId = r2AccountId(provider.endpoint);
    const list = accounts.get(accountId) ?? [];
    list.push(provider);
    accounts.set(accountId, list);
  }
  return Promise.all(
    [...accounts.entries()].map(async ([accountId, accountProviders]) => {
      const [usage, reservation, ...accountStates] = await Promise.all([
        getR2Usage(uid, accountId),
        getReservation(uid, accountId),
        ...accountProviders.map((provider) => getProviderState(uid, provider.id)),
      ]);
      const entries = accountProviders.map((provider, index) => ({ provider, state: accountStates[index] }));
      const status = getR2Status(entries, usage, reservation);
      const storageBytes = entries.reduce((sum, entry) => sum + (entry.state.storageBytes ?? 0), 0);
      const objectCount = entries.reduce((sum, entry) => sum + (entry.state.objectCount ?? 0), 0);
      const measured = entries.map((entry) => entry.state.measuredAt).filter((value): value is string => Boolean(value));
      return {
        accountId,
        accountHost: r2AccountHost(accountProviders[0].endpoint),
        classA: usage.classA,
        classB: usage.classB,
        storageBytes,
        objectCount,
        providers: accountProviders.map((provider) => provider.id),
        level: status.level,
        ratios: status.ratios,
        storageMeasuredAt: entries.some((entry) => entry.state.measuredAt === null)
          ? null
          : measured.sort().at(-1) ?? null,
      };
    }),
  );
}
