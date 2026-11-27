'use client';

import { create } from 'zustand';
import type { DriveEntry } from '@/types/drive';

type SelectionState = {
  selected: Map<string, DriveEntry>;
  anchor: string | null;
  select: (ordered: DriveEntry[], entry: DriveEntry, options?: { toggle?: boolean; shift?: boolean }) => void;
  selectAll: (entries: DriveEntry[]) => void;
  toggle: (entry: DriveEntry) => void;
  clear: () => void;
};

export const useSelectionStore = create<SelectionState>((set, get) => ({
  selected: new Map(),
  anchor: null,
  select: (ordered, entry, options = {}) => {
    const current = new Map(get().selected);
    if (options.shift && get().anchor) {
      const start = ordered.findIndex((item) => item.id === get().anchor);
      const end = ordered.findIndex((item) => item.id === entry.id);
      if (start !== -1 && end !== -1) {
        const [from, to] = start < end ? [start, end] : [end, start];
        for (const item of ordered.slice(from, to + 1)) current.set(item.id, item);
        set({ selected: current, anchor: entry.id });
        return;
      }
    }
    if (options.toggle || (options.shift && get().selected.size)) {
      if (current.has(entry.id)) current.delete(entry.id);
      else current.set(entry.id, entry);
      set({ selected: current, anchor: entry.id });
      return;
    }
    set({ selected: new Map([[entry.id, entry]]), anchor: entry.id });
  },
  selectAll: (entries) => set({ selected: new Map(entries.map((entry) => [entry.id, entry])), anchor: entries[0]?.id ?? null }),
  toggle: (entry) => {
    const current = new Map(get().selected);
    if (current.has(entry.id)) current.delete(entry.id);
    else current.set(entry.id, entry);
    set({ selected: current });
  },
  clear: () => set({ selected: new Map(), anchor: null }),
}));
