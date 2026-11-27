'use client';

import { useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  FolderInput,
  Info,
  MoreVertical,
  Pencil,
  Share2,
  Star,
  StarOff,
  Trash2,
} from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn, extensionOf, formatBytes, formatRelative } from '@/lib/utils';
import type { DriveEntry, FileEntry } from '@/types/drive';
import { FileTypeIcon, FolderGlyph } from './file-icon';
import { ProviderBadge, ProviderDots } from './provider-badge';

export type EntryActions = {
  onOpen: (entry: DriveEntry) => void;
  onDownload: (entries: DriveEntry[]) => void;
  onShare: (entries: DriveEntry[]) => void;
  onMove: (entries: DriveEntry[]) => void;
  onRename: (entry: DriveEntry) => void;
  onTrash: (entries: DriveEntry[]) => void;
  onInfo: (entry: DriveEntry) => void;
  onStar: (entry: DriveEntry) => void;
  isStarred: (entry: DriveEntry) => boolean;
};

const RASTER = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp']);

function Thumbnail({ entry }: { entry: FileEntry }) {
  const [failed, setFailed] = useState(false);
  const image = RASTER.has(extensionOf(entry.name)) && entry.size < 10 * 1024 * 1024;
  if (!image || failed) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <FileTypeIcon name={entry.name} contentType={entry.contentType} className="h-12 w-12 [&_svg]:h-6 [&_svg]:w-6" />
      </div>
    );
  }
  return (
    <img
      src={`/api/files/content?providerId=${encodeURIComponent(entry.providerId)}&key=${encodeURIComponent(entry.key)}&variant=thumb`}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover"
    />
  );
}

function EntryMenuContent({
  entry,
  selected,
  actions,
}: {
  entry: DriveEntry;
  selected: DriveEntry[];
  actions: EntryActions;
}) {
  const bulk = selected.length > 1;
  const starred = actions.isStarred(entry);
  return (
    <>
      <ContextMenuItem onSelect={() => actions.onOpen(entry)}>
        <ExternalLink /> {entry.kind === 'folder' ? 'Open folder' : 'Preview'}
      </ContextMenuItem>
      {entry.kind === 'file' && !bulk && (
        <ContextMenuItem onSelect={() => actions.onDownload([entry])}>
          <Download /> Download
        </ContextMenuItem>
      )}
      <ContextMenuItem onSelect={() => actions.onShare(selected)}>
        <Share2 /> Share{bulk ? ` ${selected.length} items` : entry.kind === 'folder' ? ' folder' : ''}
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => actions.onMove(selected)}>
        <FolderInput /> Move to
      </ContextMenuItem>
      {!bulk && (
        <ContextMenuItem onSelect={() => actions.onRename(entry)}>
          <Pencil /> Rename
        </ContextMenuItem>
      )}
      {!bulk && (
        <ContextMenuItem onSelect={() => actions.onStar(entry)}>
          {starred ? <StarOff /> : <Star />} {starred ? 'Remove from starred' : 'Add to starred'}
        </ContextMenuItem>
      )}
      {!bulk && (
        <ContextMenuItem onSelect={() => actions.onInfo(entry)}>
          <Info /> File information
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem destructive onSelect={() => actions.onTrash(selected)}>
        <Trash2 /> Move to trash
      </ContextMenuItem>
    </>
  );
}

function EntryOverflow({
  entry,
  selected,
  actions,
}: {
  entry: DriveEntry;
  selected: DriveEntry[];
  actions: EntryActions;
}) {
  const bulk = selected.length > 1;
  const starred = actions.isStarred(entry);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${entry.name}`}
          className="rounded-full p-1.5 text-muted-foreground opacity-0 transition-opacity hover:bg-hover focus:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100"
          onClick={(event) => event.stopPropagation()}
        >
          <MoreVertical className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => actions.onOpen(entry)}>
          <ExternalLink className="h-4 w-4" /> {entry.kind === 'folder' ? 'Open' : 'Preview'}
        </DropdownMenuItem>
        {entry.kind === 'file' && (
          <DropdownMenuItem onSelect={() => actions.onDownload([entry])}>
            <Download className="h-4 w-4" /> Download
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => actions.onShare(selected)}>
          <Share2 className="h-4 w-4" /> Share{bulk ? ` ${selected.length} items` : entry.kind === 'folder' ? ' folder' : ''}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => actions.onMove(selected)}>
          <FolderInput className="h-4 w-4" /> Move to
        </DropdownMenuItem>
        {!bulk && (
          <DropdownMenuItem onSelect={() => actions.onRename(entry)}>
            <Pencil className="h-4 w-4" /> Rename
          </DropdownMenuItem>
        )}
        {!bulk && (
          <DropdownMenuItem onSelect={() => actions.onStar(entry)}>
            {starred ? <StarOff className="h-4 w-4" /> : <Star className="h-4 w-4" />} {starred ? 'Unstar' : 'Star'}
          </DropdownMenuItem>
        )}
        {!bulk && (
          <DropdownMenuItem onSelect={() => actions.onInfo(entry)}>
            <Info className="h-4 w-4" /> Details
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => actions.onTrash(selected)}>
          <Trash2 className="h-4 w-4" /> Move to trash
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type EntryProps = {
  entry: DriveEntry;
  selected: boolean;
  selection: DriveEntry[];
  actions: EntryActions;
  onSelect: (entry: DriveEntry, event: React.MouseEvent | React.KeyboardEvent) => void;
  onContextOpen: (entry: DriveEntry) => void;
  onDropFiles?: (entry: Extract<DriveEntry, { kind: 'folder' }>, files: File[]) => void;
};

export function EntryCard({ entry, selected, selection, actions, onSelect, onContextOpen, onDropFiles }: EntryProps) {
  const [dragOver, setDragOver] = useState(false);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild onContextMenu={() => onContextOpen(entry)}>
        <div
          role="button"
          tabIndex={0}
          data-testid="drive-entry"
          className={cn(
            'drive-card group relative flex cursor-default select-none flex-col rounded-2xl border border-transparent p-2 transition-[background-color,border-color,box-shadow] duration-150',
            selected ? 'bg-selected' : 'hover:bg-hover',
            dragOver && 'border-primary bg-accent',
          )}
          onClick={(event) => onSelect(entry, event)}
          onDoubleClick={() => actions.onOpen(entry)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') actions.onOpen(entry);
            if (event.key === ' ') {
              event.preventDefault();
              onSelect(entry, event);
            }
          }}
          onDragOver={(event) => {
            if (entry.kind === 'folder' && event.dataTransfer.types.includes('Files')) {
              event.preventDefault();
              setDragOver(true);
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            if (entry.kind !== 'folder' || !onDropFiles) return;
            event.preventDefault();
            event.stopPropagation();
            setDragOver(false);
            const files = [...event.dataTransfer.files];
            if (files.length) onDropFiles(entry, files);
          }}
        >
          <div className="absolute left-3 top-3 z-10">
            <Checkbox
              checked={selected}
              aria-label={`Select ${entry.name}`}
              className={cn('bg-background transition-opacity', !selected && 'opacity-0 group-hover:opacity-100')}
              onClick={(event) => event.stopPropagation()}
              onCheckedChange={() => onSelect(entry, { preventDefault() {}, stopPropagation() {} } as React.MouseEvent)}
            />
          </div>

          {entry.kind === 'folder' ? (
            <div className="flex flex-1 flex-col items-center justify-center px-2 pb-3 pt-3">
              <FolderGlyph className={cn('h-12 w-14 drop-shadow-sm transition-transform duration-150', dragOver && 'scale-105')} />
              <div className="mt-3 flex w-full min-w-0 flex-col items-center gap-1.5 text-center">
                <span className="line-clamp-2 w-full text-[13px] font-medium leading-4">{entry.name}</span>
                {entry.providerIds.length > 1 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-alt px-2 py-0.5 text-[11px] text-muted-foreground">
                    <ProviderDots types={entry.providerTypes} names={entry.providerNames} />
                    {entry.providerIds.length} providers
                  </span>
                ) : (
                  <ProviderBadge type={entry.providerTypes[0]} name={entry.providerNames[0]} className="max-w-full" />
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="min-h-0 flex-1 overflow-hidden rounded-xl bg-surface-alt">
                <Thumbnail entry={entry} />
              </div>
              <div className="flex min-w-0 flex-1 flex-col px-1 pt-2">
                <div className="flex items-start gap-1">
                  <span className="line-clamp-2 flex-1 text-[13px] font-medium leading-4">{entry.name}</span>
                  <EntryOverflow entry={entry} selected={selection} actions={actions} />
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate">{formatRelative(entry.lastModified)}</span>
                  <span>{formatBytes(entry.size)}</span>
                </div>
                <ProviderBadge type={entry.providerType} name={entry.providerName} className="mt-1.5 w-fit max-w-full" />
              </div>
            </>
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        <EntryMenuContent entry={entry} selected={selection} actions={actions} />
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function EntryRow({ entry, selected, selection, actions, onSelect, onContextOpen }: EntryProps) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild onContextMenu={() => onContextOpen(entry)}>
        <div
          role="row"
          tabIndex={0}
          aria-selected={selected}
          data-testid="drive-entry"
          className={cn(
            'group grid h-12 cursor-default select-none grid-cols-[32px_minmax(0,1fr)_110px_auto] items-center gap-2 border-b border-border/60 px-2 text-sm transition-colors sm:grid-cols-[32px_minmax(0,1fr)_120px_90px_120px_32px] lg:grid-cols-[32px_minmax(0,1fr)_140px_140px_100px_140px_32px]',
            selected ? 'bg-selected' : 'hover:bg-hover',
          )}
          onClick={(event) => onSelect(entry, event)}
          onDoubleClick={() => actions.onOpen(entry)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') actions.onOpen(entry);
            if (event.key === ' ') {
              event.preventDefault();
              onSelect(entry, event);
            }
          }}
        >
          <Checkbox
            checked={selected}
            aria-label={`Select ${entry.name}`}
            className={cn(!selected && 'opacity-0 group-hover:opacity-100')}
            onClick={(event) => event.stopPropagation()}
            onCheckedChange={() => onSelect(entry, { preventDefault() {}, stopPropagation() {} } as React.MouseEvent)}
          />
          <div className="flex min-w-0 items-center gap-3">
            {entry.kind === 'folder' ? <FolderGlyph className="h-5 w-6" /> : <FileTypeIcon name={entry.name} className="h-7 w-7 [&_svg]:h-4 [&_svg]:w-4" />}
            <span className={cn('truncate', entry.kind === 'folder' && 'font-medium')}>{entry.name}</span>
          </div>
          <span className="hidden text-xs text-muted-foreground sm:block">me</span>
          <span className="hidden text-xs text-muted-foreground sm:block">{formatRelative(entry.lastModified)}</span>
          <span className="hidden text-xs text-muted-foreground lg:block">
            {entry.kind === 'file' ? formatBytes(entry.size) : '—'}
          </span>
          <span className="hidden min-w-0 sm:block">
            {entry.kind === 'folder' ? (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ProviderDots types={entry.providerTypes} names={entry.providerNames} />
                {entry.providerIds.length > 1 ? `${entry.providerIds.length}` : entry.providerNames[0]}
              </span>
            ) : (
              <ProviderBadge type={entry.providerType} name={entry.providerName} />
            )}
          </span>
          <EntryOverflow entry={entry} selected={selection} actions={actions} />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        <EntryMenuContent entry={entry} selected={selection} actions={actions} />
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function EntryGrid({
  entries,
  selected,
  actions,
  onSelect,
  onContextOpen,
  onDropFiles,
}: {
  entries: DriveEntry[];
  selected: Map<string, DriveEntry>;
  actions: EntryActions;
  onSelect: EntryProps['onSelect'];
  onContextOpen: (entry: DriveEntry) => void;
  onDropFiles?: EntryProps['onDropFiles'];
}) {
  const selection = useMemo(() => [...selected.values()], [selected]);
  return (
    <div className="drive-grid px-3 pb-6 sm:px-4" data-testid="drive-grid">
      {entries.map((entry) => (
        <EntryCard
          key={entry.id}
          entry={entry}
          selected={selected.has(entry.id)}
          selection={selection}
          actions={actions}
          onSelect={onSelect}
          onContextOpen={onContextOpen}
          onDropFiles={onDropFiles}
        />
      ))}
    </div>
  );
}

export function EntryList({
  entries,
  selected,
  actions,
  onSelect,
  onContextOpen,
}: {
  entries: DriveEntry[];
  selected: Map<string, DriveEntry>;
  actions: EntryActions;
  onSelect: EntryProps['onSelect'];
  onContextOpen: (entry: DriveEntry) => void;
}) {
  const selection = useMemo(() => [...selected.values()], [selected]);
  return (
    <div className="px-2 pb-6 sm:px-4" data-testid="drive-list" role="table">
      <div className="grid h-10 grid-cols-[32px_minmax(0,1fr)_110px_auto] items-center gap-2 border-b border-border/60 px-2 text-xs font-medium text-muted-foreground sm:grid-cols-[32px_minmax(0,1fr)_120px_90px_120px_32px] lg:grid-cols-[32px_minmax(0,1fr)_140px_140px_100px_140px_32px]">
        <span />
        <span>Name</span>
        <span className="hidden sm:block">Owner</span>
        <span className="hidden sm:block">Last modified</span>
        <span className="hidden lg:block">Size</span>
        <span className="hidden sm:block">Provider</span>
        <span />
      </div>
      {entries.map((entry) => (
        <EntryRow
          key={entry.id}
          entry={entry}
          selected={selected.has(entry.id)}
          selection={selection}
          actions={actions}
          onSelect={onSelect}
          onContextOpen={onContextOpen}
        />
      ))}
    </div>
  );
}
