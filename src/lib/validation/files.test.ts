import { describe, expect, it } from 'vitest';
import { contentDisposition, safeContentType } from '@/lib/validation/files';

describe('safe content serving', () => {
  it('allows only safe raster/PDF/media/plain text inline', () => {
    expect(safeContentType('photo.PNG')).toEqual({ type: 'image/png', inline: true });
    expect(safeContentType('manual.pdf')).toEqual({ type: 'application/pdf', inline: true });
    expect(safeContentType('clip.mp4')).toEqual({ type: 'video/mp4', inline: true });
    expect(safeContentType('notes.md')).toEqual({ type: 'text/plain; charset=utf-8', inline: true });
  });

  it('never serves HTML or SVG as their active types', () => {
    expect(safeContentType('attack.html').type).toBe('text/plain; charset=utf-8');
    expect(safeContentType('attack.svg').type).toBe('text/plain; charset=utf-8');
    expect(safeContentType('evil.exe')).toEqual({ type: 'application/octet-stream', inline: false });
  });

  it('encodes filenames in Content-Disposition', () => {
    const value = contentDisposition('résumé "final".pdf', false);
    expect(value).toContain("filename*=UTF-8''");
    expect(value).not.toContain('"final"');
    expect(value).toContain('attachment');
  });
});
