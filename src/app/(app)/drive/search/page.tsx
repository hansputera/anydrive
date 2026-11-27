import { SearchPage } from '@/components/drive/search-page';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const params = await searchParams;
  const query = (Array.isArray(params.q) ? params.q[0] : params.q ?? '').trim().slice(0, 100);
  return <SearchPage query={query} />;
}
