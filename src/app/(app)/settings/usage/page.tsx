'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Cloud, ExternalLink, Gauge, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { postJson } from '@/lib/api/client';
import { useProviders } from '@/hooks/use-drive';
import { R2_LIMITS_LABEL } from '@/lib/constants';
import { cn, formatBytes, formatRelative } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';

const MONTH = new Date().toISOString().slice(0, 7);

function Meter({
  label,
  used,
  limit,
  ratio,
  format,
}: {
  label: string;
  used: number;
  limit: number;
  ratio: number;
  format: (value: number) => string;
}) {
  const percent = Math.min(100, ratio * 100);
  const tone = ratio >= 1 ? 'bg-destructive' : ratio >= 0.8 ? 'bg-destructive' : ratio >= 0.7 ? 'bg-warning' : 'bg-primary';
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium">{label}</span>
        <span className="text-[11px] text-muted-foreground">
          {format(used)} / {format(limit)} · {percent.toFixed(1)}%
        </span>
      </div>
      <div className="relative">
        <Progress value={percent} className="h-2.5" indicatorClassName={tone} />
        <span className="pointer-events-none absolute -top-0.5 h-3.5 w-px bg-foreground/30" style={{ left: '70%' }} />
        <span className="pointer-events-none absolute -top-0.5 h-3.5 w-px bg-foreground/45" style={{ left: '80%' }} />
      </div>
    </div>
  );
}

export default function UsagePage() {
  const providersQuery = useProviders();
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const data = providersQuery.data;
  const providers = data?.providers ?? [];
  const accounts = data?.r2Accounts ?? [];
  const totalStorage = providers.reduce((sum, provider) => sum + (provider.usage.storageBytes ?? 0), 0);

  async function measure(providerId: string) {
    setBusyId(providerId);
    try {
      let cursor: string | null = null;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const result: { complete: boolean; nextCursor: string | null; storageBytes: number } = await postJson(
          `/api/providers/${providerId}/measure`,
          { cursor },
        );
        if (result.complete) {
          toast.success(`Storage measured: ${formatBytes(result.storageBytes)}`);
          break;
        }
        cursor = result.nextCursor;
      }
      await queryClient.invalidateQueries({ queryKey: ['providers'] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Measurement failed.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-16 shrink-0 flex-wrap items-center gap-3 border-b border-border/60 px-4 py-2">
        <div>
          <h1 className="text-[22px] font-normal tracking-tight">Storage &amp; R2 usage</h1>
          <p className="text-[11px] text-muted-foreground">Free-tier tracking is estimated from operations made through AnyDrive.</p>
        </div>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => void providersQuery.refetch()}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl space-y-4 p-4">
          {providersQuery.isLoading ? (
            <Skeleton className="h-64 rounded-2xl" />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-border bg-background p-4">
                  <div className="text-xs text-muted-foreground">Total measured storage</div>
                  <div className="mt-1 text-2xl font-normal">{formatBytes(totalStorage)}</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">Across {providers.length} configured provider{providers.length === 1 ? '' : 's'}</div>
                </div>
                <div className="rounded-2xl border border-border bg-background p-4">
                  <div className="text-xs text-muted-foreground">Egress (R2)</div>
                  <div className="mt-1 text-2xl font-normal">Free</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">No egress charge on R2</div>
                </div>
                <div className="rounded-2xl border border-border bg-background p-4">
                  <div className="text-xs text-muted-foreground">Upload routing</div>
                  <div className={cn('mt-1 text-lg font-normal', data?.uploadAvailability.canUpload ? 'text-success' : 'text-destructive')}>
                    {data?.uploadAvailability.canUpload ? 'Accepting uploads' : 'Blocked'}
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    {data?.uploadAvailability.nextProviderName ?? data?.uploadAvailability.reason}
                  </div>
                </div>
              </div>

              {!data?.uploadAvailability.canUpload && (
                <div className="flex items-start gap-3 rounded-2xl border border-destructive/25 bg-destructive/8 p-4">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  <div>
                    <div className="text-sm font-medium">New uploads are blocked</div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{data?.uploadAvailability.reason}</p>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-medium">Cloudflare R2 accounts</h2>
                <a
                  href="https://developers.cloudflare.com/r2/pricing/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  R2 pricing <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              {accounts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-8 text-center">
                  <Cloud className="mx-auto h-7 w-7 text-muted-foreground" />
                  <p className="mt-2 text-sm text-muted-foreground">No Cloudflare R2 provider is configured. R2 accounting is only used for R2 buckets.</p>
                  <Link href="/settings/providers" className="mt-3 inline-flex text-sm font-medium text-primary hover:underline">Add an R2 provider</Link>
                </div>
              ) : (
                accounts.map((account) => (
                  <div key={account.accountId} className="rounded-2xl border border-border bg-background p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-medium">R2 account · {account.accountHost}</h3>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Month {MONTH} UTC · storage is a gauge, operations are monthly counters · {R2_LIMITS_LABEL}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'rounded-full px-2.5 py-1 text-[11px] font-medium',
                          account.level === 'ok' && 'bg-success/10 text-success',
                          account.level === 'warning' && 'bg-warning/15 text-warning',
                          (account.level === 'paused' || account.level === 'exceeded' || account.level === 'unmeasured') && 'bg-destructive/10 text-destructive',
                        )}
                      >
                        {account.level === 'unmeasured' ? 'Storage not measured' : account.level === 'ok' ? 'Healthy' : account.level === 'warning' ? 'Near limit' : account.level === 'exceeded' ? 'Exceeded' : 'Uploads paused'}
                      </span>
                    </div>
                    <div className="mt-4 grid gap-4 sm:grid-cols-3">
                      <Meter label="Storage" used={account.storageBytes} limit={data!.routing.r2Limits.storageBytes} ratio={account.ratios.storage} format={formatBytes} />
                      <Meter label="Class A" used={account.classA} limit={data!.routing.r2Limits.classA} ratio={account.ratios.classA} format={(value) => value.toLocaleString()} />
                      <Meter label="Class B" used={account.classB} limit={data!.routing.r2Limits.classB} ratio={account.ratios.classB} format={(value) => value.toLocaleString()} />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span>Warning at {data?.routing.warningPercent}% · uploads pause at {data?.routing.pausePercent}%</span>
                      <span>·</span>
                      <span>
                        {account.storageMeasuredAt ? `Storage measured ${formatRelative(account.storageMeasuredAt)}` : 'Storage unknown — uploads are paused until measured'}
                      </span>
                      {account.providers.map((providerId) => {
                        const provider = providers.find((item) => item.id === providerId);
                        return provider ? (
                          <Button key={providerId} variant="outline" size="sm" disabled={busyId === providerId} onClick={() => void measure(providerId)}>
                            {busyId === providerId ? <Loader2 className="h-3 w-3 animate-spin" /> : <Gauge className="h-3 w-3" />} Measure {provider.name}
                          </Button>
                        ) : null;
                      })}
                    </div>
                    <p className="mt-3 text-[11px] leading-4 text-muted-foreground">
                      Estimated from operations made in AnyDrive; presigned reads are a lower bound. Storage uses the 10 GB-month decimal free tier. Multiple buckets on the same endpoint share this account status.
                    </p>
                  </div>
                ))
              )}

              <div className="rounded-2xl border border-border bg-background">
                <div className="border-b border-border px-4 py-3 text-sm font-medium">Provider storage</div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left text-sm">
                    <thead className="text-xs text-muted-foreground">
                      <tr className="border-b border-border/60">
                        <th className="px-4 py-2 font-medium">Provider</th>
                        <th className="px-4 py-2 font-medium">Storage</th>
                        <th className="px-4 py-2 font-medium">Objects</th>
                        <th className="px-4 py-2 font-medium">Last measured</th>
                        <th className="px-4 py-2 font-medium">Status</th>
                        <th className="px-4 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {providers.length === 0 ? (
                        <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">No providers connected.</td></tr>
                      ) : (
                        providers.map((provider) => (
                          <tr key={provider.id} className="border-b border-border/40 last:border-0">
                            <td className="px-4 py-2.5">
                              <div className="font-medium">{provider.name}</div>
                              <div className="text-[11px] text-muted-foreground">{provider.bucket}{provider.prefix ? `/${provider.prefix.replace(/\/$/, '')}` : ''}</div>
                            </td>
                            <td className="px-4 py-2.5">{provider.usage.storageBytes != null ? formatBytes(provider.usage.storageBytes) : 'Unknown'}</td>
                            <td className="px-4 py-2.5">{provider.usage.objectCount?.toLocaleString() ?? '—'}</td>
                            <td className="px-4 py-2.5 text-xs text-muted-foreground">{provider.usage.measuredAt ? formatRelative(provider.usage.measuredAt) : 'Never'}</td>
                            <td className="px-4 py-2.5 text-xs">{provider.enabled ? 'Enabled' : 'Disabled'}</td>
                            <td className="px-4 py-2.5 text-right">
                              <Button variant="ghost" size="sm" disabled={busyId === provider.id} onClick={() => void measure(provider.id)}>
                                {busyId === provider.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Gauge className="h-3.5 w-3.5" />} Measure
                              </Button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <p className="text-[11px] leading-4 text-muted-foreground">
                R2 counters cannot see requests made outside AnyDrive, Cloudflare dashboard traffic, or direct bucket access. Measure storage after external changes. Class B includes server-side reads only; presigned download/share GETs are invisible.
              </p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
