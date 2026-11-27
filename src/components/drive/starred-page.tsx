'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { toast } from 'sonner';
import { postJson } from '@/lib/api/client';
import { useStars } from '@/hooks/use-drive';
import { useSelectionStore } from '@/stores/selection';
import { useUiStore, useViewStore } from '@/stores/view';
import type { DriveEntry } from '@/types/drive';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/drive/empty-state';
import { EntryGrid, EntryList, type EntryActions } from '@/components/drive/entry-views';
import { folderHref } from '@/components/drive/breadcrumbs';
import { PreviewModal, downloadUrl } from '@/components/preview/preview-modal';
import { MoveDialog, RenameDialog, ShareDialog, TrashDialog } from '@/components/drive/dialogs';

export function StarredPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const starsQuery = useStars();
  const layout = useViewStore((state) => state.layout);
  const toggleLayout = useViewStore((state) => state.toggleLayout);
  const selected = useSelectionStore((state) => state.selected);
  const select = useSelectionStore((state) => state.select);
  const clear = useSelectionStore((state) => state.clear);
  const openPreview = useUiStore((state) => state.openPreview);
  const [renameEntry, setRenameEntry] = useState<DriveEntry | null>(null);
  const [moveEntries, setMoveEntries] = useState<DriveEntry[] | null>(null);
  const [shareEntries, setShareEntries] = useState<DriveEntry[] | null>(null);
  const [trashEntries, setTrashEntries] = useState<DriveEntry[] | null>(null);

  useEffect(() => clear(), [clear]);

  const entries = useMemo<DriveEntry[]>(() => {
    return (starsQuery.data?.stars ?? []).map((star) =>
      star.kind === 'folder'
        ? {
            kind: 'folder' as const,
            id: `star:${star.id}`,
            name: star.name,
            path: star.path,
            parent: star.path.slice(0, star.path.lastIndexOf('/', star.path.length - 2) + 1),
            providerIds: ['all'],
            providerNames: ['All providers'],
            providerTypes: ['custom' as const],
            lastModified: star.starredAt,
          }
        : {
            kind: 'file' as const,
            id: `star:${star.id}`,
            providerId: star.providerId ?? '',
            providerName: star.providerName ?? 'Provider',
            providerType: 'custom' as const,
            key: star.path,
            name: star.name,
            parent: star.path.slice(0, star.path.lastIndexOf('/') + 1),
            size: star.size ?? 0,
            lastModified: star.starredAt,
            etag: null,
            contentType: null,
          },
    );
  }, [starsQuery.data]);

  const files = entries.filter((entry): entry is Extract<DriveEntry, { kind: 'file' }> => entry.kind === 'file');

  const actions: EntryActions = {
    onOpen: (entry) => {
      if (entry.kind === 'folder') router.push(folderHref(entry.path));
      else openPreview(files, Math.max(0, files.findIndex((file) => file.id === entry.id)));
    },
    onDownload: (targets) =>
      targets
        .filter((entry): entry is Extract<DriveEntry, { kind: 'file' }> => entry.kind === 'file')
        .forEach((entry) => {
          const anchor = document.createElement('a');
          anchor.href = downloadUrl(entry);
          anchor.download = entry.name;
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
        }),
    onShare: (targets) => setShareEntries(targets),
    onMove: (targets) => setMoveEntries(targets),
    onRename: (entry) => setRenameEntry(entry),
    onTrash: (targets) => setTrashEntries(targets),
    onInfo: (entry) => toast.info(`${entry.name} · ${entry.kind === 'folder' ? 'Folder' : entry.providerName}`),
    onStar: (entry) => {
      void postJson('/api/stars', {
        target:
          entry.kind === 'file'
            ? { kind: 'file', path: entry.key, name: entry.name, providerId: entry.providerId, providerName: entry.providerName, size: entry.size }
            : { kind: 'folder', path: entry.path, name: entry.name },
        starred: false,
      })
        .then(() => queryClient.invalidateQueries({ queryKey: ['stars'] }))
        .catch(() => toast.error('Could not unstar this item.'));
    },
    isStarred: () => true,
  };

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border/60 px-4">
        <Star className="h-5 w-5 fill-warning text-warning" />
        <div>
          <h1 className="text-[22px] font-normal tracking-tight">Starred</h1>
          <p className="text-[11px] text-muted-foreground">{entries.length} item{entries.length === 1 ? '' : 's'}</p>
        </div>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={toggleLayout}>
          {layout === 'grid' ? 'List view' : 'Grid view'}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {starsQuery.isLoading ? (
          <div className="drive-grid px-4 py-4">
            {Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-40" />)}
          </div>
        ) : entries.length === 0 ? (
          <EmptyState
            icon="star"
            title="No starred items"
            description="Star files and folders to keep them within easy reach."
            action={<Button onClick={() => router.push('/drive')}>Go to My Drive</Button>}
          />
        ) : (
          <div key={layout} className="motion-content-enter">
            {layout === 'grid' ? (
              <EntryGrid
                entries={entries}
                selected={selected}
                actions={actions}
                onSelect={(entry, event) => select(entries, entry, { toggle: Boolean((event as React.MouseEvent).metaKey || (event as React.MouseEvent).ctrlKey) || !('type' in event) })}
                onContextOpen={(entry) => { if (!selected.has(entry.id)) select(entries, entry); }}
              />
            ) : (
              <EntryList
                entries={entries}
                selected={selected}
                actions={actions}
                onSelect={(entry, event) => select(entries, entry, { toggle: Boolean((event as React.MouseEvent).metaKey || (event as React.MouseEvent).ctrlKey) || !('type' in event) })}
                onContextOpen={(entry) => { if (!selected.has(entry.id)) select(entries, entry); }}
              />
            )}
          </div>
        )}
      </div>
      <RenameDialog entry={renameEntry} onOpenChange={(open) => !open && setRenameEntry(null)} />
      <MoveDialog entries={moveEntries} onOpenChange={(open) => !open && setMoveEntries(null)} />
      <ShareDialog entries={shareEntries} onOpenChange={(open) => !open && setShareEntries(null)} />
      <TrashDialog entries={trashEntries} onOpenChange={(open) => !open && setTrashEntries(null)} onDone={() => { clear(); void starsQuery.refetch(); }} />
      <PreviewModal onShare={(targets) => setShareEntries(targets)} onInfo={(entry) => toast.info(entry.name)} />
    </main>
  );
}
