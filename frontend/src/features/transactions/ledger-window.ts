import {
  defaultRangeExtractor,
  type Range,
  useWindowVirtualizer,
} from "@tanstack/react-virtual";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

export type LedgerEntry = { key: string; kind: "date" | "row" };
const emptyGeometry = { top: 0, width: 0, visible: true };

export function useLedgerWindow<Entry extends LedgerEntry>(
  entries: Entry[],
  enabled: boolean,
  retained: Set<string>,
  layoutVersion?: number,
) {
  const body = useRef<HTMLTableSectionElement>(null);
  const [geometry, setGeometry] = useState({ ...emptyGeometry, layoutVersion });
  const [focused, setFocused] = useState<string>();
  const indexes = useMemo(
    () => new Map(entries.map(({ key }, index) => [key, index])),
    [entries],
  );
  const hasEntries = entries.length > 0;
  useLayoutEffect(() => {
    if (!hasEntries) return;
    const target = body.current;
    if (!target) return;
    function update() {
      if (!target) return;
      const bounds = target.getBoundingClientRect();
      const next = {
        top: bounds.top + window.scrollY,
        width: bounds.width,
        visible: bounds.width > 0,
        layoutVersion,
      };
      setGeometry((old) =>
        old.layoutVersion === layoutVersion &&
        old.visible === next.visible &&
        Math.abs(old.top - next.top) < 1 &&
        Math.abs(old.width - next.width) < 1
          ? old
          : next,
      );
    }
    update();
    const observer = new ResizeObserver(update);
    observer.observe(target);
    const container =
      target.closest(".pulse-dashboard-ui") || target.parentElement;
    if (container) observer.observe(container);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [hasEntries, layoutVersion]);
  const rangeExtractor = useCallback(
    (range: Range) => {
      const result = new Set(defaultRangeExtractor(range));
      for (const key of [...retained, focused]) {
        const index = key ? indexes.get(key) : undefined;
        if (index === undefined) continue;
        for (let offset = -2; offset <= 2; offset++) {
          const neighbor = index + offset;
          if (neighbor >= 0 && neighbor < entries.length) result.add(neighbor);
        }
      }
      return [...result].sort((a, b) => a - b);
    },
    [retained, focused, indexes, entries.length],
  );
  const getItemKey = useCallback(
    (index: number) => entries[index].key,
    [entries],
  );
  const estimateSize = useCallback(
    (index: number) =>
      entries[index].kind === "date"
        ? 32
        : geometry.width > 0 && geometry.width <= 800
          ? 110
          : 56,
    [entries, geometry.width],
  );
  const virtual = useWindowVirtualizer<HTMLTableRowElement>({
    count: entries.length,
    enabled: enabled && geometry.visible,
    getItemKey,
    estimateSize,
    scrollMargin: geometry.top,
    overscan: 12,
    useFlushSync: false,
    rangeExtractor,
  });
  const focus = useCallback((target: EventTarget) => {
    if (!(target instanceof Element)) return;
    const row = target.closest<HTMLElement>("[data-ledger-entry]");
    if (row?.dataset.ledgerEntry) setFocused(row.dataset.ledgerEntry);
  }, []);
  if (!enabled)
    return {
      body,
      focus,
      items: entries.map((entry, index) => ({ entry, index, gap: 0 })),
      remaining: 0,
      measure: undefined,
    };
  if (!geometry.visible)
    return {
      body,
      focus,
      items: [],
      remaining: 0,
      measure: virtual.measureElement,
    };
  let previous = 0;
  const items = virtual.getVirtualItems().map((item) => {
    const start = item.start - geometry.top;
    const gap = Math.max(0, start - previous);
    previous = item.end - geometry.top;
    return { entry: entries[item.index], index: item.index, gap };
  });
  return {
    body,
    focus,
    items,
    remaining: Math.max(0, virtual.getTotalSize() - previous),
    measure: virtual.measureElement,
  };
}
