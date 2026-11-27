import { NextResponse, type NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  const hasSession = Boolean(req.cookies.get('__session')?.value);
  if (hasSession) return NextResponse.next();
  const next = encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(new URL(`/login?next=${next}`, req.url));
}

export const config = {
  matcher: ['/drive/:path*', '/settings/:path*'],
};
