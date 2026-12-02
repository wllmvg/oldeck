import { useState } from "react";
import type { Strings } from "../i18n";
import type { Item, Layout } from "../types";
import { addKey, place, removeItem, updateItem, type Box } from "./ops";

/** A draft copy of the layout, the selected item, and saving it back to the PC. Shared by the PC editor and the phone. */
export function useEditor(t: Strings, say: (msg: string, ok?: boolean) => void) {
  const [draft, setDraft] = useState<Layout | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const change = (next: Layout | null) => {
    if (!next) return say(t.noFit);
    setDraft(next);
    setDirty(true);
  };
  const pageOf = (id: string) => draft?.pages.findIndex((p) => p.items.some((it) => it.id === id)) ?? -1;
  const item: Item | null = (selected && draft?.pages.flatMap((p) => p.items).find((it) => it.id === selected)) || null;

  return {
    draft,
    dirty,
    selected,
    item,
    begin(l: Layout) {
      setDraft(structuredClone(l));
      setSelected(null);
      setDirty(false);
    },
    end() {
      setDraft(null);
      setSelected(null);
      setDirty(false);
    },
    select: setSelected,
    set: change,
    update: (id: string, patch: Partial<Item>) => draft && change(updateItem(draft, pageOf(id), id, patch)),
    place: (id: string, b: Box) => draft && change(place(draft, pageOf(id), id, b)),
    add(page: number, col: number, row: number) {
      const r = draft && addKey(draft, page, col, row, t.newKey);
      change(r ? r.layout : null);
      if (r) setSelected(r.id);
    },
    remove(id: string) {
      if (!draft) return;
      change(removeItem(draft, pageOf(id), id));
      setSelected(null);
    },
    /** Sends the draft to the PC, which validates it again. */
    async save(): Promise<boolean> {
      if (!draft) return false;
      const r = await fetch("/api/layout", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) }).catch(() => null);
      if (!r) {
        say(t.netError);
        return false;
      }
      if (r.ok) {
        setDirty(false);
        say(t.saved, true);
        return true;
      }
      const body = await r.json().catch(() => ({}));
      say(`${t.saveFailed}: ${body.errors?.[0] ?? `HTTP ${r.status}`}`);
      return false;
    },
  };
}
export type Editor = ReturnType<typeof useEditor>;
