'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft, Cloud, HardDrive } from 'lucide-react';
import { cn } from '@/lib/utils';

export function SettingsNav() {
  const pathname = usePathname();
  const items = [
    { href: '/settings/providers', label: 'Providers', icon: HardDrive },
    { href: '/settings/usage', label: 'Usage', icon: Cloud },
  ];
  return (
    <nav aria-label="Settings" className="flex shrink-0 items-center gap-1 border-b border-border/60 bg-surface px-3 py-2">
      <Link href="/drive" className="mr-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-hover hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> My Drive
      </Link>
      {items.map((item) => {
        const active = pathname === item.href;
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
              active ? 'bg-accent text-primary dark:text-foreground' : 'text-muted-foreground hover:bg-hover hover:text-foreground',
            )}
          >
            <Icon className="h-3.5 w-3.5" /> {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
