'use client';

import { CheckCircle2, ChevronUp, CircleAlert, Loader2, RotateCcw, UploadCloud, X } from 'lucide-react';
import { useState } from 'react';
import { cn, formatBytes } from '@/lib/utils';
import type { UploadRow, UploadStatus } from '@/stores/upload';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';

function statusLabel(status: UploadStatus): string {
  switch (status) {
    case 'queued':
      return 'Waiting';
    case 'uploading':
      return 'Uploading';
    case 'completing':
      return 'Finishing';
    case 'done':
      return 'Uploaded';
    case 'canceled':
      return 'Canceled';
    default:
      return 'Failed';
  }
}

export function UploadPanel({
  rows,
  cancel,
  retry,
  clearCompleted,
}: {
  rows: UploadRow[];
  cancel: (id: string) => void;
  retry: (id: string) => void;
  clearCompleted: () => void;
}) {
  const [open, setOpen] = useState(true);
  if (!rows.length) return null;
  const active = rows.filter((row) => ['queued', 'uploading', 'completing'].includes(row.status)).length;
  const failed = rows.filter((row) => row.status === 'error').length;
  const title = active ? `Uploading ${active} item${active === 1 ? '' : 's'}` : failed ? `${failed} upload${failed === 1 ? '' : 's'} failed` : 'Uploads complete';
  return (
    <div className="motion-upload-panel fixed inset-x-2 bottom-2 z-40 rounded-2xl border border-border bg-background shadow-float sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[390px]" data-testid="upload-panel">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setOpen((value) => !value)}>
          {active ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : <CheckCircle2 className="h-4 w-4 text-success" />}
          <span className="truncate text-sm font-medium">{title}</span>
          <ChevronUp className={cn('ml-auto h-4 w-4 text-muted-foreground transition-transform', open ? '' : 'rotate-180')} />
        </button>
        <Button variant="ghost" size="icon-sm" aria-label="Clear completed" onClick={clearCompleted}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      {open && (
        <div className="max-h-64 overflow-y-auto p-2">
          {rows.map((row) => (
            <div key={row.id} className="rounded-xl p-2 hover:bg-hover">
              <div className="flex items-center gap-2">
                <UploadCloud className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-xs font-medium">{row.name}</span>
                    {row.providerName && <span className="shrink-0 text-[10px] text-muted-foreground">{row.providerName}</span>}
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <Progress
                      value={row.progress}
                      className="h-1 flex-1"
                      indicatorClassName={row.status === 'error' ? 'bg-destructive' : row.status === 'done' ? 'bg-success' : undefined}
                    />
                    <span className="w-8 text-right text-[10px] text-muted-foreground">{row.progress}%</span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>{statusLabel(row.status)} · {formatBytes(row.size)}</span>
                    {row.error && <span className="max-w-[60%] truncate text-destructive" title={row.error}>{row.error}</span>}
                  </div>
                </div>
                {row.status === 'error' && (
                  <Button variant="ghost" size="icon-sm" aria-label="Retry upload" onClick={() => retry(row.id)}>
                    <RotateCcw className="h-3.5 w-3.5" />
                  </Button>
                )}
                {['queued', 'uploading', 'completing'].includes(row.status) && (
                  <Button variant="ghost" size="icon-sm" aria-label="Cancel upload" onClick={() => cancel(row.id)}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}
                {row.status === 'error' && <CircleAlert className="h-4 w-4 shrink-0 text-destructive" />}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
