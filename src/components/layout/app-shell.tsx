'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  ChevronDown,
  Cloud,
  FolderPlus,
  FolderUp,
  HardDrive,
  HelpCircle,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Plus,
  Search,
  Settings,
  Star,
  Sun,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { toast } from 'sonner';
import type { SessionUser } from '@/lib/auth/server';
import { getFirebaseAuth } from '@/lib/firebase/client';
import { PROVIDER_TYPE_LABEL } from '@/lib/constants';
import { cn, formatBytes, initials } from '@/lib/utils';
import { useProviders, useTrash } from '@/hooks/use-drive';
import { useUiStore } from '@/stores/view';
import { AnyDriveMark } from '@/components/brand/logo';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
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
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { SearchBox } from './search-box';
import { SiteFooter } from './site-footer';

type AppShellProps = { user: SessionUser; children: React.ReactNode };

const NAV = [
  { href: '/drive', label: 'My Drive', icon: HardDrive, exact: true },
  { href: '/drive/starred', label: 'Starred', icon: Star },
  { href: '/drive/shared', label: 'Shared with me', icon: Users },
  { href: '/drive/trash', label: 'Trash', icon: Trash2 },
];

const PROVIDER_COLOR: Record<string, string> = {
  r2: 'var(--provider-r2)',
  s3: 'var(--provider-s3)',
  minio: 'var(--provider-minio)',
  wasabi: 'var(--provider-wasabi)',
  custom: 'var(--provider-custom)',
};

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const providersQuery = useProviders();
  const trashQuery = useTrash();
  const requestUpload = useUiStore((state) => state.requestUpload);
  const requestFolderUpload = useUiStore((state) => state.requestFolderUpload);
  const requestNewFolder = useUiStore((state) => state.requestNewFolder);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => setSidebarOpen(false), [pathname]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const isFolderView = pathname === '/drive' || pathname.startsWith('/drive/folder');
  const providers = providersQuery.data?.providers ?? [];
  const canManageProviders = user.canManageProviders;
  const canUpload = providersQuery.data?.uploadAvailability.canUpload ?? false;
  const uploadTitle = !isFolderView
    ? 'Open a folder to upload'
    : canUpload
      ? 'Upload'
      : providersQuery.data?.uploadAvailability.reason ?? 'No provider is accepting uploads';
  const uploadDisabled = !isFolderView || !canUpload;
  const totalStorage = providers.reduce((sum, provider) => sum + (provider.usage.storageBytes ?? 0), 0);
  const trashCount = trashQuery.data?.records.length ?? 0;

  function requireFolder(kind: 'files' | 'folder' | 'new') {
    if (!isFolderView) {
      toast.info('Open a folder to upload there.');
      return;
    }
    if (kind === 'files') requestUpload();
    else if (kind === 'folder') requestFolderUpload();
    else requestNewFolder();
  }

  async function handleSignOut() {
    try {
      await fetch('/api/auth/session', { method: 'DELETE' });
      try {
        await signOut(getFirebaseAuth());
      } catch {
        // Firebase may be unconfigured; the app session is already cleared.
      }
      router.replace('/login');
    } catch {
      toast.error('Could not sign out. Try again.');
    }
  }

  const sidebar = (
    <aside
      id="drive-sidebar"
      className="flex h-full w-[260px] shrink-0 flex-col border-r border-border/60 bg-surface px-3 pb-3 pt-2"
    >
      <div className="px-1 pt-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              className="h-14 w-full justify-start gap-3 rounded-2xl border-border/70 bg-background px-4 text-sm font-medium shadow-card hover:bg-background hover:shadow-float"
              data-testid="new-button"
            >
              <Plus className="h-5 w-5 text-primary" />
              New
              <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onSelect={() => requireFolder('folder')}>
              <FolderUp className="h-4 w-4" /> Folder upload
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => requireFolder('files')}>
              <Upload className="h-4 w-4" /> File upload
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => requireFolder('new')}>
              <FolderPlus className="h-4 w-4" /> New folder
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <nav aria-label="Drive navigation" className="mt-4 space-y-0.5">
        {NAV.map((item) => {
          const active = item.exact ? pathname === item.href || pathname.startsWith('/drive/folder') : pathname === item.href;
          const Icon = item.icon;
          const count = item.href === '/drive/trash' ? trashCount : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex h-10 items-center gap-4 rounded-full px-4 text-sm transition-colors',
                active ? 'bg-accent font-medium text-primary dark:text-foreground' : 'text-foreground hover:bg-hover',
              )}
            >
              <Icon className={cn('h-[18px] w-[18px]', active && 'text-primary')} strokeWidth={2} />
              <span className="flex-1">{item.label}</span>
              {count > 0 && <span className="text-xs text-muted-foreground">{count}</span>}
            </Link>
          );
        })}
      </nav>

      <Separator className="my-4" />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex items-center justify-between px-4 pb-2">
          <span className="text-xs font-medium text-muted-foreground">Storage</span>
          {canManageProviders ? (
            <Link href="/settings/providers" className="rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label="Provider settings">
              <Settings className="h-4 w-4" />
            </Link>
          ) : null}
        </div>
        <div className="space-y-1">
          {providers.length === 0 ? (
            <div className="mx-1 rounded-xl bg-surface-alt/60 px-3 py-3 text-xs text-muted-foreground">
              <div className="font-medium text-foreground">No providers connected</div>
              {canManageProviders ? (
                <Link href="/settings/providers" className="mt-1 inline-flex text-primary hover:underline">
                  Add your first provider
                </Link>
              ) : (
                <p className="mt-1">Ask an administrator to connect storage.</p>
              )}
            </div>
          ) : (
            providers.map((provider) => {
              const className = cn(
                'flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs',
                canManageProviders && 'hover:bg-hover',
                !provider.enabled && 'opacity-55',
              );
              const content = (
                <>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PROVIDER_COLOR[provider.type] }} />
                  <span className="min-w-0 flex-1 truncate">{provider.name}</span>
                  {provider.r2Status?.uploadBlocked ? (
                    <span className="rounded-full bg-destructive/10 px-1.5 py-0.5 text-[9px] font-medium text-destructive">paused</span>
                  ) : provider.r2Status?.level === 'warning' ? (
                    <span className="rounded-full bg-warning/15 px-1.5 py-0.5 text-[9px] font-medium text-warning">near</span>
                  ) : provider.enabled ? (
                    <span className="text-[10px] text-muted-foreground">{provider.priority + 1}</span>
                  ) : (
                    <span className="text-[10px]">off</span>
                  )}
                </>
              );
              const title = `${PROVIDER_TYPE_LABEL[provider.type]} · ${provider.endpoint || 'AWS'}`;
              return canManageProviders ? (
                <Link key={provider.id} href="/settings/providers" className={className} title={title}>
                  {content}
                </Link>
              ) : (
                <div key={provider.id} className={className} title={title}>
                  {content}
                </div>
              );
            })
          )}
        </div>
        <div className="mt-3 px-4">
          <div className="h-1.5 overflow-hidden rounded-full bg-border">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${Math.min(100, providers.length ? Math.max(4, (totalStorage / 50_000_000_000) * 100) : 0)}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
            <span>{formatBytes(totalStorage)} used</span>
            <span>All buckets</span>
          </div>
        </div>
      </div>

      <div className="mt-2 space-y-0.5">
        <Separator className="mb-2" />
        {canManageProviders ? (
          <>
            <Link
              href="/settings/providers"
              className="flex h-9 items-center gap-3 rounded-full px-4 text-sm text-foreground transition-colors hover:bg-hover"
            >
              <Settings className="h-[17px] w-[17px]" /> Settings
            </Link>
            <Link
              href="/settings/usage"
              className="flex h-9 items-center gap-3 rounded-full px-4 text-sm text-foreground transition-colors hover:bg-hover"
            >
              <Cloud className="h-[17px] w-[17px]" /> R2 usage
            </Link>
          </>
        ) : null}
        <div className="px-4 pt-1 text-[10px] text-muted-foreground">AnyDrive v1.0</div>
      </div>
    </aside>
  );

  return (
    <TooltipProvider delayDuration={350}>
      <div className="flex h-dvh flex-col overflow-hidden bg-surface">
        <header className="relative z-30 flex h-16 shrink-0 items-center gap-2 px-2 sm:gap-3 sm:px-4">
          <button
            type="button"
            aria-label="Open navigation"
            aria-controls="drive-sidebar"
            aria-expanded={sidebarOpen}
            className="rounded-full p-2.5 text-muted-foreground hover:bg-hover lg:hidden"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link href="/drive" className="flex shrink-0 items-center gap-2.5" aria-label="AnyDrive home">
            <AnyDriveMark size={28} />
            <span className="hidden text-[22px] font-normal tracking-tight text-foreground sm:inline">AnyDrive</span>
          </Link>

          <div className="mx-auto w-full max-w-[720px] flex-1 px-1 sm:px-4">
            <div className="hidden md:block">
              <SearchBox shortcut />
            </div>
          </div>

          <button
            type="button"
            aria-label="Search"
            className="rounded-full p-2.5 text-muted-foreground hover:bg-hover md:hidden"
            onClick={() => setSearchOpen(true)}
          >
            <Search className="h-5 w-5" />
          </button>

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="Help"
                className="hidden rounded-full p-2.5 text-muted-foreground hover:bg-hover sm:block"
                onClick={() => toast.info('See the README for Firebase, CORS, and provider setup.')}
              >
                <HelpCircle className="h-5 w-5" />
              </button>
            </TooltipTrigger>
            <TooltipContent>Help</TooltipContent>
          </Tooltip>

          <div className="flex items-center">
            <Button
              className="h-10 gap-2 rounded-r-none px-4 shadow-none"
              onClick={() => requireFolder('files')}
              disabled={uploadDisabled}
              title={uploadTitle}
              data-testid="upload-button"
            >
              <Upload className="h-[18px] w-[18px]" />
              <span className="hidden sm:inline">Upload</span>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon"
                  aria-label="Upload options"
                  className="h-10 w-8 rounded-l-none border-l border-primary-foreground/20 px-0 shadow-none"
                  disabled={uploadDisabled}
                  title={uploadTitle}
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onSelect={() => requireFolder('files')}>
                  <Upload className="h-4 w-4" /> File upload
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => requireFolder('folder')}>
                  <FolderUp className="h-4 w-4" /> Folder upload
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => requireFolder('new')}>
                  <FolderPlus className="h-4 w-4" /> New folder
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="Account menu" className="rounded-full p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Avatar className="h-8 w-8 border border-border/60">
                  {user.photoURL ? <AvatarImage src={user.photoURL} alt="" referrerPolicy="no-referrer" /> : null}
                  <AvatarFallback>{initials(user.displayName ?? user.email)}</AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="font-normal">
                <div className="flex items-center gap-3 py-1">
                  <Avatar className="h-9 w-9">
                    {user.photoURL ? <AvatarImage src={user.photoURL} alt="" referrerPolicy="no-referrer" /> : null}
                    <AvatarFallback>{initials(user.displayName ?? user.email)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">{user.displayName ?? 'My account'}</div>
                    <div className="truncate text-xs text-muted-foreground">{user.email}</div>
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Theme</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={theme ?? 'system'} onValueChange={setTheme}>
                <DropdownMenuRadioItem value="light"><Sun className="h-4 w-4" /> Light</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark"><Moon className="h-4 w-4" /> Dark</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system"><Monitor className="h-4 w-4" /> System</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              {canManageProviders ? (
                <DropdownMenuItem onSelect={() => router.push('/settings/providers')}>
                  <Settings className="h-4 w-4" /> Settings
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onSelect={handleSignOut}>
                <LogOut className="h-4 w-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <div className="flex min-h-0 flex-1">
          <div className="hidden lg:block">{sidebar}</div>

          {sidebarOpen && (
            <div className="fixed inset-0 z-40 lg:hidden">
              <button
                type="button"
                aria-label="Close navigation"
                className="motion-overlay absolute inset-0 bg-black/35"
                onClick={() => setSidebarOpen(false)}
              />
              <div className="motion-drawer-panel absolute left-0 top-0 h-full w-[280px] bg-surface shadow-float">{sidebar}</div>
            </div>
          )}

          <div className="m-0 flex min-w-0 flex-1 flex-col overflow-hidden rounded-none border border-border/50 bg-background sm:m-2 sm:rounded-2xl lg:m-4 lg:mt-0">
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
            <SiteFooter className="shrink-0 border-t border-border/50" />
          </div>
        </div>

        {searchOpen && (
          <div className="motion-search-overlay fixed inset-0 z-50 bg-background md:hidden">
            <div className="flex h-16 items-center gap-2 border-b border-border px-3">
              <div className="flex-1">
                <SearchBox autoFocus onClose={() => setSearchOpen(false)} onNavigate={() => setSearchOpen(false)} />
              </div>
              <Button variant="ghost" size="icon" aria-label="Close search" onClick={() => setSearchOpen(false)}>
                <X className="h-5 w-5" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}
