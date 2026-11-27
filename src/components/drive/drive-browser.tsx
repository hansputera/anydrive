'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CloudOff, RefreshCw, UploadCloud, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { ApiClientError, postJson } from '@/lib/api/client';
import { mergePages, sortEntries, useFiles, useProviders, useStars } from '@/hooks/use-drive';
import { useUploadManager } from '@/hooks/use-uploads';
import { useSelectionStore } from '@/stores/selection';
import { useUiStore, useViewStore } from '@/stores/view';
import { collectDropItems, folderFiles, type DropResult } from '@/lib/upload/drop';
import type { DriveEntry, ProviderFailure } from '@/types/drive';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Breadcrumbs, folderHref } from './breadcrumbs';
import { DriveToolbar } from './drive-toolbar';
import { EmptyDrive, OnboardingCard } from './empty-state';
import { EntryGrid, EntryList, type EntryActions } from './entry-views';
import { DetailsDialog, DetailsPanel } from './details-panel';
import { NewFolderDialog, RenameDialog, ShareDialog, TrashDialog, MoveDialog } from './dialogs';
import { PreviewModal, downloadUrl } from '@/components/preview/preview-modal';
import { UploadPanel } from '@/components/upload/upload-panel';
import { useUploadStore } from '@/stores/upload';

function useDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1280px)');
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return desktop;
}

export function DriveBrowser({ path }: { path: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const filesQuery = useFiles(path);
  const providersQuery = useProviders();
  const starsQuery = useStars();
  const uploads = useUploadManager();
  const layout = useViewStore((state) => state.layout);
  const toggleLayout = useViewStore((state) => state.toggleLayout);
  const sortKey = useViewStore((state) => state.sortKey);
  const sortDirection = useViewStore((state) => state.sortDirection);
  const setSort = useViewStore((state) => state.setSort);
  const selected = useSelectionStore((state) => state.selected);
  const select = useSelectionStore((state) => state.select);
  const selectAll = useSelectionStore((state) => state.selectAll);
  const clearSelection = useSelectionStore((state) => state.clear);
  const detailsOpen = useUiStore((state) => state.detailsOpen);
  const setDetailsOpen = useUiStore((state) => state.setDetailsOpen);
  const openPreview = useUiStore((state) => state.openPreview);
  const uploadRequest = useUiStore((state) => state.uploadRequest);
  const folderUploadRequest = useUiStore((state) => state.folderUploadRequest);
  const newFolderRequest = useUiStore((state) => state.newFolderRequest);
  const isDesktop = useDesktop();
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const previousUploadRequest = useRef(uploadRequest);
  const previousFolderUploadRequest = useRef(folderUploadRequest);
  const previousNewFolderRequest = useRef(newFolderRequest);

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [renameEntry, setRenameEntry] = useState<DriveEntry | null>(null);
  const [moveEntries, setMoveEntries] = useState<DriveEntry[] | null>(null);
  const [shareEntries, setShareEntries] = useState<DriveEntry[] | null>(null);
  const [trashEntries, setTrashEntries] = useState<DriveEntry[] | null>(null);
  const [dragging, setDragging] = useState(false);

  const entries = useMemo(() => {
    const pages = filesQuery.data?.pages ?? [];
    return sortEntries(mergePages(pages), sortKey, sortDirection);
  }, [filesQuery.data, sortDirection, sortKey]);

  const files = useMemo(() => entries.filter((entry): entry is Extract<DriveEntry, { kind: 'file' }> => entry.kind === 'file'), [entries]);
  const providers = providersQuery.data;
  const canUpload = providers?.uploadAvailability.canUpload ?? false;
  const canManageProviders = providers?.canManageProviders ?? false;
  const noProviders = providers?.providers.length === 0;
  const hasMore = filesQuery.hasNextPage;

  useEffect(() => {
    clearSelection();
    setDetailsOpen(false);
    // Selection is scoped to the current folder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  useEffect(() => {
    const input = folderInput.current;
    if (input) input.setAttribute('webkitdirectory', '');
  }, []);

  useEffect(() => {
    if (uploadRequest !== previousUploadRequest.current) {
      previousUploadRequest.current = uploadRequest;
      if (canUpload) fileInput.current?.click();
      else toast.error(providers?.uploadAvailability.reason ?? 'No provider is accepting uploads.');
    }
  }, [uploadRequest, canUpload, providers?.uploadAvailability.reason]);

  useEffect(() => {
    if (folderUploadRequest !== previousFolderUploadRequest.current) {
      previousFolderUploadRequest.current = folderUploadRequest;
      if (canUpload) folderInput.current?.click();
      else toast.error(providers?.uploadAvailability.reason ?? 'No provider is accepting uploads.');
    }
  }, [folderUploadRequest, canUpload, providers?.uploadAvailability.reason]);

  useEffect(() => {
    if (newFolderRequest !== previousNewFolderRequest.current) {
      previousNewFolderRequest.current = newFolderRequest;
      if (canUpload) setNewFolderOpen(true);
      else toast.error('Open a folder with an accepting provider first.');
    }
  }, [newFolderRequest, canUpload]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || !filesQuery.hasNextPage) return;
    const observer = new IntersectionObserver(
      (items) => {
        if (items[0]?.isIntersecting && !filesQuery.isFetchingNextPage) void filesQuery.fetchNextPage();
      },
      { rootMargin: '300px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [filesQuery]);

  const completedUploads = uploads.rows.filter((row) => row.status === 'done').map((row) => row.id).join(',');
  const seenCompleted = useRef('');
  useEffect(() => {
    if (!completedUploads || completedUploads === seenCompleted.current) return;
    seenCompleted.current = completedUploads;
    void filesQuery.refetch();
    void providersQuery.refetch();
  }, [completedUploads, filesQuery, providersQuery]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('[role="dialog"]')) return;
      const shortcut = event.metaKey || event.ctrlKey;
      if (shortcut && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        selectAll(entries);
        return;
      }
      if (shortcut && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        const inputs = [...document.querySelectorAll<HTMLInputElement>('input[aria-label="Search drive"]')];
        inputs.find((input) => input.offsetParent !== null)?.focus();
        return;
      }
      if (event.key === 'Escape') {
        clearSelection();
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selected.size > 0) {
        event.preventDefault();
        setTrashEntries([...selected.values()]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearSelection, entries, selectAll, selected]);

  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files');
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth += 1;
      setDragging(true);
    };
    const onLeave = () => {
      depth -= 1;
      if (depth <= 0) {
        depth = 0;
        setDragging(false);
      }
    };
    const onOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      depth = 0;
      setDragging(false);
      if (!event.dataTransfer || event.defaultPrevented) return;
      event.preventDefault();
      void collectDropItems(event.dataTransfer)
        .then((result) => uploadDropResult(result, path))
        .catch(() => toast.error('The dropped items could not be read.'));
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDrop);
    };
  });

  const createFolders = useCallback(async (base: string, dirs: string[]) => {
    const sorted = [...dirs].sort((a, b) => a.split('/').length - b.split('/').length);
    for (const dir of sorted) {
      const clean = dir.replace(/\/$/, '');
      const index = clean.lastIndexOf('/');
      const parent = index === -1 ? '' : `${clean.slice(0, index)}/`;
      const name = index === -1 ? clean : clean.slice(index + 1);
      try {
        await postJson('/api/files/folder', { path: `${base}${parent}`, name });
      } catch (error) {
        if (!(error instanceof ApiClientError && error.code === 'PATH_EXISTS')) {
          // A folder marker may be unnecessary when another provider already has the folder.
          if (!(error instanceof ApiClientError && error.code === 'NO_UPLOAD_PROVIDER')) throw error;
        }
      }
    }
  }, []);

  const uploadDropResult = useCallback(
    async (result: DropResult, base: string) => {
      try {
        if (result.dirs.length) await createFolders(base, result.dirs);
        uploads.enqueue(
          result.files.map((item) => ({
            file: item.file,
            path: `${base}${item.relativeDir}`,
          })),
        );
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not prepare the folder upload.');
      }
    },
    [createFolders, uploads],
  );

  const currentFolderName = path ? path.slice(0, -1).slice(path.lastIndexOf('/', path.length - 2) + 1) : 'My Drive';

  const isStarred = useCallback(
    (entry: DriveEntry) =>
      (starsQuery.data?.stars ?? []).some((star) =>
        entry.kind === 'folder' ? star.kind === 'folder' && star.path === entry.path : star.kind === 'file' && star.providerId === entry.providerId && star.path === entry.key,
      ),
    [starsQuery.data],
  );

  const download = useCallback((targets: DriveEntry[]) => {
    const onlyFiles = targets.filter((entry): entry is Extract<DriveEntry, { kind: 'file' }> => entry.kind === 'file');
    onlyFiles.forEach((entry, index) => {
      window.setTimeout(() => {
        const anchor = document.createElement('a');
        anchor.href = downloadUrl(entry);
        anchor.download = entry.name;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }, index * 350);
    });
  }, []);

  const share = useCallback((targets: DriveEntry[]) => {
    if (!targets.length) return;
    setShareEntries(targets);
  }, []);

  const star = useCallback(
    async (entry: DriveEntry) => {
      const starred = isStarred(entry);
      try {
        await postJson('/api/stars', {
          target:
            entry.kind === 'file'
              ? { kind: 'file', path: entry.key, name: entry.name, providerId: entry.providerId, providerName: entry.providerName, size: entry.size }
              : { kind: 'folder', path: entry.path, name: entry.name },
          starred: !starred,
        });
        await queryClient.invalidateQueries({ queryKey: ['stars'] });
        toast.success(starred ? 'Removed from starred' : 'Added to starred');
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not update starred.');
      }
    },
    [isStarred, queryClient],
  );

  const info = useCallback(
    (entry: DriveEntry) => {
      if (!selected.has(entry.id)) select(entries, entry);
      setDetailsOpen(true);
    },
    [entries, select, selected, setDetailsOpen],
  );

  const actions: EntryActions = {
    onOpen: (entry) => {
      if (entry.kind === 'folder') router.push(folderHref(entry.path));
      else {
        const previewFiles = files;
        openPreview(previewFiles, Math.max(0, previewFiles.findIndex((file) => file.id === entry.id)));
      }
    },
    onDownload: download,
    onShare: share,
    onMove: (targets) => setMoveEntries(targets),
    onRename: (entry) => setRenameEntry(entry),
    onTrash: (targets) => setTrashEntries(targets),
    onInfo: info,
    onStar: (entry) => void star(entry),
    isStarred,
  };

  const onSelect = (entry: DriveEntry, event: React.MouseEvent | React.KeyboardEvent) => {
    const mouse = event as React.MouseEvent;
    const toggle = Boolean(mouse.metaKey || mouse.ctrlKey) || !('type' in event) || (event.type !== 'click' && event.type !== 'dblclick');
    select(entries, entry, { toggle, shift: Boolean(mouse.shiftKey) });
  };

  const onContextOpen = (entry: DriveEntry) => {
    if (!selected.has(entry.id)) select(entries, entry);
  };

  const providerErrors = useMemo(() => {
    const map = new Map<string, ProviderFailure>();
    for (const page of filesQuery.data?.pages ?? []) {
      for (const failure of page.providerErrors) map.set(`${failure.providerId}:${failure.code}`, failure);
    }
    return [...map.values()];
  }, [filesQuery.data]);

  const r2 = providers?.providers.filter((provider) => provider.r2Status && provider.type === 'r2') ?? [];
  const r2Paused = r2.find((provider) => provider.r2Status?.uploadBlocked);
  const r2Warning = r2.find((provider) => provider.r2Status?.level === 'warning');
  const maxR2Ratio = r2Paused?.r2Status
    ? Math.max(r2Paused.r2Status.ratios.storage, r2Paused.r2Status.ratios.classA, r2Paused.r2Status.ratios.classB)
    : 0;

  const loading = filesQuery.isLoading;
  const nothingHere = !loading && entries.length === 0 && !hasMore;

  const detailsEntries = [...selected.values()];
  const starred = detailsEntries.length === 1 ? isStarred(detailsEntries[0]) : false;

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="shrink-0 px-3 pt-3 sm:px-4">
        <Breadcrumbs path={path} />
      </div>
      <DriveToolbar
        title={currentFolderName}
        path={path}
        count={entries.length}
        hasMore={hasMore}
        canUpload={canUpload}
        selected={selected}
        layout={layout}
        sortKey={sortKey}
        sortDirection={sortDirection}
        onLayout={toggleLayout}
        onSort={setSort}
        onSelectAll={() => selectAll(entries)}
        onClear={clearSelection}
        onNewFolder={() => setNewFolderOpen(true)}
        onToggleInfo={() => setDetailsOpen(!detailsOpen)}
        actions={actions}
      />

      {noProviders && <OnboardingCard canManageProviders={canManageProviders} />}

      {providerErrors.length > 0 && (
        <div className="mx-3 mt-3 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm sm:mx-4">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div className="min-w-0 flex-1">
            <div className="font-medium">Some providers could not be reached</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {providerErrors.map((error) => `${error.providerName}: ${error.message}`).join(' · ')}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => void filesQuery.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </Button>
        </div>
      )}

      {r2Paused && (
        <div className="mx-3 mt-3 flex items-start gap-3 rounded-xl border border-destructive/25 bg-destructive/8 p-3 text-sm sm:mx-4">
          <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="min-w-0 flex-1">
            <div className="font-medium">
              {r2Paused.r2Status?.level === 'unmeasured'
                ? 'R2 uploads are paused — storage not measured'
                : `R2 uploads are paused — ${Math.round(maxR2Ratio * 100)}% used`}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {providers?.uploadAvailability.canUpload
                ? `New uploads go to ${providers.uploadAvailability.nextProviderName ?? 'the next provider'}. Existing files stay available.`
                : providers?.uploadAvailability.reason ?? 'No storage provider is accepting uploads.'}
            </div>
          </div>
          {canManageProviders ? (
            <Button variant="outline" size="sm" onClick={() => router.push('/settings/usage')}>
              View usage
            </Button>
          ) : null}
        </div>
      )}

      {r2Warning && !r2Paused && (
        <div className="mx-3 mt-3 flex items-center gap-3 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm sm:mx-4">
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1 text-xs">
            R2 usage is approaching its free-tier limit. Uploads pause at {providers?.routing.pausePercent ?? 80}%.
          </span>
          {canManageProviders ? (
            <Button variant="ghost" size="sm" onClick={() => router.push('/settings/usage')}>Details</Button>
          ) : null}
        </div>
      )}

      {!providers?.uploadAvailability.canUpload && providers && providers.providers.length > 0 && !r2Paused && (
        <div className="mx-3 mt-3 rounded-xl border border-destructive/25 bg-destructive/8 p-3 text-sm sm:mx-4">
          <div className="flex items-center gap-2 font-medium">
            <CloudOff className="h-4 w-4 text-destructive" /> No storage provider is accepting uploads
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{providers.uploadAvailability.reason}</p>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="min-w-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="drive-grid px-3 py-4 sm:px-4">
              {Array.from({ length: 8 }).map((_, index) => (
                <div key={index} className="rounded-2xl border border-border/50 p-2">
                  <Skeleton className="aspect-[4/3] w-full" />
                  <Skeleton className="mt-2 h-3 w-2/3" />
                  <Skeleton className="mt-1.5 h-2 w-1/2" />
                </div>
              ))}
            </div>
          ) : nothingHere ? (
            <EmptyDrive
              canUpload={canUpload}
              canManageProviders={canManageProviders}
              onAddProvider={() => router.push('/settings/providers')}
            />
          ) : (
            <div key={`${path}:${layout}`} className="motion-content-enter">
              {layout === 'grid' ? (
                <EntryGrid
                  entries={entries}
                  selected={selected}
                  actions={actions}
                  onSelect={onSelect}
                  onContextOpen={onContextOpen}
                  onDropFiles={(folder, droppedFiles) => {
                    uploads.enqueue(droppedFiles.map((file) => ({ file, path: folder.path })));
                  }}
                />
              ) : (
                <EntryList entries={entries} selected={selected} actions={actions} onSelect={onSelect} onContextOpen={onContextOpen} />
              )}
            </div>
          )}
          <div ref={sentinel} className="h-6" />
          {filesQuery.isFetchingNextPage && (
            <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Loading more…
            </div>
          )}
          {hasMore && !filesQuery.isFetchingNextPage && (
            <div className="flex justify-center py-4">
              <Button variant="outline" size="sm" onClick={() => void filesQuery.fetchNextPage()}>Load more</Button>
            </div>
          )}
          {nothingHere && noProviders && canManageProviders && (
            <div className="px-6 pb-10 text-center text-xs text-muted-foreground">
              Add a provider in Settings to start building your unified drive.
            </div>
          )}
        </div>
        <DetailsPanel
          open={detailsOpen}
          onClose={() => setDetailsOpen(false)}
          entries={detailsEntries}
          starred={starred}
          onStar={star}
          onOpen={actions.onOpen}
          onDownload={download}
          onShare={share}
        />
      </div>

      <input
        ref={fileInput}
        id="drive-file-input"
        type="file"
        multiple
        className="hidden"
        data-testid="file-input"
        onChange={(event) => {
          const list = [...(event.target.files ?? [])];
          if (list.length) uploads.enqueue(list.map((file) => ({ file, path })));
          event.target.value = '';
        }}
      />
      <input
        ref={folderInput}
        type="file"
        multiple
        className="hidden"
        data-testid="folder-input"
        onChange={(event) => {
          const list = event.target.files;
          if (list?.length) void uploadDropResult(folderFiles(list), path);
          event.target.value = '';
        }}
      />

      {dragging && (
        <div className="motion-overlay pointer-events-none fixed inset-0 z-[65] flex items-center justify-center bg-primary/10 p-6 backdrop-blur-[1px]">
          <div className="motion-drop-card flex flex-col items-center rounded-3xl border-2 border-dashed border-primary bg-background/95 px-12 py-10 text-center shadow-float">
            <UploadCloud className="h-10 w-10 text-primary" />
            <div className="mt-3 text-lg font-medium">Drop files to upload</div>
            <div className="mt-0.5 text-sm text-muted-foreground">to {currentFolderName}</div>
          </div>
        </div>
      )}

      <NewFolderDialog open={newFolderOpen} onOpenChange={setNewFolderOpen} path={path} />
      <RenameDialog
        entry={renameEntry}
        onOpenChange={(open) => !open && setRenameEntry(null)}
      />
      <MoveDialog entries={moveEntries} onOpenChange={(open) => !open && setMoveEntries(null)} />
      <ShareDialog entries={shareEntries} onOpenChange={(open) => !open && setShareEntries(null)} />
      <TrashDialog
        entries={trashEntries}
        onOpenChange={(open) => !open && setTrashEntries(null)}
        onDone={clearSelection}
      />
      {!isDesktop && (
        <DetailsDialog
          open={detailsOpen}
          onClose={() => setDetailsOpen(false)}
          entries={detailsEntries}
          starred={starred}
          onStar={star}
          onOpen={actions.onOpen}
          onDownload={download}
          onShare={share}
        />
      )}
      <PreviewModal onShare={share} onInfo={info} />
      <UploadPanel
        rows={uploads.rows}
        cancel={uploads.cancel}
        retry={uploads.retry}
        clearCompleted={() => useUploadStore.getState().clearCompleted()}
      />
    </main>
  );
}

