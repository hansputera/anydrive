import { Heart } from 'lucide-react';

export function SiteFooter({ className }: { className?: string }) {
  const year = new Date().getFullYear();
  return (
    <footer
      className={[
        'flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 px-4 py-2.5 text-[11px] text-muted-foreground',
        className ?? '',
      ].join(' ')}
    >
      <span>© {year} AnyDrive. All rights reserved.</span>
      <span aria-hidden="true" className="hidden text-border sm:inline">·</span>
      <span className="inline-flex items-center gap-1">
        <Heart aria-hidden="true" className="h-3 w-3 fill-current text-destructive" />
        Made with love by Hanif Dwy Putra S.
      </span>
    </footer>
  );
}
