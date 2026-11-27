'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { useState } from 'react';
import { Toaster } from 'sonner';
import { installDomReconciliationGuard } from '@/lib/dom-guard';

installDomReconciliationGuard();

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            retry: 1,
            refetchOnWindowFocus: true,
          },
          mutations: { retry: 0 },
        },
      }),
  );

  return (
    <ThemeProvider attribute="data-theme" defaultTheme="system" storageKey="anydrive-theme" enableSystem>
      <QueryClientProvider client={client}>
        {children}
        <Toaster position="bottom-center" richColors closeButton />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
