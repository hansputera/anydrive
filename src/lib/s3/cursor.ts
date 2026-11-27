import { z } from 'zod';

export const cursorSchema = z.object({
  v: z.literal(2),
  states: z.record(
    z.string(),
    z.object({
      token: z.string().optional(),
      done: z.boolean(),
      attempts: z.number().int().min(0).max(10),
    }),
  ),
});

export type CursorState = z.infer<typeof cursorSchema>['states'][string];
export type Cursor = z.infer<typeof cursorSchema>;

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeCursor(value: string | null | undefined): Cursor | null {
  if (!value) return null;
  try {
    const raw = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as unknown;
    return cursorSchema.parse(raw);
  } catch {
    return null;
  }
}

export function initialCursor(providerIds: string[]): Cursor {
  return {
    v: 2,
    states: Object.fromEntries(providerIds.map((id) => [id, { done: false, attempts: 0 }])),
  };
}

export function cursorHasMore(cursor: Cursor): boolean {
  return Object.values(cursor.states).some((state) => !state.done);
}
