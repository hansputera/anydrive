'use client';

import {
  ArrowDownAZ,
  ArrowUpAZ,
  Download,
  FolderPlus,
  Grid2X2,
  Info,
  List,
  MoreHorizontal,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { DriveEntry } from '@/types/drive';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn, formatBytes } from '@/lib/utils';
import type { EntryActions } from './entry-views';
import { FolderGlyph } from './file-icon';

export function DriveToolbar({
  title,
  path,
  count,
  hasMore,
  canUpload,
  selected,
  layout,
  sortKey,
  sortDirection,
  onLayout,
  onSort,
  onSelectAll,
  onClear,
  onNewFolder,
  onToggleInfo,
  actions,
}: {
  title: string;
  path: string;
  count: number;
  hasMore: boolean;
  canUpload: boolean;
  selected: Map<string, DriveEntry>;
  layout: 'grid' | 'list';
  sortKey: 'name' | 'modified' | 'size';
  sortDirection: 'asc' | 'desc';
  onLayout: () => void;
  onSort: (key: 'name' | 'modified' | 'size', direction?: 'asc' | 'desc') => void;
  onSelectAll: () => void;
  onClear: () => void;
  onNewFolder: () => void;
  onToggleInfo: () => void;
  actions: EntryActions;
}) {
  const entries = [...selected.values()];
  const files = entries.filter((entry) => entry.kind === 'file');
  const knownSize = entries.reduce((sum, entry) => sum + (entry.kind === 'file' ? entry.size : 0), 0);
  const selectionMode = entries.length > 0;

  return (
    <div className={cn('flex min-h-16 flex-wrap items-center gap-2 border-b border-border/60 px-3 py-2 sm:px-4', selectionMode && 'motion-toolbar-selection')} data-testid="drive-toolbar">
      {selectionMode ? (
        <>
          <Button variant="ghost" size="icon" onClick={onClear} aria-label="Clear selection">
            <X className="h-5 w-5" />
          </Button>
          <div className="mr-auto min-w-0">
            <div className="truncate text-lg font-medium">{entries.length} selected</div>
            <div className="text-xs text-muted-foreground">{formatBytes(knownSize)}</div>
          </div>
          <Button variant="ghost" size="sm" onClick={onSelectAll}>
            Select all
          </Button>
          <Button variant="ghost" size="icon" aria-label="Download selected" disabled={!files.length} onClick={() => actions.onDownload(files)}>
            <Download className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Share selected" disabled={!entries.length} onClick={() => actions.onShare(entries)}>
            <Share2 className="h-4 w-4" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="More bulk actions">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => actions.onMove(entries)}>Move to</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => actions.onInfo(entries[0])}>Details</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem destructive onSelect={() => actions.onTrash(entries)}>
                <Trash2 className="h-4 w-4" /> Move to trash
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="destructive" size="icon" aria-label="Move selected to trash" onClick={() => actions.onTrash(entries)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </>
      ) : (
        <>
          <div className="flex min-w-0 items-center gap-2.5">
            {path ? <FolderGlyph className="h-7 w-8" /> : <FolderGlyph className="h-7 w-8" muted />}
            <div className="min-w-0">
              <h1 className="truncate text-[22px] font-normal leading-7 tracking-tight">{title}</h1>
              <p className="text-[11px] text-muted-foreground">
                {count} item{count === 1 ? '' : 's'}
                {hasMore ? '+' : ''}
              </p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5 px-2.5">
                  {sortDirection === 'asc' ? <ArrowDownAZ className="h-4 w-4" /> : <ArrowUpAZ className="h-4 w-4" />}
                  <span className="hidden sm:inline">Sort</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Sort by</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={sortKey} onValueChange={(value) => onSort(value as 'name' | 'modified' | 'size')}>
                  <DropdownMenuRadioItem value="name">Name</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="modified">Last modified</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="size">Size</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => onSort(sortKey, 'asc')}>Ascending</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onSort(sortKey, 'desc')}>Descending</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="ghost" size="icon" aria-label="Toggle view" onClick={onLayout} data-testid="view-toggle">
              {layout === 'grid' ? <List className="h-5 w-5" /> : <Grid2X2 className="h-5 w-5" />}
            </Button>
            <Button variant="ghost" size="icon" aria-label="Toggle details" onClick={onToggleInfo}>
              <Info className="h-5 w-5" />
            </Button>
            {canUpload && (
              <Button variant="secondary" size="sm" className="ml-1 hidden sm:inline-flex" onClick={onNewFolder}>
                <FolderPlus className="h-4 w-4" /> New folder
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function ListHeader({ layout }: { layout: 'grid' | 'list' }) {
  return <div className={cn('px-4 pb-2 text-xs text-muted-foreground', layout === 'grid' ? 'pt-1' : 'pt-2')}>Files</div>;
}
