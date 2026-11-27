'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Folder, Search, X } from 'lucide-react';
import { useSearch } from '@/hooks/use-drive';
import { cn, formatBytes } from '@/lib/utils';
import type { DriveEntry } from '@/types/drive';
import { folderHref } from '@/components/drive/breadcrumbs';
import { FileTypeIcon } from '@/components/drive/file-icon';
import { ProviderBadge } from '@/components/drive/provider-badge';

export function SearchBox({
  className,
  autoFocus = false,
  onClose,
  shortcut = false,
  onNavigate,
}: {
  className?: string;
  autoFocus?: boolean;
  onClose?: () => void;
  shortcut?: boolean;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!shortcut) return;
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (!typing && (event.key === '/' || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k'))) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [shortcut]);

  const search = useSearch(debounced);
  const suggestions = (search.data?.entries ?? []).slice(0, 8);

  function go(entry?: DriveEntry) {
    const value = query.trim();
    setOpen(false);
    onNavigate?.();
    if (entry) {
      router.push(entry.kind === 'folder' ? folderHref(entry.path) : `${folderHref(entry.parent)}`);
      return;
    }
    if (value.length >= 2) router.push(`/drive/search?q=${encodeURIComponent(value)}`);
  }

  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive((value) => Math.min(suggestions.length - 1, value + 1));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive((value) => Math.max(-1, value - 1));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            go(active >= 0 ? suggestions[active] : undefined);
          } else if (event.key === 'Escape') {
            setOpen(false);
            onClose?.();
          }
        }}
        placeholder="Search in My Drive"
        aria-label="Search drive"
        className="h-12 w-full rounded-full border border-transparent bg-surface-alt/80 pl-12 pr-10 text-[15px] text-foreground outline-none transition-all placeholder:text-muted-foreground focus:border-transparent focus:bg-surface-alt focus:ring-2 focus:ring-primary/10"
      />
      {query && (
        <button
          type="button"
          aria-label="Clear search"
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-border/60"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setQuery('');
            inputRef.current?.focus();
          }}
        >
          <X className="h-4 w-4" />
        </button>
      )}
      {open && debounced.length >= 2 && (
        <div className="absolute inset-x-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-xl border border-border bg-background p-1.5 shadow-float" data-testid="search-suggestions">
          {search.isLoading ? (
            <div className="px-3 py-3 text-sm text-muted-foreground">Searching…</div>
          ) : suggestions.length ? (
            <>
              {suggestions.map((entry, index) => (
                <button
                  key={entry.id}
                  type="button"
                  className={cn('flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm', index === active ? 'bg-hover' : 'hover:bg-hover')}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => go(entry)}
                >
                  {entry.kind === 'folder' ? (
                    <Folder className="h-4 w-4 shrink-0 fill-[var(--folder)] text-[var(--folder)]" />
                  ) : (
                    <FileTypeIcon name={entry.name} className="h-6 w-6 shrink-0 [&_svg]:h-3.5 [&_svg]:w-3.5" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{entry.name}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {entry.parent ? `/${entry.parent}` : 'My Drive'}
                      {entry.kind === 'file' ? ` · ${formatBytes(entry.size)}` : ''}
                    </span>
                  </span>
                  {entry.kind === 'file' && <ProviderBadge type={entry.providerType} name={entry.providerName} />}
                </button>
              ))}
              <button
                type="button"
                className="mt-1 w-full rounded-lg border-t border-border/60 px-3 py-2 text-left text-xs font-medium text-primary hover:bg-hover"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => go()}
              >
                View all results for “{query.trim()}”
              </button>
            </>
          ) : (
            <div className="px-3 py-3 text-sm text-muted-foreground">No matches in the first pages of your providers.</div>
          )}
        </div>
      )}
    </div>
  );
}
