'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, RotateCcw, Trash2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { postJson } from '@/lib/api/client';
import { useTrash } from '@/hooks/use-drive';
import { formatBytes, formatDate } from '@/lib/utils';
import type { TrashRecord } from '@/types/drive';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/drive/empty-state';
import { FileTypeIcon, FolderGlyph } from '@/components/drive/file-icon';
import { folderHref } from '@/components/drive/breadcrumbs';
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

export function TrashPage() {
  const trash = useTrash();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmIds, setConfirmIds] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const records = trash.data?.records ?? [];

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function restore(ids: string[]) {
    setBusy(true);
    try {
      await postJson('/api/trash/restore', { ids });
      await queryClient.invalidateQueries({ queryKey: ['trash'] });
      await queryClient.invalidateQueries({ queryKey: ['files'] });
      await queryClient.invalidateQueries({ queryKey: ['stars'] });
      setSelected(new Set());
      toast.success(`Restored ${ids.length} item${ids.length === 1 ? '' : 's'}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Restore failed.');
    } finally {
      setBusy(false);
    }
  }

  async function purge(ids: string[]) {
    setBusy(true);
    try {
      let remaining = ids;
      let purged = 0;
      let freed = 0;
      for (let round = 0; round < 20 && remaining.length; round += 1) {
        for (let index = 0; index < remaining.length; index += 25) {
          const batch = remaining.slice(index, index + 25);
          const response = await postJson<{ purged: number; freedBytes: number; providerErrors: { message: string }[]; remaining: string[] }>(
            '/api/trash/purge',
            { ids: batch },
          );
          purged += response.purged;
          freed += response.freedBytes;
          remaining = [...remaining.filter((id) => !batch.includes(id)), ...response.remaining];
          if (response.remaining.length) {
            toast.warning(response.providerErrors[0]?.message ?? 'Some items are still in the trash.');
          }
        }
        if (!remaining.length) break;
      }
      await queryClient.invalidateQueries({ queryKey: ['trash'] });
      await queryClient.invalidateQueries({ queryKey: ['files'] });
      await queryClient.invalidateQueries({ queryKey: ['providers'] });
      setSelected(new Set());
      toast.success(`Permanently deleted ${purged} item${purged === 1 ? '' : 's'}`, {
        description: freed ? `${formatBytes(freed)} freed.` : undefined,
      });
      if (remaining.length) toast.warning('Some items could not be fully deleted and remain in Trash.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Permanent deletion failed.');
    } finally {
      setBusy(false);
      setConfirmIds(null);
    }
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-16 shrink-0 flex-wrap items-center gap-3 border-b border-border/60 px-4 py-2">
        <Trash2 className="h-5 w-5 text-muted-foreground" />
        <div>
          <h1 className="text-[22px] font-normal tracking-tight">Trash</h1>
          <p className="text-[11px] text-muted-foreground">
            {records.length} item{records.length === 1 ? '' : 's'}
            {trash.data?.knownBytes ? ` · ${formatBytes(trash.data.knownBytes)} known` : ''}
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          {selected.size > 0 && (
            <>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void restore([...selected])}>
                <RotateCcw className="h-4 w-4" /> Restore
              </Button>
              <Button variant="destructive" size="sm" disabled={busy} onClick={() => setConfirmIds([...selected])}>
                Delete forever
              </Button>
            </>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !records.length}
            onClick={() => setConfirmIds(records.map((record) => record.id))}
          >
            Empty trash
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {trash.isLoading ? (
          <div className="p-8 text-center text-sm text-muted-foreground"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></div>
        ) : trash.isError ? (
          <EmptyState icon="offline" title="Trash could not load" description="Refresh and try again." action={<Button onClick={() => void trash.refetch()}>Retry</Button>} />
        ) : !records.length ? (
          <EmptyState icon="trash" title="Trash is empty" description="Items you move to trash appear here until you restore or permanently delete them." action={<Button onClick={() => window.location.assign('/drive')}>Back to My Drive</Button>} />
        ) : (
          <div className="divide-y divide-border/60">
            {records.map((record) => (
              <TrashRow
                key={record.id}
                record={record}
                checked={selected.has(record.id)}
                onToggle={() => toggle(record.id)}
                onRestore={() => void restore([record.id])}
                onDelete={() => setConfirmIds([record.id])}
                busy={busy}
              />
            ))}
          </div>
        )}
      </div>

      <AlertDialog open={Boolean(confirmIds)} onOpenChange={(open) => !open && setConfirmIds(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {confirmIds?.length === 1 ? 'this item' : `${confirmIds?.length ?? 0} items`} forever?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the objects from their storage buckets. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="flex items-start gap-2 rounded-xl bg-destructive/8 p-3 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            Folder deletion can take a moment and may require more than one pass for folders over 10,000 objects.
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); if (confirmIds) void purge(confirmIds); }}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Delete forever
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

function TrashRow({
  record,
  checked,
  onToggle,
  onRestore,
  onDelete,
  busy,
}: {
  record: TrashRecord;
  checked: boolean;
  onToggle: () => void;
  onRestore: () => void;
  onDelete: () => void;
  busy: boolean;
}) {
  return (
    <div className="group flex flex-wrap items-center gap-3 px-3 py-3 hover:bg-hover sm:grid sm:grid-cols-[32px_minmax(0,1fr)_180px_130px_auto] sm:px-4">
      <Checkbox checked={checked} onCheckedChange={onToggle} aria-label={`Select ${record.name}`} />
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {record.kind === 'folder' ? (
          <FolderGlyph className="h-7 w-8" muted />
        ) : (
          <FileTypeIcon name={record.name} className="h-8 w-8" />
        )}
        <div className="min-w-0">
          <div className="truncate text-sm">{record.name}</div>
          <div className="truncate text-xs text-muted-foreground sm:hidden">{record.parent ? `/${record.parent}` : 'My Drive'}</div>
        </div>
      </div>
      <div className="hidden min-w-0 sm:block">
        <Link href={folderHref(record.parent)} className="truncate text-xs text-muted-foreground hover:text-primary hover:underline">
          {record.parent ? `/${record.parent}` : 'My Drive'}
        </Link>
      </div>
      <div className="hidden text-xs text-muted-foreground sm:block">
        {record.kind === 'folder' ? 'Folder · size on delete' : record.size != null ? formatBytes(record.size) : 'Unknown size'}
        <div>{formatDate(record.deletedAt)}</div>
      </div>
      <div className="ml-auto flex items-center gap-1">
        <Button variant="ghost" size="sm" disabled={busy} onClick={onRestore}>
          <RotateCcw className="h-3.5 w-3.5" /> Restore
        </Button>
        <Button variant="ghost" size="icon-sm" className="text-destructive" aria-label={`Delete ${record.name} forever`} disabled={busy} onClick={onDelete}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
