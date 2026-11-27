'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { ApiClientError, apiFetch, postJson } from '@/lib/api/client';
import { PROVIDER_TYPE_LABEL } from '@/lib/constants';
import type { ProviderType, PublicProvider } from '@/types/provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

type FormState = {
  name: string;
  type: ProviderType;
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  enabled: boolean;
};

function defaultsFor(type: ProviderType): Partial<FormState> {
  switch (type) {
    case 'r2':
      return { region: 'auto', forcePathStyle: false };
    case 'minio':
      return { region: 'us-east-1', forcePathStyle: true };
    case 's3':
      return { region: 'us-east-1', forcePathStyle: false, endpoint: '' };
    case 'wasabi':
      return { region: 'us-east-1', forcePathStyle: false };
    default:
      return { region: 'us-east-1', forcePathStyle: true };
  }
}

function emptyForm(): FormState {
  return {
    name: '',
    type: 'r2',
    endpoint: '',
    region: 'auto',
    bucket: '',
    prefix: '',
    accessKeyId: '',
    secretAccessKey: '',
    forcePathStyle: false,
    enabled: true,
  };
}

export function ProviderForm({
  open,
  onOpenChange,
  provider,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provider: PublicProvider | null;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (provider) {
      setForm({
        name: provider.name,
        type: provider.type,
        endpoint: provider.endpoint,
        region: provider.region,
        bucket: provider.bucket,
        prefix: provider.prefix,
        accessKeyId: '',
        secretAccessKey: '',
        forcePathStyle: provider.forcePathStyle,
        enabled: provider.enabled,
      });
    } else {
      setForm(emptyForm());
    }
  }, [open, provider]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        type: form.type,
        endpoint: form.endpoint.trim(),
        region: form.region.trim() || 'us-east-1',
        bucket: form.bucket.trim(),
        prefix: form.prefix,
        forcePathStyle: form.forcePathStyle,
        enabled: form.enabled,
      };
      if (form.accessKeyId.trim()) payload.accessKeyId = form.accessKeyId.trim();
      if (form.secretAccessKey) payload.secretAccessKey = form.secretAccessKey;
      if (!provider) {
        if (!form.accessKeyId.trim() || !form.secretAccessKey) {
          throw new Error('Enter both access key values.');
        }
        await postJson('/api/providers', payload);
        toast.success('Provider added');
      } else {
        await apiFetch(`/api/providers/${provider.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast.success('Provider updated');
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      if (err instanceof ApiClientError && err.details) {
        const details = err.details as { fieldErrors?: Record<string, string[]> };
        const first = details.fieldErrors ? Object.values(details.fieldErrors).flat()[0] : null;
        setError(first ?? err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not save the provider.');
      }
    } finally {
      setBusy(false);
    }
  }

  const needsEndpoint = form.type !== 's3';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{provider ? 'Edit provider' : 'Add a storage provider'}</DialogTitle>
          <DialogDescription>
            Keys are encrypted before they are stored. They never reach the browser after saving.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="provider-name">Display name</Label>
              <Input id="provider-name" value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="My R2 bucket" required maxLength={80} />
            </div>
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select
                value={form.type}
                onValueChange={(value) => {
                  const type = value as ProviderType;
                  setForm((current) => ({ ...current, type, ...defaultsFor(type) }));
                }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(PROVIDER_TYPE_LABEL).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="provider-endpoint">Endpoint {needsEndpoint ? '' : '(optional)'}</Label>
            <Input
              id="provider-endpoint"
              value={form.endpoint}
              onChange={(event) => update('endpoint', event.target.value)}
              placeholder={form.type === 'r2' ? 'https://<account_id>.r2.cloudflarestorage.com' : form.type === 's3' ? 'Leave blank for AWS S3' : 'https://storage.example.com'}
              required={needsEndpoint}
            />
            {form.type === 'r2' && <p className="text-[11px] text-muted-foreground">Create an R2 API token with Object Read &amp; Write. Egress is free.</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="provider-region">Region</Label>
              <Input id="provider-region" value={form.region} onChange={(event) => update('region', event.target.value)} placeholder={form.type === 'r2' ? 'auto' : 'us-east-1'} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="provider-bucket">Bucket</Label>
              <Input id="provider-bucket" value={form.bucket} onChange={(event) => update('bucket', event.target.value)} placeholder="my-bucket" required />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="provider-prefix">Path prefix (optional)</Label>
            <Input id="provider-prefix" value={form.prefix} onChange={(event) => update('prefix', event.target.value)} placeholder="anydrive/" />
            <p className="text-[11px] text-muted-foreground">Only objects under this prefix appear in the unified drive.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="provider-access">Access key ID</Label>
              <Input
                id="provider-access"
                value={form.accessKeyId}
                onChange={(event) => update('accessKeyId', event.target.value)}
                placeholder={provider ? 'Leave blank to keep current' : 'AKIA…'}
                autoComplete="off"
                required={!provider}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="provider-secret">Secret access key</Label>
              <Input
                id="provider-secret"
                type="password"
                value={form.secretAccessKey}
                onChange={(event) => update('secretAccessKey', event.target.value)}
                placeholder={provider ? 'Leave blank to keep current' : '••••••••'}
                autoComplete="new-password"
                required={!provider}
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <Label htmlFor="provider-path-style">Use path-style addressing</Label>
              <p className="text-[11px] text-muted-foreground">Usually on for MinIO and custom endpoints.</p>
            </div>
            <Switch id="provider-path-style" checked={form.forcePathStyle} onCheckedChange={(value) => update('forcePathStyle', value)} />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border p-3">
            <div>
              <Label htmlFor="provider-enabled">Enabled</Label>
              <p className="text-[11px] text-muted-foreground">Disabled providers are hidden from the unified drive. Bucket files are untouched.</p>
            </div>
            <Switch id="provider-enabled" checked={form.enabled} onCheckedChange={(value) => update('enabled', value)} />
          </div>

          {error && <div className="rounded-xl border border-destructive/25 bg-destructive/8 p-3 text-sm text-destructive">{error}</div>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} {provider ? 'Save changes' : 'Add provider'}
            </Button>
          </DialogFooter>
          {form.enabled && <p className="text-center text-[11px] text-muted-foreground">Saving tests the connection before storing the provider.</p>}
        </form>
      </DialogContent>
    </Dialog>
  );
}
