'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Cloud,
  Gauge,
  Loader2,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, postJson } from '@/lib/api/client';
import { PROVIDER_TYPE_LABEL } from '@/lib/constants';
import { useProviders } from '@/hooks/use-drive';
import { cn, formatBytes, formatRelative } from '@/lib/utils';
import type { PublicProvider } from '@/types/provider';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { ProviderForm } from '@/components/settings/provider-form';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Progress } from '@/components/ui/progress';

const TYPE_COLOR: Record<string, string> = {
  r2: 'var(--provider-r2)',
  s3: 'var(--provider-s3)',
  minio: 'var(--provider-minio)',
  wasabi: 'var(--provider-wasabi)',
  custom: 'var(--provider-custom)',
};

export default function ProvidersPage() {
  const providersQuery = useProviders();
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PublicProvider | null>(null);
  const [deleting, setDeleting] = useState<PublicProvider | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const providers = providersQuery.data?.providers ?? [];

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['providers'] });
    void queryClient.invalidateQueries({ queryKey: ['files'] });
    void queryClient.invalidateQueries({ queryKey: ['stars'] });
  };

  async function toggle(provider: PublicProvider, enabled: boolean) {
    setBusyId(provider.id);
    try {
      await apiFetch(`/api/providers/${provider.id}`, { method: 'PATCH', body: JSON.stringify({ enabled }) });
      invalidate();
      toast.success(enabled ? `${provider.name} enabled` : `${provider.name} disabled`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update provider.');
    } finally {
      setBusyId(null);
    }
  }

  async function test(provider: PublicProvider) {
    setBusyId(provider.id);
    try {
      const result = await postJson<{ latencyMs: number; sampleCount: number }>(`/api/providers/${provider.id}/test`, {});
      toast.success(`Connected in ${result.latencyMs} ms`, { description: `${result.sampleCount} sample key(s) visible.` });
      invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Connection test failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function measure(provider: PublicProvider) {
    setBusyId(provider.id);
    try {
      let cursor: string | null = null;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const result: { complete: boolean; nextCursor: string | null; storageBytes: number; objectCount: number } = await postJson(
          `/api/providers/${provider.id}/measure`,
          { cursor },
        );
        if (result.complete) {
          toast.success(`Measured ${formatBytes(result.storageBytes)}`, { description: `${result.objectCount.toLocaleString()} objects` });
          break;
        }
        cursor = result.nextCursor;
      }
      invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Storage measurement failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(provider: PublicProvider) {
    try {
      await apiFetch(`/api/providers/${provider.id}`, { method: 'DELETE' });
      setDeleting(null);
      invalidate();
      toast.success('Provider removed', { description: 'Files in the bucket were not deleted.' });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove provider.');
    }
  }

  async function move(provider: PublicProvider, direction: -1 | 1) {
    const ordered = [...providers].sort((a, b) => a.priority - b.priority);
    const index = ordered.findIndex((item) => item.id === provider.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ordered.length) return;
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    setBusyId(provider.id);
    try {
      await postJson('/api/providers/reorder', { ids: ordered.map((item) => item.id) });
      invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not reorder providers.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-16 shrink-0 flex-wrap items-center gap-3 border-b border-border/60 px-4 py-2">
        <div>
          <h1 className="text-[22px] font-normal tracking-tight">Storage providers</h1>
          <p className="text-[11px] text-muted-foreground">Every enabled provider appears as one drive. Priority decides upload routing.</p>
        </div>
        <Button className="ml-auto" onClick={() => { setEditing(null); setFormOpen(true); }}>
          <Plus className="h-4 w-4" /> Add provider
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl space-y-3 p-4">
          {providersQuery.isLoading ? (
            Array.from({ length: 2 }).map((_, index) => <Skeleton key={index} className="h-36 rounded-2xl" />)
          ) : providersQuery.isError ? (
            <div className="rounded-2xl border border-destructive/25 bg-destructive/8 p-6 text-center">
              <p className="text-sm text-destructive">Providers could not load.</p>
              <Button variant="outline" className="mt-3" onClick={() => void providersQuery.refetch()}>Retry</Button>
            </div>
          ) : providers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border p-10 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent">
                <Cloud className="h-6 w-6 text-primary" />
              </div>
              <h2 className="mt-4 text-lg font-medium">Connect your first provider</h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                Bring an AWS S3 bucket, Cloudflare R2, MinIO, Wasabi, or any custom S3 endpoint. Nothing is copied between buckets.
              </p>
              <Button className="mt-5" onClick={() => { setEditing(null); setFormOpen(true); }}>
                <Plus className="h-4 w-4" /> Add provider
              </Button>
            </div>
          ) : (
            <>
              {providers.map((provider, index) => (
                <ProviderCard
                  key={provider.id}
                  provider={provider}
                  first={index === 0}
                  last={index === providers.length - 1}
                  busy={busyId === provider.id}
                  onToggle={(enabled) => void toggle(provider, enabled)}
                  onTest={() => void test(provider)}
                  onMeasure={() => void measure(provider)}
                  onEdit={() => { setEditing(provider); setFormOpen(true); }}
                  onDelete={() => setDeleting(provider)}
                  onMove={(direction) => void move(provider, direction)}
                />
              ))}
            </>
          )}
          <div className="rounded-xl border border-border/60 bg-surface p-3 text-[11px] leading-5 text-muted-foreground">
            Removing a provider only removes its configuration. Objects stay in the bucket. Changing an endpoint, bucket, or prefix is blocked while trash or uploads depend on the old location.
          </div>
        </div>
      </div>
      <ProviderForm
        open={formOpen}
        onOpenChange={setFormOpen}
        provider={editing}
        onSaved={invalidate}
      />
      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove “{deleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The provider configuration is removed from AnyDrive. Files in {deleting?.bucket} are not deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(event) => { event.preventDefault(); if (deleting) void remove(deleting); }}>
              Remove provider
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

function ProviderCard({
  provider,
  first,
  last,
  busy,
  onToggle,
  onTest,
  onMeasure,
  onEdit,
  onDelete,
  onMove,
}: {
  provider: PublicProvider;
  first: boolean;
  last: boolean;
  busy: boolean;
  onToggle: (enabled: boolean) => void;
  onTest: () => void;
  onMeasure: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const storagePercent = provider.usage.storageBytes != null ? (provider.usage.storageBytes / 10_000_000_000) * 100 : 0;
  return (
    <div className={cn('rounded-2xl border border-border bg-background p-4', !provider.enabled && 'opacity-70')}>
      <div className="flex flex-wrap items-start gap-3">
        <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ background: TYPE_COLOR[provider.type] }} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-medium">{provider.name}</h2>
            <span className="rounded-full bg-surface-alt px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {PROVIDER_TYPE_LABEL[provider.type]}
            </span>
            <span className="rounded-full bg-surface-alt px-2 py-0.5 text-[10px] text-muted-foreground">Priority {provider.priority + 1}</span>
            {provider.r2Status?.level === 'warning' && <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] text-warning">Near limit</span>}
            {provider.r2Status?.uploadBlocked && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] text-destructive">Uploads paused</span>}
          </div>
          <div className="mt-1 truncate text-xs text-muted-foreground">
            {provider.bucket}
            {provider.prefix ? `/${provider.prefix.replace(/\/$/, '')}` : ''}
            {provider.endpoint ? ` · ${provider.endpoint}` : ''}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span>Key ····{provider.accessKeyHint}</span>
            <span>{provider.usage.measuredAt ? `Measured ${formatRelative(provider.usage.measuredAt)}` : 'Not measured'}</span>
            <span>{provider.usage.storageBytes != null ? formatBytes(provider.usage.storageBytes) : 'Storage unknown'}</span>
            {provider.usage.measuring && <span>{formatBytes(provider.usage.measuring.bytes)} scanned…</span>}
          </div>
          {provider.type === 'r2' && (
            <div className="mt-3 max-w-sm">
              <div className="mb-1 flex justify-between text-[10px] text-muted-foreground">
                <span>R2 storage gauge</span>
                <span>{provider.usage.storageBytes != null ? `${storagePercent.toFixed(1)}%` : '—'}</span>
              </div>
              <Progress value={Math.min(100, storagePercent)} className="h-1.5" />
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={provider.enabled} onCheckedChange={onToggle} disabled={busy} aria-label={`Enable ${provider.name}`} />
          <div className="flex flex-col">
            <Button variant="ghost" size="icon-sm" disabled={first || busy} onClick={() => onMove(-1)} aria-label="Move provider up">
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon-sm" disabled={last || busy} onClick={() => onMove(1)} aria-label="Move provider down">
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 border-t border-border/60 pt-3">
        <Button variant="ghost" size="sm" disabled={busy} onClick={onTest}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />} Test
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onMeasure}>
          <Gauge className="h-3.5 w-3.5" /> Measure storage
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" /> Edit
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onDelete} className="ml-auto text-destructive">
          <Trash2 className="h-3.5 w-3.5" /> Remove
        </Button>
      </div>
      {provider.uploadBlockedReason && provider.enabled && (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] text-warning">
          <RefreshCw className="mt-0.5 h-3 w-3 shrink-0" /> {provider.uploadBlockedReason}
        </p>
      )}
      {provider.uploadEligible && provider.enabled && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-success">
          <CheckCircle2 className="h-3 w-3" /> Accepting new uploads
        </p>
      )}
    </div>
  );
}
