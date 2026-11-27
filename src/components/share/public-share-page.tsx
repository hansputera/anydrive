'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  Copy,
  Download,
  FileQuestion,
  Globe2,
  Loader2,
  Lock,
  LogIn,
  Shield,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { uploadFile } from '@/lib/upload/client';
import { toast } from 'sonner';
import { cn, fileCategoryOf, formatBytes, formatDate, formatRelative } from '@/lib/utils';
import type { DriveEntry, FileEntry, PublicShareView } from '@/types/drive';
import { AnyDriveMark } from '@/components/brand/logo';
import { SiteFooter } from '@/components/layout/site-footer';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { FileTypeIcon, FolderGlyph } from '@/components/drive/file-icon';
import { DocxViewer } from '@/components/preview/docx-viewer';
import { ProviderBadge } from '@/components/drive/provider-badge';
import { Progress } from '@/components/ui/progress';

type ShareResponse =
  | { requiresAuth: true; share: PublicShareView }
  | { share: PublicShareView; file: FileEntry; canUpload: false; uploadUnavailableReason: string }
  | {
      share: PublicShareView;
      path: string;
      segments: string[];
      entries: DriveEntry[];
      nextCursor: string | null;
      providerErrors: { providerName: string; message: string }[];
      canUpload: boolean;
      uploadUnavailableReason: string | null;
    };

async function readResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

type ShareError = { code: string | null; message: string | null; signedInAs: string | null };

function shareError(body: unknown): ShareError {
  const result: ShareError = { code: null, message: null, signedInAs: null };
  if (!body || typeof body !== 'object' || !('error' in body)) return result;
  const error = body.error;
  if (!error || typeof error !== 'object') return result;
  if ('code' in error && typeof error.code === 'string') result.code = error.code;
  if ('message' in error && typeof error.message === 'string') result.message = error.message;
  if (
    'details' in error &&
    error.details &&
    typeof error.details === 'object' &&
    'signedInAs' in error.details &&
    typeof error.details.signedInAs === 'string'
  ) {
    result.signedInAs = error.details.signedInAs;
  }
  return result;
}

export function PublicSharePage({ token }: { token: string }) {
  const [data, setData] = useState<ShareResponse | null>(null);
  const [path, setPath] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedInAs, setSignedInAs] = useState<string | null>(null);
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [preview, setPreview] = useState<FileEntry | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const loadPath = useCallback(
    async (nextPath: string, cursor?: string) => {
      if (!cursor) {
        setLoading(true);
        setError(null);
      } else {
        setLoadingMore(true);
      }
      try {
        const query = new URLSearchParams();
        if (nextPath) query.set('path', nextPath);
        if (cursor) query.set('cursor', cursor);
        if (!cursor) query.set('refresh', '1');
        const response = await fetch(`/api/share/${encodeURIComponent(token)}?${query.toString()}`, {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const body = (await readResponse(response)) as ShareResponse | { error?: { message?: string } } | null;
        if (!response.ok) {
          const info = shareError(body);
          if (info.code === 'SHARE_SIGN_IN_REQUIRED') setRequiresAuth(true);
          setSignedInAs(info.signedInAs);
          throw new Error(info.message ?? `Request failed (${response.status}).`);
        }
        if (body && typeof body === 'object' && 'requiresAuth' in body) {
          setRequiresAuth(true);
          setData(body);
          return;
        }
        setRequiresAuth(false);
        setSignedInAs(null);
        if (cursor && data && 'entries' in data && body && 'entries' in body) {
          setData({ ...body, entries: [...data.entries, ...body.entries] });
        } else {
          setData(body as ShareResponse);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'This share could not be loaded.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [data, token],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get('path') ?? '';
    setPath(initial);
    void loadPath(initial);
    // The token is fixed for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, reloadKey]);

  function navigate(nextPath: string) {
    setPath(nextPath);
    const nextUrl = `/s/${token}${nextPath ? `?path=${encodeURIComponent(nextPath)}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
    void loadPath(nextPath);
  }

  function refresh() {
    setReloadKey((value) => value + 1);
  }

  const share = data && 'share' in data ? data.share : null;
  const canUploadShared = Boolean(share?.kind === 'folder' && data && 'canUpload' in data && data.canUpload);
  const signInHref = `/login?next=${encodeURIComponent(`/s/${token}${path ? `?path=${encodeURIComponent(path)}` : ''}`)}`;

  async function switchAccount() {
    try {
      const [{ signOut }, { getFirebaseAuth }] = await Promise.all([
        import('firebase/auth'),
        import('@/lib/firebase/client'),
      ]);
      await signOut(getFirebaseAuth());
    } catch {
      // The app session still needs clearing when the Firebase client is unavailable.
    }
    await fetch('/api/auth/session', { method: 'DELETE' }).catch(() => undefined);
    window.location.assign(signInHref);
  }

  return (
    <main className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border/60 bg-surface/95 px-4 backdrop-blur">
        <Link href="/" className="flex items-center gap-2.5">
          <AnyDriveMark size={28} />
          <span className="hidden text-xl font-normal tracking-tight sm:inline">AnyDrive</span>
        </Link>
        <span className="ml-auto text-xs text-muted-foreground">Shared link</span>
      </header>

      <div className="mx-auto max-w-4xl p-4 sm:p-8">
        {loading ? (
          <div className="flex min-h-[50dvh] items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Opening shared item…
          </div>
        ) : requiresAuth ? (
          <div className="mx-auto max-w-md rounded-2xl border border-border bg-background p-8 text-center shadow-card">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent">
              <Lock className="h-6 w-6 text-primary" />
            </div>
            <h1 className="mt-4 text-xl font-medium">{share?.name ?? 'Shared item'}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This item is shared with specific people. Sign in with the email address that was invited.
            </p>
            {share?.ownerName && <p className="mt-2 text-xs text-muted-foreground">Shared by {share.ownerName}</p>}
            <Button asChild className="mt-5">
              <a href={signInHref}><LogIn className="h-4 w-4" /> Sign in to open</a>
            </Button>
          </div>
        ) : error ? (
          <div className="mx-auto max-w-md rounded-2xl border border-destructive/25 bg-background p-8 text-center shadow-card">
            <Shield className="mx-auto h-8 w-8 text-destructive" />
            <h1 className="mt-4 text-xl font-medium">Access unavailable</h1>
            <p className="mt-2 text-sm text-muted-foreground">{error}</p>
            {signedInAs && (
              <p className="mt-3 text-xs text-muted-foreground">
                You are signed in as{' '}
                <span className="font-medium text-foreground" translate="no">{signedInAs}</span>.
                Ask the owner to invite this address, or sign in with the email that was invited.
              </p>
            )}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {signedInAs && (
                <Button onClick={() => void switchAccount()}>Use a different account</Button>
              )}
              <Button variant="outline" onClick={refresh}>Try again</Button>
            </div>
          </div>
        ) : share && data ? (
          <>
            <div className="rounded-2xl border border-border bg-background shadow-card">
              <div className="flex flex-wrap items-start gap-4 border-b border-border/60 p-5 sm:p-7">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent">
                  {share.kind === 'folder' ? (
                    <FolderGlyph className="h-9 w-10" />
                  ) : (
                    <FileTypeIcon name={share.name} className="h-10 w-10 [&_svg]:h-5 [&_svg]:w-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="break-words text-2xl font-normal tracking-tight">{share.name}</h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {share.kind === 'folder' ? 'Shared folder' : 'Shared file'} · shared by {share.ownerName}
                    {share.ownerEmail && share.ownerEmail !== share.ownerName ? ` (${share.ownerEmail})` : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5', share.access === 'anyone' ? 'bg-accent text-primary' : 'bg-surface-alt')}>
                      {share.access === 'anyone' ? <Globe2 className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                      {share.access === 'anyone' ? 'Anyone with the link' : 'Invited people only'}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-alt px-2 py-0.5">
                      {canUploadShared ? <Users className="h-3 w-3" /> : <Shield className="h-3 w-3" />}
                      {canUploadShared ? 'Can upload' : 'View only'}
                    </span>
                    <span>{share.expiresAt ? `Expires ${formatDate(share.expiresAt)}` : 'No expiry'}</span>
                  </div>
                </div>
                {share.kind === 'file' && 'file' in data && (
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => void copyText(window.location.href)}>
                      <Copy className="h-4 w-4" /> Copy link
                    </Button>
                    <Button asChild>
                      <a href={publicDownloadUrl(token, data.file)} referrerPolicy="no-referrer"><Download className="h-4 w-4" /> Download</a>
                    </Button>
                  </div>
                )}
              </div>

              {share.kind === 'file' && 'file' in data ? (
                <div className="p-4 sm:p-6">
                  <PublicFileCard token={token} file={data.file} onPreview={() => setPreview(data.file)} />
                </div>
              ) : (
                <SharedFolder
                  token={token}
                  sharePath={share.path}
                  relativePath={path}
                  segments={'segments' in data ? data.segments : []}
                  entries={'entries' in data ? data.entries : []}
                  nextCursor={'nextCursor' in data ? data.nextCursor : null}
                  canUpload={'canUpload' in data && data.canUpload}
                  uploadUnavailableReason={'uploadUnavailableReason' in data ? data.uploadUnavailableReason : null}
                  providerErrors={'providerErrors' in data ? data.providerErrors : []}
                  loadingMore={loadingMore}
                  onNavigate={navigate}
                  onPreview={setPreview}
                  onLoadMore={() => {
                    if ('nextCursor' in data && data.nextCursor) {
                      void loadPath(path, data.nextCursor);
                    }
                  }}
                />
              )}
            </div>

            <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span>Shared with AnyDrive · encrypted links are bearer secrets</span>
              <span>{share.expiresAt ? `Link expires ${formatDate(share.expiresAt)}` : 'This link has no expiry'}</span>
            </footer>
          </>
        ) : null}
      </div>

      <SiteFooter className="border-t border-border/40" />

      {preview && (
        <PublicPreview
          token={token}
          file={preview}
          onClose={() => setPreview(null)}
        />
      )}
    </main>
  );
}

function publicDownloadUrl(token: string, file: FileEntry): string {
  return `/api/share/${encodeURIComponent(token)}/download?providerId=${encodeURIComponent(file.providerId)}&key=${encodeURIComponent(file.key)}`;
}

function publicContentUrl(token: string, file: FileEntry, variant?: 'thumb' | 'preview'): string {
  const params = new URLSearchParams({ providerId: file.providerId, key: file.key });
  if (variant) params.set('variant', variant);
  return `/api/share/${encodeURIComponent(token)}/content?${params.toString()}`;
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success('Link copied');
  } catch {
    window.prompt('Copy this share link:', value);
  }
}

function PublicFileCard({ token, file, onPreview }: { token: string; file: FileEntry; onPreview: () => void }) {
  const category = fileCategoryOf(file.name, file.contentType);
  if (category === 'image') {
    return (
      <button type="button" onClick={onPreview} className="group block w-full overflow-hidden rounded-xl bg-surface-alt text-left">
        <img src={publicContentUrl(token, file, 'preview')} alt={file.name} className="max-h-[60dvh] w-full object-contain" />
        <div className="flex items-center justify-between gap-2 border-t border-border/60 bg-background px-3 py-2 text-xs text-muted-foreground">
          <span>{formatBytes(file.size)}</span>
          <span>Click to enlarge</span>
        </div>
      </button>
    );
  }
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl bg-surface-alt p-10 text-center">
      <FileTypeIcon name={file.name} contentType={file.contentType} className="h-20 w-20 [&_svg]:h-10 [&_svg]:w-10" />
      <div>
        <p className="text-sm font-medium">{file.name}</p>
        <p className="mt-1 text-xs text-muted-foreground">{formatBytes(file.size)} · {category === 'pdf' ? 'PDF document' : category === 'docx' ? 'Word document' : 'File'}</p>
      </div>
      <div className="flex gap-2">
        <Button onClick={onPreview}>Open preview</Button>
        <Button variant="outline" asChild>
          <a href={publicDownloadUrl(token, file)} referrerPolicy="no-referrer"><Download className="h-4 w-4" /> Download</a>
        </Button>
      </div>
    </div>
  );
}

function SharedFolder({
  token,
  sharePath,
  relativePath,
  segments,
  entries,
  nextCursor,
  canUpload,
  uploadUnavailableReason,
  providerErrors,
  loadingMore,
  onNavigate,
  onPreview,
  onLoadMore,
}: {
  token: string;
  sharePath: string;
  relativePath: string;
  segments: string[];
  entries: DriveEntry[];
  nextCursor: string | null;
  canUpload: boolean;
  uploadUnavailableReason: string | null;
  providerErrors: { providerName: string; message: string }[];
  loadingMore: boolean;
  onNavigate: (path: string) => void;
  onPreview: (file: FileEntry) => void;
  onLoadMore: () => void;
}) {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploadError(null);
    setUploading(true);
    try {
      for (const file of [...files]) {
        setProgress(0);
        await uploadFile(file, relativePath, {
          apiBase: `/api/share/${encodeURIComponent(token)}/upload`,
          signal: new AbortController().signal,
          onProgress: setProgress,
        });
      }
      setProgress(100);
      setUploading(false);
      onNavigate(relativePath);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Upload failed.');
    } finally {
      setUploading(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-4 py-3">
        <button type="button" onClick={() => onNavigate('')} className="rounded px-1 text-sm text-muted-foreground hover:text-foreground">
          Shared folder
        </button>
        {segments.map((segment, index) => {
          const partial = `${segments.slice(0, index + 1).join('/')}/`;
          return (
            <span key={partial} className="flex items-center gap-1">
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              <button type="button" onClick={() => onNavigate(partial)} className="rounded px-1 text-sm hover:text-foreground">
                {segment}
              </button>
            </span>
          );
        })}
        <div className="ml-auto flex items-center gap-2">
          {canUpload ? (
            <>
              <input ref={input} type="file" multiple className="hidden" data-testid="shared-upload-input" onChange={(event) => void upload(event.target.files)} />
              <Button size="sm" onClick={() => input.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                {uploading ? `${progress}%` : 'Upload files'}
              </Button>
            </>
          ) : (
            <span className="text-[11px] text-muted-foreground">{uploadUnavailableReason ?? 'View only'}</span>
          )}
        </div>
      </div>

      {uploading && <Progress value={progress} className="h-1 rounded-none" />}

      {providerErrors.length > 0 && (
        <div className="border-b border-warning/20 bg-warning/10 px-4 py-2 text-xs text-warning">
          {providerErrors.map((error) => `${error.providerName}: ${error.message}`).join(' · ')}
        </div>
      )}
      {uploadError && <div className="border-b border-destructive/20 bg-destructive/8 px-4 py-2 text-xs text-destructive">{uploadError}</div>}

      {entries.length === 0 ? (
        <div className="p-10 text-center text-sm text-muted-foreground">This shared folder is empty.</div>
      ) : (
        <div className="divide-y divide-border/50">
          {entries.map((entry) => (
            <div key={entry.id} data-testid="shared-entry" className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                onClick={() =>
                  entry.kind === 'folder'
                    ? onNavigate(entry.path.startsWith(sharePath) ? entry.path.slice(sharePath.length) : entry.path)
                    : onPreview(entry)
                }
              >
                {entry.kind === 'folder' ? <FolderGlyph className="h-7 w-8 shrink-0" /> : <FileTypeIcon name={entry.name} className="h-8 w-8 shrink-0 [&_svg]:h-4 [&_svg]:w-4" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{entry.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    {entry.kind === 'file' ? <>{formatBytes(entry.size)} · {formatRelative(entry.lastModified)}</> : <>{entry.providerIds.length} provider{entry.providerIds.length === 1 ? '' : 's'}</>}
                    {entry.kind === 'file' && <ProviderBadge type={entry.providerType} name={entry.providerName} />}
                  </span>
                </span>
              </button>
              {entry.kind === 'file' && (
                <Button variant="ghost" size="icon-sm" asChild aria-label={`Download ${entry.name}`}>
                  <a href={publicDownloadUrl(token, entry)} referrerPolicy="no-referrer"><Download className="h-3.5 w-3.5" /></a>
                </Button>
              )}
              {entry.kind === 'folder' && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
            </div>
          ))}
        </div>
      )}
      {nextCursor && (
        <div className="border-t border-border/60 p-3 text-center">
          <Button variant="outline" size="sm" onClick={onLoadMore} disabled={loadingMore}>
            {loadingMore ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Load more
          </Button>
        </div>
      )}
    </div>
  );
}

function PublicPreview({ token, file, onClose }: { token: string; file: FileEntry; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const category = fileCategoryOf(file.name, file.contentType);
  const content = publicContentUrl(token, file);

  useEffect(() => {
    if (category !== 'text' || file.size > 2 * 1024 * 1024) return;
    let cancelled = false;
    void fetch(content, { credentials: 'same-origin' })
      .then((response) => {
        if (!response.ok) throw new Error('Could not load this text file.');
        return response.text();
      })
      .then((value) => { if (!cancelled) setText(value); })
      .catch((error: unknown) => { if (!cancelled) setTextError(error instanceof Error ? error.message : 'Preview failed.'); });
    return () => { cancelled = true; };
  }, [category, content, file.size]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent hideClose className="flex h-[100dvh] max-h-none w-screen max-w-none flex-col gap-0 rounded-none border-0 bg-background p-0">
        <DialogTitle className="sr-only">Preview {file.name}</DialogTitle>
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close preview"><X className="h-5 w-5" /></Button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{file.name}</div>
            <div className="text-[11px] text-muted-foreground">{formatBytes(file.size)}</div>
          </div>
          <Button variant="outline" size="sm" asChild>
            <a href={publicDownloadUrl(token, file)} referrerPolicy="no-referrer"><Download className="h-4 w-4" /> Download</a>
          </Button>
        </header>
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
          {category === 'image' ? (
            <img src={publicContentUrl(token, file, 'preview')} alt={file.name} className="max-h-full max-w-full object-contain" />
          ) : category === 'pdf' ? (
            <iframe src={content} title={file.name} className="h-full min-h-[70dvh] w-full rounded-xl border border-border" />
          ) : category === 'docx' ? (
            <DocxViewer src={content} size={file.size} downloadHref={publicDownloadUrl(token, file)} />
          ) : category === 'video' ? (
            <video src={content} controls className="max-h-full max-w-full rounded-xl bg-black" />
          ) : category === 'audio' ? (
            <audio src={content} controls className="w-full max-w-lg" />
          ) : category === 'text' ? (
            file.size > 2 * 1024 * 1024 ? (
              <p className="text-sm text-muted-foreground">Text preview is limited to 2 MB. Download the file to read it.</p>
            ) : textError ? (
              <p className="text-sm text-destructive">{textError}</p>
            ) : text === null ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading text…</div>
            ) : (
              <pre className="h-full w-full overflow-auto whitespace-pre-wrap break-words rounded-xl bg-surface-alt p-4 font-mono text-xs leading-5">{text}</pre>
            )
          ) : (
            <div className="flex flex-col items-center gap-3 text-center">
              <FileQuestion className="h-10 w-10 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Preview is not available for this file type.</p>
              <Button asChild><a href={publicDownloadUrl(token, file)} referrerPolicy="no-referrer">Download file</a></Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
