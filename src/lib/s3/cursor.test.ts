import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor, initialCursor, cursorHasMore } from '@/lib/s3/cursor';

describe('cursor v2', () => {
  it('roundtrips provider states', () => {
    const cursor = initialCursor(['a', 'b']);
    cursor.states.a.token = 'next';
    const encoded = encodeCursor(cursor);
    expect(decodeCursor(encoded)).toEqual(cursor);
    expect(cursorHasMore(cursor)).toBe(true);
  });

  it('rejects garbage and old versions', () => {
    expect(decodeCursor('not-a-cursor')).toBeNull();
    expect(decodeCursor(Buffer.from(JSON.stringify({ v: 1, states: {} })).toString('base64url'))).toBeNull();
  });
});
