'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Copy,
  Folder,
  FolderInput,
  Globe2,
  Loader2,
  Lock,
  Mail,
  Plus,
  Shield,
  Trash2,
  Users,
  X,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, postJson, ApiClientError } from '@/lib/api/client';
import { formatDate } from '@/lib/utils';
import type { DriveEntry, ShareRecipient, ShareRole, ShareTargetInput, ShareView } from '@/types/drive';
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
  const [access, setAccess] = useState<'restricted' | 'anyone'>('restricted');
  const [role, setRole] = useState<'viewer' | 'editor'>('viewer');
  const [expiry, setExpiry] = useState('604800');
  const [emailInput, setEmailInput] = useState('');
  const [recipients, setRecipients] = useState<ShareRecipient[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadingShares, setLoadingShares] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<ShareView[]>([]);
  const [revoking, setRevoking] = useState<ShareView | null>(null);
  const queryClient = useQueryClient();
  const selected = useMemo(() => entries ?? [], [entries]);
  const hasFolder = selected.some((entry) => entry.kind === 'folder');
  const visibleShares = useMemo(() => {
    const keys = new Set(
      selected.map((entry) =>
        entry.kind === 'file' ? `file:${entry.providerId}:${entry.key}` : `folder:${entry.path}`,
      ),
    );
    return existing.filter((share) =>
      keys.has(share.kind === 'file' ? `file:${share.providerId}:${share.path}` : `folder:${share.path}`),
    );
  }, [existing, selected]);

  useEffect(() => {
    if (!selected.length) return;
    setAccess('restricted');
    setRole('viewer');
    setExpiry('604800');
    setEmailInput('');
    setRecipients([]);
    setError(null);
    setRevoking(null);
    setLoadingShares(true);
    let cancelled = false;
    void apiFetch<{ shares: ShareView[] }>('/api/shares')
      .then((response) => {
        if (!cancelled) setExisting(response.shares);
      })
      .catch(() => {
        if (!cancelled) setExisting([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingShares(false);
      });
    return () => {
      cancelled = true;
    };
    // The dialog reloads access state whenever a new target is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries]);

  function addEmail() {
    const email = emailInput.trim().toLowerCase();
    if (!email) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (recipients.some((recipient) => recipient.email === email)) {
      setEmailInput('');
      return;
    }
    setRecipients((current) => [...current, { email, role: 'viewer' }]);
    setEmailInput('');
    setError(null);
  }

  function setRecipientRole(email: string, nextRole: ShareRole) {
    setRecipients((current) => current.map((recipient) => (
      recipient.email === email ? { ...recipient, role: nextRole } : recipient
    )));
  }

  async function createShares() {
    if (!selected.length) return;
    if (selected.length > 20) {
      setError('Share up to 20 selected items at once.');
      return;
    }
    if (access === 'restricted' && recipients.length === 0) {
      setError('Add at least one email for a restricted share, or choose Anyone with the link.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const targets: ShareTargetInput[] = selected.map((entry) =>
        entry.kind === 'file'
          ? { kind: 'file', providerId: entry.providerId, key: entry.key, name: entry.name }
          : { kind: 'folder', path: entry.path, name: entry.name },
      );
      const response = await postJson<{ shares: ShareView[] }>('/api/shares', {
        targets,
        access,
        role: hasFolder ? role : 'viewer',
        allowedEmails: access === 'restricted' ? recipients.map((recipient) => recipient.email) : [],
        recipients: access === 'restricted' ? recipients : [],
        expiresInSeconds: expiry === 'never' ? null : Number(expiry),
      });
      setExisting((current) => [...response.shares, ...current]);
      await queryClient.invalidateQueries({ queryKey: ['shares'] });
      toast.success(response.shares.length === 1 ? 'Share link ready' : `${response.shares.length} share links ready`);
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

  async function revoke(share: ShareView) {
    try {
      await apiFetch(`/api/shares/${share.id}`, { method: 'DELETE' });
      setExisting((current) => current.filter((item) => item.id !== share.id));
      setRevoking(null);
      await queryClient.invalidateQueries({ queryKey: ['shares'] });
      toast.success('Sharing stopped');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  function accessLabel(share: ShareView) {
    const count = share.recipients?.length ?? share.allowedEmails.length;
    return share.access === 'anyone' ? 'Anyone with the link' : `${count} invited`;
  }

  function roleLabel(share: ShareView) {
    if (share.kind === 'file') return 'Viewer';
    if (share.access === 'anyone') return share.role === 'editor' ? 'Editor' : 'Viewer';
    const roles = new Set(
      share.recipients?.length
        ? share.recipients.map((recipient) => recipient.role)
        : share.allowedEmails.map(() => share.role),
    );
    return roles.size === 1 ? (roles.has('editor') ? 'Editor' : 'Viewer') : 'Mixed roles';
  }

  return (
    <Dialog open={Boolean(entries)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            Share {selected.length === 1 ? `“${selected[0]?.name}”` : `${selected.length} items`}
          </DialogTitle>
          <DialogDescription>
            Share a file, or a folder that other people can browse. Editors can add files to shared folders.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className={`grid gap-3 ${access === 'anyone' ? 'sm:grid-cols-2' : ''}`}>
            <div className="space-y-1.5">
              <Label>General access</Label>
              <Select value={access} onValueChange={(value) => setAccess(value as 'restricted' | 'anyone')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="restricted">
                    <span className="flex items-center gap-2"><Lock className="h-3.5 w-3.5" /> Restricted</span>
                  </SelectItem>
                  <SelectItem value="anyone">
                    <span className="flex items-center gap-2"><Globe2 className="h-3.5 w-3.5" /> Anyone with the link</span>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            {access === 'anyone' && (
              <div className="space-y-1.5">
                <Label>Permission</Label>
                <Select
                  value={hasFolder ? role : 'viewer'}
                  onValueChange={(value) => setRole(value as 'viewer' | 'editor')}
                  disabled={!hasFolder}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="viewer"><span className="flex items-center gap-2"><Shield className="h-3.5 w-3.5" /> Viewer</span></SelectItem>
                    <SelectItem value="editor"><span className="flex items-center gap-2"><Users className="h-3.5 w-3.5" /> Editor — can upload</span></SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {access === 'restricted' && (
            <div className="space-y-2 rounded-xl border border-border p-3">
              <Label htmlFor="share-email">Invite people by email</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="share-email"
                    value={emailInput}
                    onChange={(event) => setEmailInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ',') {
                        event.preventDefault();
                        addEmail();
                      }
                    }}
                    placeholder="name@example.com"
                    className="pl-9"
                    inputMode="email"
                  />
                </div>
                <Button type="button" variant="outline" size="icon" onClick={addEmail} aria-label="Add email">
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              {recipients.length > 0 && (
                <div className="space-y-1.5">
                  {recipients.map((recipient) => (
                    <div key={recipient.email} className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-alt px-2.5 py-2 text-xs">
                      <span className="min-w-0 flex-1 truncate">{recipient.email}</span>
                      {hasFolder ? (
                        <Select value={recipient.role} onValueChange={(value) => setRecipientRole(recipient.email, value as ShareRole)}>
                          <SelectTrigger className="h-7 w-[120px] text-[11px]" aria-label={`Role for ${recipient.email}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="viewer">Viewer</SelectItem>
                            <SelectItem value="editor">Editor</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">Viewer</span>
                      )}
                      <button
                        type="button"
                        className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                        onClick={() => setRecipients((current) => current.filter((item) => item.email !== recipient.email))}
                        aria-label={`Remove ${recipient.email}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-muted-foreground">
                Only these email addresses can open the link. They must sign in with the matching account. {hasFolder ? 'Set Viewer or Editor per person; files inside remain view-only.' : 'Files are always view-only.'}
              </p>
            </div>
          )}

          <div className="flex items-end gap-3">
            <div className="flex-1 space-y-1.5">
              <Label>Link expires</Label>
              <Select value={expiry} onValueChange={setExpiry}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="3600">In 1 hour</SelectItem>
                  <SelectItem value="86400">In 24 hours</SelectItem>
                  <SelectItem value="604800">In 7 days</SelectItem>
                  <SelectItem value="2592000">In 30 days</SelectItem>
                  <SelectItem value="never">No expiry</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button onClick={() => void createShares()} disabled={busy} className="shrink-0">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
              Create link
            </Button>
          </div>

          {access === 'anyone' && hasFolder && role === 'editor' && (
            <p className="flex items-start gap-2 rounded-lg bg-warning/10 p-3 text-xs text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              Anyone with this link can upload files into the shared folder. Only use this for trusted links.
            </p>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          {visibleShares.length > 0 && (
            <div className="space-y-2 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <Label>Shared links</Label>
                {visibleShares.length > 1 && (
                  <Button variant="ghost" size="sm" onClick={() => void copy(visibleShares.map((share) => share.url).join('\n'))}>
                    <Copy className="h-3.5 w-3.5" /> Copy all
                  </Button>
                )}
              </div>
              {loadingShares ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading existing shares…</div>
              ) : (
                visibleShares.map((share) => (
                  <div key={share.id} className="rounded-xl border border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{share.name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {share.kind === 'folder' ? 'Folder' : 'File'} · {accessLabel(share)} · {roleLabel(share)} · {share.expiresAt ? `Expires ${formatDate(share.expiresAt)}` : 'No expiry'}
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <Button size="sm" onClick={() => void copy(share.url)}>
                          <Copy className="h-3.5 w-3.5" /> Copy link
                        </Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Stop sharing ${share.name}`} onClick={() => setRevoking(share)}>
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </div>
                    <div className="mt-2 truncate rounded-lg bg-surface-alt px-2 py-1.5 text-[11px] text-muted-foreground">{share.url}</div>
                  </div>
                ))
              )}
            </div>
          )}

          {selected.some((entry) => entry.kind === 'folder') && (
            <p className="flex items-start gap-2 rounded-lg bg-surface-alt p-3 text-xs text-muted-foreground">
              <Users className="mt-0.5 h-4 w-4 shrink-0" />
              A folder link lets invited people browse and download its contents. Editors can upload new files; folder delete and rename require the owner.
            </p>
          )}
        </div>

        <AlertDialog open={Boolean(revoking)} onOpenChange={(open) => !open && setRevoking(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Stop sharing “{revoking?.name}”?</AlertDialogTitle>
              <AlertDialogDescription>Existing links stop working immediately. The files stay in the drive.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={(event) => { event.preventDefault(); if (revoking) void revoke(revoking); }}>
                Stop sharing
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

