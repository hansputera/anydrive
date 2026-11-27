'use client';

import Link from 'next/link';
import { ChevronRight, HardDrive, MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function folderHref(path: string): string {
  if (!path) return '/drive';
  const segments = path.replace(/\/$/, '').split('/');
  return `/drive/folder/${segments.map(encodeURIComponent).join('/')}`;
}

export function Breadcrumbs({ path, className }: { path: string; className?: string }) {
  const segments = path ? path.replace(/\/$/, '').split('/') : [];
  return (
    <nav aria-label="Breadcrumb" className={cn('no-scrollbar flex min-w-0 items-center gap-0.5 overflow-x-auto text-sm', className)}>
      <Link href="/drive" className="flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground hover:bg-hover hover:text-foreground">
        <HardDrive className="h-3.5 w-3.5" />
        My Drive
      </Link>
      {segments.map((segment, index) => {
        const partial = `${segments.slice(0, index + 1).join('/')}/`;
        const isLast = index === segments.length - 1;
        return (
          <span key={partial} className="flex min-w-0 items-center">
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
            <Link
              href={folderHref(partial)}
              className={cn(
                'max-w-48 truncate rounded-md px-1.5 py-1 hover:bg-hover',
                isLast ? 'font-medium text-foreground' : 'text-muted-foreground',
              )}
              aria-current={isLast ? 'page' : undefined}
            >
              {segment}
            </Link>
          </span>
        );
      })}
    </nav>
  );
}

export function BreadcrumbMenu({ path }: { path: string }) {
  const segments = path ? path.replace(/\/$/, '').split('/') : [];
  if (!segments.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Show full folder path" className="rounded-full p-1.5 text-muted-foreground hover:bg-hover">
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem asChild>
          <Link href="/drive">My Drive</Link>
        </DropdownMenuItem>
        {segments.map((segment, index) => {
          const partial = `${segments.slice(0, index + 1).join('/')}/`;
          return (
            <DropdownMenuItem key={partial} asChild>
              <Link href={folderHref(partial)} className="truncate">
                {index === segments.length - 1 ? `• ${segment}` : segment}
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
