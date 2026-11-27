'use client';

import { useEffect } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AnyDriveMark } from '@/components/brand/logo';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error.message);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface p-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-background p-8 text-center shadow-card">
        <AnyDriveMark size={40} className="mx-auto" />
        <AlertTriangle className="mx-auto mt-6 h-7 w-7 text-destructive" />
        <h1 className="mt-4 text-xl font-medium">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The drive hit an unexpected error. Your files are safe in their buckets.
        </p>
        <Button className="mt-6" onClick={() => reset()}>
          <RotateCcw className="h-4 w-4" /> Try again
        </Button>
      </div>
    </main>
  );
}
