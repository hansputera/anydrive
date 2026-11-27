'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Copy,
  Folder,
  FolderInput,
  Loader2,
  Link2,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { postJson, ApiClientError } from '@/lib/api/client';
import type { DriveEntry, ShareLink } from '@/types/drive';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useFolderChildren } from '@/hooks/use-drive';

function errorMessage(error: unknown): string {
  return error instanceof ApiClientError || error instanceof Error ? error.message : 'Something went wrong.';
}

export function NewFolderDialog({
  open,
  onOpenChange,
  path,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  path: string;
  onCreated?: () => void;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (open) {
      setName('');
      setError(null);
    }
  }, [open]);

  async function create(event?: React.FormEvent) {
    event?.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await postJson('/api/files/folder', { path, name: name.trim() });
      await queryClient.invalidateQueries({ queryKey: ['files'] });
      await queryClient.invalidateQueries({ queryKey: ['folders'] });
      toast.success('Folder created');
      onOpenChange(false);
      onCreated?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New folder</DialogTitle>
          <DialogDescription>Create a folder in the current location.</DialogDescription>
        </DialogHeader>
        <form onSubmit={create} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="folder-name">Folder name</Label>
            <Input
              id="folder-name"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Untitled folder"
              maxLength={255}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RenameDialog({
  entry,
  onOpenChange,
  onRenamed,
}: {
  entry: DriveEntry | null;
  onOpenChange: (open: boolean) => void;
  onRenamed?: (path?: string) => void;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (entry) {
      setName(entry.name);
      setError(null);
    }
  }, [entry]);

  async function rename(event?: React.FormEvent) {
    event?.preventDefault();
    if (!entry || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const response = await postJson<{ path?: string }>('/api/files/rename', {
        ...(entry.kind === 'file'
          ? { providerId: entry.providerId, key: entry.key }
          : { path: entry.path }),
        name: name.trim(),
      });
      await queryClient.invalidateQueries({ queryKey: ['files'] });
      await queryClient.invalidateQueries({ queryKey: ['folders'] });
      await queryClient.invalidateQueries({ queryKey: ['stars'] });
      toast.success('Renamed');
      onOpenChange(false);
      onRenamed?.(response.path);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={Boolean(entry)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename {entry?.kind === 'folder' ? 'folder' : 'file'}</DialogTitle>
          <DialogDescription>Changing a folder name updates every provider that contains it.</DialogDescription>
        </DialogHeader>
        <form onSubmit={rename} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="rename-name">Name</Label>
            <Input id="rename-name" autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={255} />
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim() || name === entry?.name}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Rename
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MoveDialog({
  entries,
  onOpenChange,
  onMoved,
}: {
  entries: DriveEntry[] | null;
  onOpenChange: (open: boolean) => void;
  onMoved?: () => void;
}) {
  const first = entries?.[0];
  const initial = first ? (first.kind === 'folder' ? first.parent : first.parent) : '';
  const [destination, setDestination] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { data, isLoading } = useFolderChildren(destination, Boolean(entries));
  const open = Boolean(entries);

  useEffect(() => {
    if (entries) {
      setDestination(initial ?? '');
      setError(null);
    }
  }, [entries, initial]);

  const crumbs = destination ? destination.replace(/\/$/, '').split('/') : [];
  const folders = useMemo(() => data?.folders ?? [], [data]);
  const sameLocation = entries?.every((entry) => entry.parent === destination) ?? false;

  async function move() {
    if (!entries?.length) return;
    setBusy(true);
    setError(null);
    try {
      for (const entry of entries) {
        await postJson('/api/files/move', {
          ...(entry.kind === 'file'
            ? { providerId: entry.providerId, key: entry.key }
            : { path: entry.path }),
          destinationFolder: destination,
        });
      }
      await queryClient.invalidateQueries({ queryKey: ['files'] });
      await queryClient.invalidateQueries({ queryKey: ['folders'] });
      await queryClient.invalidateQueries({ queryKey: ['stars'] });
      toast.success(`Moved ${entries.length} item${entries.length === 1 ? '' : 's'}`);
      onOpenChange(false);
      onMoved?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Move {entries?.length === 1 ? entries[0].name : `${entries?.length ?? 0} items`}</DialogTitle>
          <DialogDescription>Choose a destination folder. Folders stay merged across providers.</DialogDescription>
        </DialogHeader>
        <div className="rounded-xl border border-border">
          <div className="flex items-center gap-1 overflow-x-auto border-b border-border px-3 py-2 text-sm">
            <button type="button" className="shrink-0 rounded px-1.5 py-1 text-muted-foreground hover:bg-hover" onClick={() => setDestination('')}>
              My Drive
            </button>
            {crumbs.map((crumb, index) => {
              const partial = `${crumbs.slice(0, index + 1).join('/')}/`;
              return (
                <span key={partial} className="flex shrink-0 items-center gap-1">
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  <button type="button" className="rounded px-1.5 py-1 hover:bg-hover" onClick={() => setDestination(partial)}>
                    {crumb}
                  </button>
                </span>
              );
            })}
          </div>
          <div className="max-h-64 min-h-32 overflow-y-auto p-2">
            {isLoading ? (
              <div className="flex h-28 items-center justify-center text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading folders…
              </div>
            ) : folders.length ? (
              folders.map((folder) => (
                <button
                  key={folder.path}
                  type="button"
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-hover"
                  onClick={() => setDestination(folder.path)}
                >
                  <Folder className="h-4 w-4 fill-[var(--folder)] text-[var(--folder)]" />
                  <span className="truncate">{folder.name}</span>
                </button>
              ))
            ) : (
              <div className="flex h-28 flex-col items-center justify-center gap-1 text-sm text-muted-foreground">
                <FolderInput className="h-5 w-5" />
                No subfolders here
              </div>
            )}
          </div>
          <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
            Destination: {destination ? `/My Drive/${destination}` : '/My Drive'}
            {data?.truncated ? ' · Some folders are not shown; navigate or create the destination instead.' : ''}
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={move} disabled={busy || !entries?.length || sameLocation}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Move here
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TrashDialog({
  entries,
  onOpenChange,
  onDone,
}: {
  entries: DriveEntry[] | null;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  async function moveToTrash() {
    if (!entries?.length) return;
    setBusy(true);
    setError(null);
    try {
      await postJson('/api/files/trash', {
        targets: entries.map((entry) =>
          entry.kind === 'file'
            ? { kind: 'file', providerId: entry.providerId, key: entry.key, name: entry.name }
            : { kind: 'folder', path: entry.path, name: entry.name },
        ),
      });
      await queryClient.invalidateQueries({ queryKey: ['files'] });
      await queryClient.invalidateQueries({ queryKey: ['stars'] });
      await queryClient.invalidateQueries({ queryKey: ['trash'] });
      toast.success('Moved to trash', { description: 'Files stay in their bucket until trash is emptied.' });
      onOpenChange(false);
      onDone?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AlertDialog open={Boolean(entries)} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Move {entries?.length === 1 ? `“${entries[0].name}”` : `${entries?.length ?? 0} items`} to trash?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {entries?.some((entry) => entry.kind === 'folder')
              ? 'Folders and their contents are hidden from the drive. Nothing is deleted until you permanently delete it from Trash.'
              : 'The file is hidden from the drive. It stays in its bucket until you permanently delete it from Trash.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={(event) => { event.preventDefault(); void moveToTrash(); }} disabled={busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Move to trash
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ShareDialog({
  entries,
  onOpenChange,
}: {
  entries: DriveEntry[] | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [expiry, setExpiry] = useState('86400');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [links, setLinks] = useState<ShareLink[]>([]);
  const files = (entries ?? []).filter((entry): entry is Extract<DriveEntry, { kind: 'file' }> => entry.kind === 'file');

  useEffect(() => {
    if (entries) {
      setLinks([]);
      setError(null);
    }
  }, [entries]);

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const response = await postJson<{ links: ShareLink[] }>('/api/files/share', {
        files: files.map((file) => ({ providerId: file.providerId, key: file.key })),
        expiresInSeconds: Number(expiry),
      });
      setLinks(response.links);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy the link.');
    }
  }

  return (
    <Dialog open={Boolean(entries)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Share {files.length === 1 ? `“${files[0]?.name}”` : `${files.length} files`}</DialogTitle>
          <DialogDescription>
            Anyone with a link can open the file until it expires. Links are bearer secrets; only share them with people you trust.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1.5">
            <Label>Link expires</Label>
            <Select value={expiry} onValueChange={setExpiry}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="3600">In 1 hour</SelectItem>
                <SelectItem value="86400">In 24 hours</SelectItem>
                <SelectItem value="604800">In 7 days</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={generate} disabled={busy || !files.length}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Generate
          </Button>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {links.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Links</Label>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void copy(links.map((link) => link.url).join('\n'))}
              >
                <Copy className="h-3.5 w-3.5" /> Copy all
              </Button>
            </div>
            <div className="max-h-56 space-y-2 overflow-y-auto">
              {links.map((link) => (
                <div key={link.url} className="rounded-xl border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{link.name}</div>
                      <div className="text-xs text-muted-foreground">{link.providerName}</div>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => void copy(link.url)}>
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </Button>
                  </div>
                  <div className="mt-2 truncate rounded-lg bg-surface-alt px-2 py-1.5 text-[11px] text-muted-foreground">{link.url}</div>
                </div>
              ))}
            </div>
          </div>
        )}
        {entries?.some((entry) => entry.kind === 'folder') && (
          <p className="flex items-start gap-2 rounded-lg bg-surface-alt p-3 text-xs text-muted-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            Folder sharing is not supported. Select individual files to generate links.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

