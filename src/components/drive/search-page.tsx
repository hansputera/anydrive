'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { SearchX, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { postJson } from '@/lib/api/client';
import { useSearch, useStars } from '@/hooks/use-drive';
import { useSelectionStore } from '@/stores/selection';
import { useUiStore, useViewStore } from '@/stores/view';
import type { DriveEntry } from '@/types/drive';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/drive/empty-state';
import { EntryGrid, EntryList, type EntryActions } from '@/components/drive/entry-views';
import { folderHref } from '@/components/drive/breadcrumbs';
import { PreviewModal, downloadUrl } from '@/components/preview/preview-modal';
import { MoveDialog, ShareDialog, TrashDialog } from '@/components/drive/dialogs';
import { ProviderBadge } from '@/components/drive/provider-badge';

export function SearchPage({ query }: { query: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const result = useSearch(query);
  const stars = useStars();
  const layout = useViewStore((state) => state.layout);
  const toggleLayout = useViewStore((state) => state.toggleLayout);
  const selected = useSelectionStore((state) => state.selected);
  const select = useSelectionStore((state) => state.select);
  const clear = useSelectionStore((state) => state.clear);
  const openPreview = useUiStore((state) => state.openPreview);
  const [moveEntries, setMoveEntries] = useState<DriveEntry[] | null>(null);
  const [shareEntries, setShareEntries] = useState<DriveEntry[] | null>(null);
  const [trashEntries, setTrashEntries] = useState<DriveEntry[] | null>(null);

  useEffect(() => clear(), [clear, query]);

  const entries = useMemo(() => result.data?.entries ?? [], [result.data]);
  const files = useMemo(() => entries.filter((entry): entry is Extract<DriveEntry, { kind: 'file' }> => entry.kind === 'file'), [entries]);

  const isStarred = (entry: DriveEntry) =>
    (stars.data?.stars ?? []).some((star) =>
      entry.kind === 'folder' ? star.kind === 'folder' && star.path === entry.path : star.kind === 'file' && star.providerId === entry.providerId && star.path === entry.key,
    );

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
    onRename: (entry) => toast.info(`Open the file’s folder to rename “${entry.name}”.`),
    onTrash: (targets) => setTrashEntries(targets),
    onInfo: (entry) => toast.info(`${entry.name} · ${entry.kind === 'folder' ? 'Folder' : entry.providerName}`),
    onStar: (entry) => {
      const starred = isStarred(entry);
      void postJson('/api/stars', {
        target:
          entry.kind === 'file'
            ? { kind: 'file', path: entry.key, name: entry.name, providerId: entry.providerId, providerName: entry.providerName, size: entry.size }
            : { kind: 'folder', path: entry.path, name: entry.name },
        starred: !starred,
      })
        .then(() => queryClient.invalidateQueries({ queryKey: ['stars'] }))
        .catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Could not update starred.'));
    },
    isStarred,
  };

  const onSelect = (entry: DriveEntry, event: React.MouseEvent | React.KeyboardEvent) =>
    select(entries, entry, { toggle: Boolean((event as React.MouseEvent).metaKey || (event as React.MouseEvent).ctrlKey) || !('type' in event) });

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border/60 px-4">
        <SearchX className="h-5 w-5 text-muted-foreground" />
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-normal tracking-tight">Results for “{query}”</h1>
          <p className="text-[11px] text-muted-foreground">
            {result.data ? `${entries.length} result${entries.length === 1 ? '' : 's'} · ${result.data.scanned} keys scanned` : 'Searching…'}
          </p>
        </div>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={toggleLayout}>
          {layout === 'grid' ? 'List view' : 'Grid view'}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {result.data?.providerErrors.length ? (
          <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div>{result.data.providerErrors.map((error) => `${error.providerName}: ${error.message}`).join(' · ')}</div>
          </div>
        ) : null}
        {result.data?.truncated ? (
          <p className="px-4 pt-3 text-xs text-muted-foreground">Results are capped. Refine your search to see more.</p>
        ) : null}
        {result.isLoading ? (
          <div className="drive-grid px-4 py-4">
            {Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-40" />)}
          </div>
        ) : result.isError ? (
          <EmptyState
            icon="offline"
            title="Search failed"
            description="The providers could not be reached. Try again in a moment."
            action={<Button onClick={() => void result.refetch()}>Retry</Button>}
          />
        ) : entries.length === 0 ? (
          <EmptyState
            icon="search"
            title={`No results for “${query}”`}
            description="Try a different name, extension, or folder. Search checks the first pages of each provider."
            action={<Button variant="outline" onClick={() => router.push('/drive')}>Back to My Drive</Button>}
          />
        ) : (
          <div key={layout} className="motion-content-enter">
            {layout === 'grid' ? (
              <EntryGrid entries={entries} selected={selected} actions={actions} onSelect={onSelect} onContextOpen={(entry) => { if (!selected.has(entry.id)) select(entries, entry); }} />
            ) : (
              <EntryList entries={entries} selected={selected} actions={actions} onSelect={onSelect} onContextOpen={(entry) => { if (!selected.has(entry.id)) select(entries, entry); }} />
            )}
          </div>
        )}
        {entries.length > 0 && (
          <div className="flex flex-wrap gap-3 border-t border-border/60 px-4 py-3 text-xs text-muted-foreground">
            {Array.from(new Map(entries.filter((entry) => entry.kind === 'file').map((entry) => [entry.providerId, entry])).values()).map((entry) =>
              entry.kind === 'file' ? <ProviderBadge key={entry.providerId} type={entry.providerType} name={entry.providerName} /> : null,
            )}
          </div>
        )}
      </div>
      <MoveDialog entries={moveEntries} onOpenChange={(open) => !open && setMoveEntries(null)} />
      <ShareDialog entries={shareEntries} onOpenChange={(open) => !open && setShareEntries(null)} />
      <TrashDialog entries={trashEntries} onOpenChange={(open) => !open && setTrashEntries(null)} onDone={() => { clear(); void result.refetch(); }} />
      <PreviewModal onShare={(targets) => setShareEntries(targets)} onInfo={(entry) => toast.info(entry.name)} />
    </main>
  );
}
