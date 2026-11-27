import Link from 'next/link';
import { FolderPlus, SearchX, Star, Trash2, UploadCloud, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function EmptyDrive({ canUpload, onAddProvider }: { canUpload: boolean; onAddProvider?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-[28px] bg-accent">
        <UploadCloud className="h-9 w-9 text-primary" />
      </div>
      <h3 className="mt-5 text-lg font-medium">Your drive is empty</h3>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
        Drop files anywhere in this folder, or connect another storage provider to expand your drive.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {canUpload ? (
          <Button onClick={() => document.getElementById('drive-file-input')?.click()}>
            <UploadCloud className="h-4 w-4" /> Upload files
          </Button>
        ) : (
          <Button onClick={onAddProvider}>
            <FolderPlus className="h-4 w-4" /> Connect a provider
          </Button>
        )}
        <Button variant="outline" onClick={onAddProvider}>
          Provider settings
        </Button>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: 'search' | 'trash' | 'star' | 'offline';
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  const Icon = icon === 'search' ? SearchX : icon === 'trash' ? Trash2 : icon === 'star' ? Star : WifiOff;
  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-[24px] bg-surface-alt">
        <Icon className="h-7 w-7 text-muted-foreground" strokeWidth={1.6} />
      </div>
      <h3 className="mt-5 text-lg font-medium">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function OnboardingCard() {
  return (
    <div className="m-4 rounded-2xl border border-primary/15 bg-accent/50 p-5">
      <h3 className="text-base font-medium">Connect your first storage provider</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        AnyDrive works with AWS S3, Cloudflare R2, MinIO, Wasabi, and any S3-compatible endpoint.
      </p>
      <Link href="/settings/providers" className="mt-3 inline-flex text-sm font-medium text-primary hover:underline">
        Add a provider →
      </Link>
    </div>
  );
}
