import 'server-only';
import { listProviderConfigs, getProviderState, publicProvider } from '@/lib/firestore/providers';
import { getR2AccountsSummary, selectUploadProvider } from '@/lib/upload/routing';
import { R2_PAUSE_RATIO, R2_WARNING_RATIO, R2_FREE_TIER } from '@/lib/constants';
import type { ProvidersResponse, PublicProvider } from '@/types/provider';

export async function buildProvidersResponse(uid: string): Promise<ProvidersResponse> {
  const providers = await listProviderConfigs(uid, false);
  const selection = await selectUploadProvider(uid, { sizeBytes: 0, estimatedClassAOps: 0 });
  const states = new Map(
    await Promise.all(providers.map(async (provider) => [provider.id, await getProviderState(uid, provider.id)] as const)),
  );
  const r2Accounts = await getR2AccountsSummary(uid, providers);
  const publicProviders: PublicProvider[] = providers.map((provider) => {
    const status = selection.statuses[provider.id] ?? null;
    const reason = provider.enabled
      ? selection.disabledReasons[provider.id] ?? (status?.uploadBlocked ? status.reason : null)
      : 'This provider is disabled.';
    return publicProvider(provider, states.get(provider.id)!, {
      uploadEligible: selection.candidates.some((candidate) => candidate.provider.id === provider.id),
      uploadBlockedReason: reason,
      r2Status: status,
    });
  });

  return {
    providers: publicProviders,
    uploadAvailability: selection.availability,
    routing: {
      warningPercent: Math.round(R2_WARNING_RATIO * 100),
      pausePercent: Math.round(R2_PAUSE_RATIO * 100),
      r2Limits: R2_FREE_TIER,
    },
    r2Accounts,
  };
}
