import Link from 'next/link';
import { FolderSearch } from 'lucide-react';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface p-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-background p-8 text-center shadow-card">
        <FolderSearch className="mx-auto h-10 w-10 text-muted-foreground" />
        <h1 className="mt-4 text-xl font-medium">This page could not be found</h1>
        <p className="mt-2 text-sm text-muted-foreground">The folder may have been moved or renamed.</p>
        <Link
          href="/drive"
          className="mt-6 inline-flex h-9 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:brightness-110"
        >
          Back to My Drive
        </Link>
      </div>
    </main>
  );
}
