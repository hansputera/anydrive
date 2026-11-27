'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Download,
  ExternalLink,
  Folder,
  Info,
  Link2,
  Star,
  StarOff,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { cn, extensionOf, formatBytes, formatDate } from '@/lib/utils';
import type { DriveEntry, MetaResponse } from '@/types/drive';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { FileTypeIcon } from './file-icon';
import { ProviderBadge } from './provider-badge';
import { folderHref } from './breadcrumbs';

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-3 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words text-foreground">{children}</span>
    </div>
  );
}

function FilePreview({ entry }: { entry: Extract<DriveEntry, { kind: 'file' }> }) {
  const raster = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp']);
  if (raster.has(extensionOf(entry.name)) && entry.size < 10 * 1024 * 1024) {
    return (
      <img
        src={`/api/files/content?providerId=${encodeURIComponent(entry.providerId)}&key=${encodeURIComponent(entry.key)}&variant=thumb`}
        alt=""
        className="max-h-56 w-full rounded-xl bg-surface-alt object-contain"
      />
    );
  }
  return (
    <div className="flex h-36 items-center justify-center rounded-xl bg-surface-alt">
      <FileTypeIcon name={entry.name} contentType={entry.contentType} className="h-16 w-16 [&_svg]:h-8 [&_svg]:w-8" />
    </div>
  );
}

export function DetailsBody({
  entries,
  starred,
  onStar,
  onOpen,
  onDownload,
  onShare,
}: {
  entries: DriveEntry[];
  starred: boolean;
  onStar: (entry: DriveEntry) => void;
  onOpen: (entry: DriveEntry) => void;
  onDownload: (entries: DriveEntry[]) => void;
  onShare: (entries: DriveEntry[]) => void;
}) {
  const entry = entries[0];
  const meta = useQuery({
    queryKey: ['meta', entry?.kind === 'file' ? entry.providerId : '', entry?.kind === 'file' ? entry.key : ''],
    queryFn: () =>
      apiFetch<MetaResponse>(
        `/api/files/meta?providerId=${encodeURIComponent(entry!.kind === 'file' ? entry!.providerId : '')}&key=${encodeURIComponent(entry!.kind === 'file' ? entry!.key : '')}`,
      ),
    enabled: entries.length === 1 && entry?.kind === 'file',
    staleTime: 60_000,
    retry: 0,
  });

  if (!entries.length) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <Info className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Select an item to see its details.</p>
      </div>
    );
  }

  if (entries.length > 1) {
    const known = entries.reduce((sum, item) => sum + (item.kind === 'file' ? item.size : 0), 0);
    return (
      <div className="p-5">
        <h2 className="text-lg font-medium">{entries.length} items selected</h2>
        <p className="mt-1 text-sm text-muted-foreground">{formatBytes(known)} known size</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => onDownload(entries)}>
            <Download className="h-4 w-4" /> Download
          </Button>
          <Button variant="outline" onClick={() => onShare(entries)}>
            <Link2 className="h-4 w-4" /> Share
          </Button>
        </div>
        <Separator className="my-5" />
        <div className="space-y-2">
          {entries.map((item) => (
            <div key={item.id} className="flex items-center gap-2 text-sm">
              {item.kind === 'folder' ? <Folder className="h-4 w-4 fill-[var(--folder)] text-[var(--folder)]" /> : <FileTypeIcon name={item.name} className="h-6 w-6 [&_svg]:h-3.5 [&_svg]:w-3.5" />}
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              <span className="text-xs text-muted-foreground">{item.kind === 'file' ? formatBytes(item.size) : ''}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-5">
      {entry.kind === 'file' ? <FilePreview entry={entry} /> : (
        <div className="flex h-36 items-center justify-center rounded-xl bg-surface-alt">
          <Folder className="h-16 w-16 fill-[var(--folder)] text-[var(--folder)]" />
        </div>
      )}
      <h2 className="mt-4 break-words text-lg font-medium leading-6">{entry.name}</h2>
      <div className="mt-1 flex items-center gap-2">
        {entry.kind === 'file' ? (
          <ProviderBadge type={entry.providerType} name={entry.providerName} />
        ) : (
          <ProviderBadge type={entry.providerTypes[0]} name={entry.providerNames.join(', ')} />
        )}
        <span className="text-xs text-muted-foreground">
          {entry.kind === 'file' ? formatBytes(entry.size) : `${entry.providerIds.length} provider${entry.providerIds.length === 1 ? '' : 's'}`}
        </span>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => onOpen(entry)}>
          <ExternalLink className="h-4 w-4" /> {entry.kind === 'folder' ? 'Open' : 'Preview'}
        </Button>
        {entry.kind === 'file' && (
          <>
            <Button variant="outline" onClick={() => onDownload([entry])}>
              <Download className="h-4 w-4" />
            </Button>
            <Button variant="outline" onClick={() => onShare([entry])}>
              <Link2 className="h-4 w-4" />
            </Button>
          </>
        )}
        <Button variant="outline" onClick={() => onStar(entry)} aria-label={starred ? 'Unstar' : 'Star'}>
          {starred ? <StarOff className="motion-star-pop h-4 w-4" /> : <Star className="motion-star-pop h-4 w-4" />}
        </Button>
      </div>
      <Separator className="my-5" />
      <h3 className="mb-2 text-sm font-medium">Details</h3>
      <DetailRow label="Type">
        {entry.kind === 'folder' ? 'Folder' : extensionOf(entry.name) ? `${extensionOf(entry.name).toUpperCase()} file` : 'File'}
      </DetailRow>
      <DetailRow label="Size">{entry.kind === 'file' ? formatBytes(entry.size) : 'Calculated on delete'}</DetailRow>
      <DetailRow label="Location">
        <a href={folderHref(entry.parent)} className="text-primary hover:underline">
          {entry.parent ? `/My Drive/${entry.parent}` : '/My Drive'}
        </a>
      </DetailRow>
      <DetailRow label="Modified">{formatDate(entry.lastModified)}</DetailRow>
      <DetailRow label="Provider">{entry.kind === 'file' ? entry.providerName : entry.providerNames.join(', ')}</DetailRow>
      {entry.kind === 'file' && (
        <>
          <DetailRow label="Content type">{meta.data?.contentType ?? entry.contentType ?? 'Unknown'}</DetailRow>
          <DetailRow label="ETag">
            <span className="font-mono text-xs">{meta.data?.etag ?? entry.etag ?? '—'}</span>
          </DetailRow>
          <DetailRow label="Storage class">{meta.data?.storageClass ?? 'Standard'}</DetailRow>
        </>
      )}
      <p className="mt-4 text-[11px] leading-4 text-muted-foreground">
        Details come from the provider. Changing a file outside AnyDrive may not appear until the drive refreshes.
      </p>
    </div>
  );
}

export function DetailsPanel({
  open,
  onClose,
  entries,
  starred,
  onStar,
  onOpen,
  onDownload,
  onShare,
}: {
  open: boolean;
  onClose: () => void;
  entries: DriveEntry[];
  starred: boolean;
  onStar: (entry: DriveEntry) => void;
  onOpen: (entry: DriveEntry) => void;
  onDownload: (entries: DriveEntry[]) => void;
  onShare: (entries: DriveEntry[]) => void;
}) {
  return (
    <aside className={cn('hidden w-[340px] shrink-0 overflow-y-auto border-l border-border/60 xl:block', !open && 'xl:hidden')}>
      <div className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-border/60 bg-background px-4">
        <h2 className="text-base font-medium">Details</h2>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close details">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <DetailsBody entries={entries} starred={starred} onStar={onStar} onOpen={onOpen} onDownload={onDownload} onShare={onShare} />
    </aside>
  );
}

export function DetailsDialog(props: {
  open: boolean;
  onClose: () => void;
  entries: DriveEntry[];
  starred: boolean;
  onStar: (entry: DriveEntry) => void;
  onOpen: (entry: DriveEntry) => void;
  onDownload: (entries: DriveEntry[]) => void;
  onShare: (entries: DriveEntry[]) => void;
}) {
  return (
    <Dialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="max-h-[86dvh] max-w-md overflow-y-auto p-0">
        <DialogTitle className="sr-only">Item details</DialogTitle>
        <div className="flex h-14 items-center justify-between border-b border-border px-4">
          <h2 className="text-base font-medium">Details</h2>
          <Button variant="ghost" size="icon" onClick={props.onClose} aria-label="Close details">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <DetailsBody {...props} />
      </DialogContent>
    </Dialog>
  );
}
