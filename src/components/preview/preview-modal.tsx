'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileQuestion,
  Info,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import { fileCategoryOf, formatBytes } from '@/lib/utils';
import type { DriveEntry } from '@/types/drive';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ProviderBadge } from '@/components/drive/provider-badge';
import { useUiStore } from '@/stores/view';
import { DocxViewer } from './docx-viewer';

function contentUrl(
  entry: Extract<DriveEntry, { kind: 'file' }>,
  variant?: 'thumb' | 'preview',
): string {
  const params = new URLSearchParams({ providerId: entry.providerId, key: entry.key });
  if (variant) params.set('variant', variant);
  return `/api/files/content?${params.toString()}`;
}

function downloadUrl(entry: Extract<DriveEntry, { kind: 'file' }>): string {
  return `/api/files/download?providerId=${encodeURIComponent(entry.providerId)}&key=${encodeURIComponent(entry.key)}`;
}

function ImageViewer({ entry }: { entry: Extract<DriveEntry, { kind: 'file' }> }) {
  const [scale, setScale] = useState(1);
  const [rotate, setRotate] = useState(0);
  if (entry.size > 25 * 1024 * 1024) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <FileQuestion className="h-10 w-10 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">This image is larger than 25 MB. Download it to view it.</p>
        <a href={downloadUrl(entry)} className="text-sm font-medium text-primary hover:underline">
          Download image
        </a>
      </div>
    );
  }
  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex flex-1 items-center justify-center overflow-auto p-4">
        <img
          src={contentUrl(entry, 'preview')}
          alt={entry.name}
          className="max-h-full max-w-full object-contain transition-transform"
          style={{ transform: `scale(${scale}) rotate(${rotate}deg)` }}
          onWheel={(event) => {
            if (!event.ctrlKey && !event.metaKey) return;
            event.preventDefault();
            setScale((value) => Math.min(4, Math.max(0.25, value - event.deltaY * 0.002)));
          }}
        />
      </div>
      <div className="flex items-center justify-center gap-1 border-t border-border bg-background/90 p-2">
        <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => setScale((value) => Math.max(0.25, value - 0.25))}>
          <Minus className="h-4 w-4" />
        </Button>
        <span className="w-14 text-center text-xs text-muted-foreground">{Math.round(scale * 100)}%</span>
        <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => setScale((value) => Math.min(4, value + 0.25))}>
          <Plus className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Reset zoom" onClick={() => { setScale(1); setRotate(0); }}>
          <RotateCcw className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setRotate((value) => value + 90)}>
          Rotate 90°
        </Button>
      </div>
    </div>
  );
}

function PdfViewer({ entry }: { entry: Extract<DriveEntry, { kind: 'file' }> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<{ numPages: number; page: number } | null>(null);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1.1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
        const doc = await pdfjs.getDocument({ url: contentUrl(entry), withCredentials: true }).promise;
        if (cancelled) return;
        setPdf({ numPages: doc.numPages, page: 1 });
        setPage(1);
        setLoading(false);
      } catch {
        if (!cancelled) {
          setError('The PDF could not be rendered.');
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [entry]);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        const doc = await pdfjs.getDocument({ url: contentUrl(entry), withCredentials: true }).promise;
        const pageProxy = await doc.getPage(page);
        if (cancelled) return;
        const viewport = pageProxy.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const context = canvas.getContext('2d');
        if (!context) return;
        renderTask = pageProxy.render({ canvasContext: context, viewport });
        await renderTask.promise;
      } catch {
        if (!cancelled) setError('The PDF could not be rendered.');
      }
    })();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [entry, page, pdf, scale]);

  if (loading) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading PDF…</div>;
  if (error) {
    return (
      <div className="flex flex-col items-center gap-3">
        <FileQuestion className="h-10 w-10 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">{error}</p>
        <a href={downloadUrl(entry)} className="text-sm font-medium text-primary hover:underline">Download PDF</a>
      </div>
    );
  }
  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex-1 overflow-auto bg-[#525659] p-3">
        <canvas ref={canvasRef} className="mx-auto max-w-full bg-white shadow-float" />
      </div>
      <div className="flex items-center justify-center gap-2 border-t border-border bg-background p-2">
        <Button variant="ghost" size="icon" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="text-xs text-muted-foreground">Page {page} of {pdf?.numPages ?? 0}</span>
        <Button variant="ghost" size="icon" disabled={page >= (pdf?.numPages ?? 1)} onClick={() => setPage((value) => value + 1)} aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={() => setScale((value) => Math.max(0.5, value - 0.2))} aria-label="Zoom out">
          <Minus className="h-4 w-4" />
        </Button>
        <span className="w-12 text-center text-xs text-muted-foreground">{Math.round(scale * 100)}%</span>
        <Button variant="ghost" size="icon" onClick={() => setScale((value) => Math.min(3, value + 0.2))} aria-label="Zoom in">
          <Plus className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function TextViewer({ entry }: { entry: Extract<DriveEntry, { kind: 'file' }> }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (entry.size > 2 * 1024 * 1024) return;
    void fetch(contentUrl(entry), { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Text preview failed.');
        return response.text();
      })
      .then((value) => {
        if (!cancelled) setText(value);
      })
      .catch(() => {
        if (!cancelled) setError('This file could not be loaded as text.');
      });
    return () => {
      cancelled = true;
    };
  }, [entry]);
  if (entry.size > 2 * 1024 * 1024) {
    return <p className="text-sm text-muted-foreground">Text preview is limited to 2 MB. Download the file to read it.</p>;
  }
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (text === null) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading text…</div>;
  return <pre className="h-full w-full overflow-auto whitespace-pre-wrap break-words rounded-xl bg-surface-alt p-4 font-mono text-xs leading-5">{text}</pre>;
}

function PreviewBody({ entry }: { entry: DriveEntry }) {
  if (entry.kind !== 'file') {
    return <p className="text-sm text-muted-foreground">Preview is available for files.</p>;
  }
  const category = fileCategoryOf(entry.name, entry.contentType);
  if (category === 'image') return <ImageViewer entry={entry} />;
  if (category === 'pdf') return <PdfViewer entry={entry} />;
  if (category === 'docx') {
    return <DocxViewer src={contentUrl(entry)} size={entry.size} downloadHref={downloadUrl(entry)} />;
  }
  if (category === 'video') {
    return <video src={contentUrl(entry)} controls className="max-h-full max-w-full rounded-xl bg-black" preload="metadata" />;
  }
  if (category === 'audio') {
    return (
      <div className="w-full max-w-lg rounded-2xl border border-border bg-background p-6">
        <p className="mb-4 text-sm font-medium">{entry.name}</p>
        <audio src={contentUrl(entry)} controls className="w-full" preload="metadata" />
      </div>
    );
  }
  if (category === 'text') return <TextViewer entry={entry} />;
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <FileQuestion className="h-10 w-10 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">Preview is not available for this file type.</p>
      <a href={downloadUrl(entry)} className="text-sm font-medium text-primary hover:underline">Download file</a>
    </div>
  );
}

export function PreviewModal({
  onShare,
  onInfo,
}: {
  onShare: (entries: DriveEntry[]) => void;
  onInfo: (entry: DriveEntry) => void;
}) {
  const entries = useUiStore((state) => state.previewEntries);
  const index = useUiStore((state) => state.previewIndex);
  const close = useUiStore((state) => state.closePreview);
  const setIndex = useUiStore((state) => state.setPreviewIndex);
  const entry = entries[index];
  const open = entries.length > 0;

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'ArrowRight' && index < entries.length - 1) setIndex(index + 1);
      if (event.key === 'ArrowLeft' && index > 0) setIndex(index - 1);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [close, entries.length, index, open, setIndex]);

  if (!entry) return null;
  return (
    <Dialog open={open} onOpenChange={(value) => !value && close()}>
      <DialogContent hideClose className="flex h-[100dvh] max-h-none w-screen max-w-none flex-col gap-0 rounded-none border-0 bg-background p-0">
        <DialogTitle className="sr-only">Preview {entry.name}</DialogTitle>
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-3 sm:px-4">
          <Button variant="ghost" size="icon" onClick={close} aria-label="Close preview">
            <X className="h-5 w-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{entry.name}</div>
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              {entry.kind === 'file' ? <ProviderBadge type={entry.providerType} name={entry.providerName} /> : null}
              <span>{entry.kind === 'file' ? formatBytes(entry.size) : ''}</span>
              <span>{entries.length > 1 ? `${index + 1} of ${entries.length}` : ''}</span>
            </div>
          </div>
          {entry.kind === 'file' && (
            <>
              <Button variant="ghost" size="icon" aria-label="Download" asChild>
                <a href={downloadUrl(entry)}>
                  <Download className="h-4 w-4" />
                </a>
              </Button>
              <Button variant="ghost" size="icon" aria-label="Share" onClick={() => onShare([entry])}>
                <Share2 className="h-4 w-4" />
              </Button>
            </>
          )}
          <Button variant="ghost" size="icon" aria-label="Details" onClick={() => onInfo(entry)}>
            <Info className="h-4 w-4" />
          </Button>
        </header>
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-2 sm:p-6">
          {index > 0 && (
            <Button variant="outline" size="icon" className="absolute left-3 top-1/2 z-10 -translate-y-1/2 rounded-full bg-background/90" onClick={() => setIndex(index - 1)} aria-label="Previous file">
              <ChevronLeft className="h-5 w-5" />
            </Button>
          )}
          <PreviewBody entry={entry} />
          {index < entries.length - 1 && (
            <Button variant="outline" size="icon" className="absolute right-3 top-1/2 z-10 -translate-y-1/2 rounded-full bg-background/90" onClick={() => setIndex(index + 1)} aria-label="Next file">
              <ChevronRight className="h-5 w-5" />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { contentUrl, downloadUrl };
