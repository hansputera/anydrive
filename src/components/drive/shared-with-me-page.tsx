'use client';

import { useQuery } from '@tanstack/react-query';
import { Copy, ExternalLink, Shield, Users } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api/client';
import { formatDate } from '@/lib/utils';
import type { ShareView } from '@/types/drive';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/drive/empty-state';
import { FileTypeIcon, FolderGlyph } from '@/components/drive/file-icon';

export function SharedWithMePage() {
  const shares = useQuery({
    queryKey: ['shares', 'shared-with-me'],
    queryFn: () => apiFetch<{ shares: ShareView[] }>('/api/shares/shared'),
    staleTime: 15_000,
  });

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy the link.');
    }
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-16 shrink-0 items-center gap-3 border-b border-border/60 px-4 py-2">
        <Users className="h-5 w-5 text-muted-foreground" />
        <div>
          <h1 className="text-[22px] font-normal tracking-tight">Shared with me</h1>
          <p className="text-[11px] text-muted-foreground">
            Files and folders that other people invited your email to.
          </p>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {shares.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-28 rounded-2xl" />)}
          </div>
        ) : shares.isError ? (
          <EmptyState icon="offline" title="Shared items could not load" description="Try again in a moment." action={<Button onClick={() => void shares.refetch()}>Retry</Button>} />
        ) : !shares.data?.shares.length ? (
          <EmptyState
            icon="star"
            title="Nothing shared with you yet"
            description="When someone shares a file or folder with your email, it will appear here."
          />
        ) : (
          <div className="mx-auto max-w-4xl space-y-2">
            {shares.data.shares.map((share) => (
              <div key={share.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-background p-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-alt">
                  {share.kind === 'folder' ? (
                    <FolderGlyph className="h-6 w-7" />
                  ) : (
                    <FileTypeIcon name={share.name} className="h-8 w-8 [&_svg]:h-4 [&_svg]:w-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{share.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span>{share.kind === 'folder' ? 'Folder' : 'File'}</span>
                    <span>·</span>
                    <span>Shared by {share.ownerName || share.ownerEmail}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-alt px-2 py-0.5">
                      {share.role === 'editor' ? <Users className="h-3 w-3" /> : <Shield className="h-3 w-3" />}
                      {share.role === 'editor' ? 'Can upload' : 'Viewer'}
                    </span>
                    <span>{share.expiresAt ? `Expires ${formatDate(share.expiresAt)}` : 'No expiry'}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={`Copy link to ${share.name}`} onClick={() => void copy(share.url)}>
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <a href={share.url} target="_blank" rel="noreferrer">
                      <ExternalLink className="h-3.5 w-3.5" /> Open
                    </a>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
