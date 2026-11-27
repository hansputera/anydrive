'use client';

import { useEffect, useState } from 'react';
import { FileQuestion, Loader2 } from 'lucide-react';

const MAX_DOCX_BYTES = 20 * 1024 * 1024;
const SAFE_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp']);
const TRANSPARENT_PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

export function DocxViewer({
  src,
  size,
  downloadHref,
}: {
  src: string;
  size: number;
  downloadHref: string;
}) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (size > MAX_DOCX_BYTES) return;
    let cancelled = false;
    const controller = new AbortController();
    setHtml(null);
    setError(null);
    void (async () => {
      try {
        const response = await fetch(src, { credentials: 'same-origin', signal: controller.signal });
        if (!response.ok) throw new Error('Could not load this document.');
        const arrayBuffer = await response.arrayBuffer();
        const mammoth = (await import('mammoth')).default;
        const DOMPurify = (await import('dompurify')).default;
        const result = await mammoth.convertToHtml(
          { arrayBuffer },
          {
            convertImage: mammoth.images.imgElement(async (image) => {
              if (!SAFE_IMAGE_TYPES.has(image.contentType)) return { src: TRANSPARENT_PIXEL };
              const base64 = await image.readAsBase64String();
              return { src: `data:${image.contentType};base64,${base64}` };
            }),
          },
        );
        const sanitized = DOMPurify.sanitize(result.value, {
          USE_PROFILES: { html: true },
          FORBID_TAGS: [
            'style',
            'link',
            'meta',
            'base',
            'form',
            'input',
            'button',
            'select',
            'textarea',
            'iframe',
            'object',
            'embed',
            'svg',
            'math',
          ],
          FORBID_ATTR: ['style'],
          ALLOW_DATA_ATTR: false,
        });
        if (!cancelled) setHtml(sanitized);
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
        setError('The Word document could not be rendered.');
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [size, src]);

  if (size > MAX_DOCX_BYTES) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <FileQuestion className="h-10 w-10 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">DOCX preview is limited to 20 MB. Download the file to open it.</p>
        <a href={downloadHref} referrerPolicy="no-referrer" className="text-sm font-medium text-primary hover:underline">
          Download document
        </a>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <FileQuestion className="h-10 w-10 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">{error}</p>
        <a href={downloadHref} referrerPolicy="no-referrer" className="text-sm font-medium text-primary hover:underline">
          Download document
        </a>
      </div>
    );
  }

  return (
    <div className="flex min-h-full w-full justify-center">
      <article
        className="docx-page motion-content-enter w-full max-w-[820px]"
        data-testid="docx-preview"
        aria-busy={html === null}
      >
        {html === null ? (
          <div className="flex min-h-[45dvh] items-center justify-center gap-2 text-sm text-[#5f6368]">
            <Loader2 className="h-4 w-4 animate-spin" /> Rendering document…
          </div>
        ) : html ? (
          <div className="docx-content" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <p className="py-10 text-center text-sm text-[#5f6368]">This document has no readable content.</p>
        )}
      </article>
    </div>
  );
}
