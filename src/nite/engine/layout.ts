import * as fabric from "fabric";
import type { Margins } from "../types";

/**
 * Layout engine — guides, margins/bleed/baseline snapping and the
 * professional alignment / distribution operations.
 */

export interface PageGuide {
  id: string;
  orientation: "v" | "h";
  /** position in points, page space */
  pos: number;
  locked?: boolean;
}

export interface LayoutContext {
  width: number;
  height: number;
  margins: Margins;
  columns: number;
  columnGutter: number;
  rows: number;
  bleed: number;
  baseline: number;
  showBaseline: boolean;
  guides: PageGuide[];
  snapTolerance: number;
  snapToGrid: boolean;
  snapToGuides: boolean;
  snapToMargins: boolean;
  snapToObjects: boolean;
  snapToBaseline: boolean;
  gridSize: number;
}

export const DEFAULT_LAYOUT: Omit<LayoutContext, "width" | "height" | "margins" | "columns"> = {
  columnGutter: 12,
  rows: 1,
  bleed: 0,
  baseline: 14,
  showBaseline: false,
  guides: [],
  snapTolerance: 6,
  snapToGrid: false,
  snapToGuides: true,
  snapToMargins: true,
  snapToObjects: true,
  snapToBaseline: false,
  gridSize: 10,
};

/** Every vertical/horizontal line an object can snap to. */
export function snapLines(ctx: LayoutContext) {
  const v: number[] = [];
  const h: number[] = [];
  if (ctx.snapToMargins) {
    v.push(ctx.margins.left, ctx.width - ctx.margins.right, ctx.width / 2);
    h.push(ctx.margins.top, ctx.height - ctx.margins.bottom, ctx.height / 2);
    const usable = ctx.width - ctx.margins.left - ctx.margins.right;
    const colWidth = (usable - ctx.columnGutter * (ctx.columns - 1)) / ctx.columns;
    for (let i = 1; i < ctx.columns; i++) {
      const x = ctx.margins.left + i * (colWidth + ctx.columnGutter);
      v.push(x - ctx.columnGutter, x);
    }
    const usableH = ctx.height - ctx.margins.top - ctx.margins.bottom;
    for (let i = 1; i < ctx.rows; i++) h.push(ctx.margins.top + (usableH / ctx.rows) * i);
  }
  if (ctx.snapToGuides) {
    ctx.guides.forEach((g) => (g.orientation === "v" ? v : h).push(g.pos));
  }
  return { v, h };
}

export const columnRects = (ctx: LayoutContext) => {
  const usable = ctx.width - ctx.margins.left - ctx.margins.right;
  const colWidth = (usable - ctx.columnGutter * (ctx.columns - 1)) / ctx.columns;
  return Array.from({ length: ctx.columns }, (_, i) => ({
    left: ctx.margins.left + i * (colWidth + ctx.columnGutter),
    top: ctx.margins.top,
    width: colWidth,
    height: ctx.height - ctx.margins.top - ctx.margins.bottom,
  }));
};

/* ------------------------------------------------------------------ */
/* Alignment                                                           */
/* ------------------------------------------------------------------ */

export type AlignTarget = "page" | "margins" | "selection";
export type AlignMode = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

function targetBox(objects: fabric.FabricObject[], ctx: LayoutContext, target: AlignTarget) {
  if (target === "page") return { left: 0, top: 0, right: ctx.width, bottom: ctx.height };
  if (target === "margins")
    return {
      left: ctx.margins.left,
      top: ctx.margins.top,
      right: ctx.width - ctx.margins.right,
      bottom: ctx.height - ctx.margins.bottom,
    };
  const bounds = objects.map((o) => o.getBoundingRect());
  return {
    left: Math.min(...bounds.map((b) => b.left)),
    top: Math.min(...bounds.map((b) => b.top)),
    right: Math.max(...bounds.map((b) => b.left + b.width)),
    bottom: Math.max(...bounds.map((b) => b.top + b.height)),
  };
}

export function alignObjects(
  objects: fabric.FabricObject[],
  mode: AlignMode,
  ctx: LayoutContext,
  target: AlignTarget,
) {
  if (!objects.length) return;
  const box = targetBox(objects, ctx, target);
  objects.forEach((o) => {
    const b = o.getBoundingRect();
    switch (mode) {
      case "left":
        o.set({ left: (o.left ?? 0) + (box.left - b.left) });
        break;
      case "right":
        o.set({ left: (o.left ?? 0) + (box.right - (b.left + b.width)) });
        break;
      case "hcenter":
        o.set({ left: (o.left ?? 0) + ((box.left + box.right) / 2 - (b.left + b.width / 2)) });
        break;
      case "top":
        o.set({ top: (o.top ?? 0) + (box.top - b.top) });
        break;
      case "bottom":
        o.set({ top: (o.top ?? 0) + (box.bottom - (b.top + b.height)) });
        break;
      case "vcenter":
        o.set({ top: (o.top ?? 0) + ((box.top + box.bottom) / 2 - (b.top + b.height / 2)) });
        break;
    }
    o.setCoords();
  });
}

/** Distribute centres evenly across the outer extents. */
export function distributeObjects(objects: fabric.FabricObject[], axis: "h" | "v") {
  if (objects.length < 3) return;
  const sorted = [...objects].sort((a, b) =>
    axis === "h"
      ? a.getBoundingRect().left - b.getBoundingRect().left
      : a.getBoundingRect().top - b.getBoundingRect().top,
  );
  const first = sorted[0].getBoundingRect();
  const last = sorted[sorted.length - 1].getBoundingRect();
  const start = axis === "h" ? first.left : first.top;
  const end = axis === "h" ? last.left + last.width : last.top + last.height;
  const total = sorted.reduce(
    (s, o) => s + (axis === "h" ? o.getBoundingRect().width : o.getBoundingRect().height),
    0,
  );
  const gap = (end - start - total) / (sorted.length - 1);
  let cursor = start;
  sorted.forEach((o) => {
    const b = o.getBoundingRect();
    if (axis === "h") o.set({ left: (o.left ?? 0) + (cursor - b.left) });
    else o.set({ top: (o.top ?? 0) + (cursor - b.top) });
    cursor += (axis === "h" ? b.width : b.height) + gap;
    o.setCoords();
  });
}

/** Force an exact gap between objects along an axis. */
export function setSpacing(objects: fabric.FabricObject[], axis: "h" | "v", gap: number) {
  if (objects.length < 2) return;
  const sorted = [...objects].sort((a, b) =>
    axis === "h"
      ? a.getBoundingRect().left - b.getBoundingRect().left
      : a.getBoundingRect().top - b.getBoundingRect().top,
  );
  let cursor =
    axis === "h" ? sorted[0].getBoundingRect().left : sorted[0].getBoundingRect().top;
  sorted.forEach((o) => {
    const b = o.getBoundingRect();
    if (axis === "h") o.set({ left: (o.left ?? 0) + (cursor - b.left) });
    else o.set({ top: (o.top ?? 0) + (cursor - b.top) });
    cursor += (axis === "h" ? b.width : b.height) + gap;
    o.setCoords();
  });
}
