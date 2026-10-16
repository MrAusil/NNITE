import * as fabric from "fabric";
import * as C from "../canvas/controller";
import * as V from "./vector";
import * as I from "./image";
import * as T from "./text";
import * as TB from "./table";
import * as L from "./layout";
import { describe, ensureIdentity, meta, objectId, type NiteObjectDescriptor } from "./objectModel";

/**
 * Engine bridge — the single place where the UI talks to the engines.
 * Every function operates on the live canvas selection, commits a history
 * entry through the controller and returns whether it did anything.
 */

const canvas = () => C.getCanvas();
const selection = () => C.activeObjects();
const single = () => C.activeObject();

/* ------------------------------------------------------------------ */
/* Object model                                                        */
/* ------------------------------------------------------------------ */

export interface LayerNode extends NiteObjectDescriptor {
  depth: number;
  children: LayerNode[];
}

function toNode(obj: fabric.FabricObject, index: number, depth: number, parentId: string | null): LayerNode {
  const d = describe(obj, index, parentId);
  const children =
    obj instanceof fabric.Group
      ? obj.getObjects().map((c, i) => toNode(c, i, depth + 1, d.id))
      : [];
  return { ...d, depth, children };
}

/** Full nested layer tree for the layers panel (top-most object first). */
export function layerTree(): LayerNode[] {
  const c = canvas();
  if (!c) return [];
  const objs = c.getObjects();
  return objs.map((o, i) => toNode(o, i, 0, null)).reverse();
}

export function flattenTree(nodes: LayerNode[], expanded: Set<string>): LayerNode[] {
  const out: LayerNode[] = [];
  const walk = (list: LayerNode[]) => {
    list.forEach((n) => {
      out.push(n);
      if (n.children.length && expanded.has(n.id)) walk(n.children);
    });
  };
  walk(nodes);
  return out;
}

export function matchesLayerQuery(node: LayerNode, query: string) {
  if (!query.trim()) return true;
  const q = query.trim().toLowerCase();
  return node.name.toLowerCase().includes(q) || node.kind.toLowerCase().includes(q);
}

export function findObject(id: string): fabric.FabricObject | null {
  const c = canvas();
  if (!c) return null;
  const walk = (list: fabric.FabricObject[]): fabric.FabricObject | null => {
    for (const o of list) {
      if (objectId(o) === id) return o;
      if (o instanceof fabric.Group) {
        const hit = walk(o.getObjects());
        if (hit) return hit;
      }
    }
    return null;
  };
  return walk(c.getObjects());
}

export function selectById(id: string, additive = false) {
  const c = canvas();
  const obj = findObject(id);
  if (!c || !obj) return false;
  if (additive) {
    const current = c.getActiveObjects();
    const next = current.includes(obj) ? current.filter((o) => o !== obj) : [...current, obj];
    c.discardActiveObject();
    if (next.length === 1) c.setActiveObject(next[0]);
    else if (next.length > 1) c.setActiveObject(new fabric.ActiveSelection(next, { canvas: c }));
  } else {
    c.discardActiveObject();
    c.setActiveObject(obj);
  }
  C.refreshView();
  return true;
}

export function renameObject(id: string, name: string) {
  const obj = findObject(id);
  if (!obj) return false;
  (obj as unknown as { name: string }).name = name;
  C.commitChange("Rename layer");
  return true;
}

export function setLayerColor(id: string, color: string) {
  const obj = findObject(id);
  if (!obj) return false;
  (obj as unknown as { layerColor?: string }).layerColor = color;
  C.commitChange("Layer colour");
  return true;
}

export function setObjectVisibility(id: string, visible: boolean) {
  const obj = findObject(id);
  if (!obj) return false;
  obj.set({ visible });
  C.commitChange(visible ? "Show layer" : "Hide layer");
  return true;
}

export function setObjectOpacity(id: string, opacity: number) {
  const obj = findObject(id);
  if (!obj) return false;
  obj.set({ opacity: Math.max(0, Math.min(1, opacity)) });
  C.commitChange("Layer opacity");
  return true;
}

export function setObjectLocked(id: string, locked: boolean) {
  const obj = findObject(id);
  if (!obj) return false;
  C.setLocked(obj, locked);
  return true;
}

export function deleteById(id: string) {
  const c = canvas();
  const obj = findObject(id);
  if (!c || !obj) return false;
  const parent = obj.group;
  if (parent) parent.remove(obj);
  else c.remove(obj);
  C.commitChange("Delete layer");
  return true;
}

export async function duplicateById(id: string) {
  const c = canvas();
  const obj = findObject(id);
  if (!c || !obj) return false;
  const clone = await obj.clone(["id", "name", "locked", "nite", "layerColor"]);
  ensureIdentity(clone);
  (clone as unknown as { id: string }).id = `${id}_copy_${Date.now().toString(36)}`;
  clone.set({ left: (obj.left ?? 0) + 12, top: (obj.top ?? 0) + 12 });
  C.insertObject(clone, "Duplicate layer");
  return true;
}

/** Move a layer to a new stacking index (0 = bottom). */
export function reorderLayer(id: string, toIndex: number) {
  const c = canvas();
  const obj = findObject(id);
  if (!c || !obj || obj.group) return false;
  c.moveObjectTo(obj, Math.max(0, Math.min(c.getObjects().length - 1, toIndex)));
  C.commitChange("Reorder layer");
  return true;
}

/* ------------------------------------------------------------------ */
/* Vector engine                                                       */
/* ------------------------------------------------------------------ */

export function applyBoolean(op: V.BooleanOp) {
  const c = canvas();
  const objs = selection();
  if (!c || objs.length < 2) return false;
  const result = V.booleanOp(objs, op);
  if (!result) return false;
  C.removeObjects(objs);
  ensureIdentity(result);
  (result as unknown as { name: string }).name = op[0].toUpperCase() + op.slice(1);
  C.insertObject(result, `Boolean ${op}`);
  return true;
}

export function convertToPath() {
  const c = canvas();
  const objs = selection();
  if (!c || !objs.length) return false;
  let changed = false;
  objs.forEach((o) => {
    const path = V.toPath(o);
    if (!path) return;
    ensureIdentity(path);
    c.remove(o);
    c.add(path);
    changed = true;
  });
  if (changed) C.commitChange("Convert to path");
  return changed;
}

export function outlineStroke() {
  const c = canvas();
  const obj = single();
  if (!c || !obj) return false;
  const path = V.outlineStroke(obj);
  if (!path) return false;
  ensureIdentity(path);
  c.remove(obj);
  C.insertObject(path, "Outline stroke");
  return true;
}

export function expandAppearance() {
  const c = canvas();
  const obj = single();
  if (!c || !obj) return false;
  const path = V.expandAppearance(obj);
  if (!path) return false;
  ensureIdentity(path);
  c.remove(obj);
  C.insertObject(path, "Expand appearance");
  return true;
}

export const activePath = (): fabric.Path | null => {
  const obj = single();
  return obj instanceof fabric.Path ? obj : null;
};

export function pathAnchors(): V.Anchor[] {
  const path = activePath();
  return path ? V.anchorsOf(path) : [];
}

export function moveAnchor(index: number, point: V.Point) {
  const path = activePath();
  if (!path) return false;
  V.moveAnchor(path, index, point);
  C.commitChange("Move anchor");
  return true;
}

export function toggleAnchorCurve(index: number) {
  const path = activePath();
  if (!path) return false;
  V.toggleSegmentCurve(path, index);
  C.commitChange("Toggle curve");
  return true;
}

/* ------------------------------------------------------------------ */
/* Image engine                                                        */
/* ------------------------------------------------------------------ */

export const activeImage = (): fabric.FabricImage | null => {
  const obj = single();
  return I.isImage(obj) ? obj : null;
};

export function imageAdjustments(): I.ImageAdjustments | null {
  const img = activeImage();
  return img ? I.adjustmentsOf(img) : null;
}

export function adjustImage(patch: Partial<I.ImageAdjustments>) {
  const img = activeImage();
  if (!img) return false;
  I.applyAdjustments(img, patch);
  C.commitChange("Image adjust");
  return true;
}

export function resetImage() {
  const img = activeImage();
  if (!img) return false;
  I.resetAdjustments(img);
  C.commitChange("Reset image");
  return true;
}

export function fitImage(mode: I.FitMode) {
  const img = activeImage();
  if (!img) return false;
  I.fitImage(img, mode);
  C.commitChange(`Image ${mode}`);
  return true;
}

export function cropImage(ratio: number) {
  const img = activeImage();
  if (!img) return false;
  I.smartCrop(img, ratio);
  C.commitChange("Smart crop");
  return true;
}

export function maskImage(shape: I.MaskShape) {
  const img = activeImage();
  if (!img) return false;
  I.applyMask(img, shape);
  C.commitChange("Image mask");
  return true;
}

export function roundImage(radius: number) {
  const img = activeImage();
  if (!img) return false;
  I.applyCornerRadius(img, radius);
  C.commitChange("Corner radius");
  return true;
}

export async function relinkImage(url: string) {
  const img = activeImage();
  if (!img) return false;
  await I.replaceImage(img, url);
  C.commitChange("Replace image");
  return true;
}

export function lockAspect(locked: boolean) {
  const obj = single();
  if (!obj) return false;
  I.setAspectLocked(obj, locked);
  C.refreshView();
  return true;
}

/* ------------------------------------------------------------------ */
/* Typography engine                                                   */
/* ------------------------------------------------------------------ */

export const activeText = (): fabric.Textbox | null => {
  const obj = single();
  return obj instanceof fabric.Textbox ? obj : null;
};

export function applyParagraphStyle(style: T.ParagraphStyle) {
  const objs = selection();
  if (!objs.length) return false;
  objs.forEach((o) => T.applyParagraphStyle(o, style));
  C.commitChange(`Style: ${style.name}`);
  return true;
}

export function applyCharacterStyle(style: T.CharacterStyle) {
  const objs = selection();
  if (!objs.length) return false;
  objs.forEach((o) => T.applyCharacterStyle(o, style));
  C.commitChange(`Style: ${style.name}`);
  return true;
}

export function textCommand(
  command:
    | "superscript"
    | "subscript"
    | "clearBaseline"
    | "dropcap"
    | "clearDropcap"
    | "autofit"
    | "autogrow",
) {
  const objs = selection();
  if (!objs.length) return false;
  objs.forEach((o) => {
    if (!(o instanceof fabric.Textbox)) return;
    switch (command) {
      case "superscript":
        T.setSuperscript(o, true);
        break;
      case "subscript":
        T.setSubscript(o, true);
        break;
      case "clearBaseline":
        T.setBaselineShift(o, 0);
        break;
      case "dropcap":
        T.applyDropCap(o, 3);
        break;
      case "clearDropcap":
        T.clearDropCap(o);
        break;
      case "autofit":
        T.autoFitText(o);
        break;
      case "autogrow":
        T.autoGrowFrame(o);
        break;
    }
  });
  C.commitChange("Typography");
  return true;
}

export function setTracking(value: number) {
  const objs = selection();
  if (!objs.length) return false;
  objs.forEach((o) => T.setTracking(o, value));
  C.commitChange("Tracking");
  return true;
}

export function setOpenType(features: { ligatures?: boolean; smallCaps?: boolean; allCaps?: boolean }) {
  const objs = selection();
  if (!objs.length) return false;
  objs.forEach((o) => T.applyOpenType(o, features));
  C.commitChange("OpenType");
  return true;
}

export function setFrameHeight(height: number | null) {
  const obj = activeText();
  if (!obj) return false;
  T.setFrameHeight(obj, height);
  C.commitChange("Text frame");
  return true;
}

/** Link the two currently selected text frames in stacking order. */
export function linkSelectedFrames() {
  const objs = selection().filter((o) => o instanceof fabric.Textbox) as fabric.Textbox[];
  if (objs.length !== 2) return false;
  T.linkFrames(objs[0], objs[1]);
  C.commitChange("Link text frames");
  return true;
}

export function unlinkFrame() {
  const obj = activeText();
  if (!obj) return false;
  T.unlinkFrame(obj);
  C.commitChange("Unlink text frame");
  return true;
}

export function overflowingFrames(): fabric.FabricObject[] {
  const c = canvas();
  if (!c) return [];
  return c.getObjects().filter((o) => T.isOverflowing(o));
}

export function spellIssues(): T.SpellIssue[] {
  const obj = activeText();
  return obj ? T.checkSpelling(obj.text ?? "") : [];
}

export function fixSpelling(issue: T.SpellIssue) {
  const obj = activeText();
  if (!obj) return false;
  T.applySuggestion(obj, issue);
  C.commitChange("Spelling");
  return true;
}

/* ------------------------------------------------------------------ */
/* Table engine                                                        */
/* ------------------------------------------------------------------ */

export const activeTable = (): fabric.Group | null => {
  const obj = single();
  return TB.isTable(obj) ? obj : null;
};

export const activeTableModel = (): TB.TableModel | null => {
  const group = activeTable();
  return group ? TB.tableModel(group) : null;
};

export function insertTable(rows: number, cols: number) {
  const c = canvas();
  if (!c) return false;
  const model = TB.createTableModel(rows, cols);
  const { w: width, h: height } = TB.tableSize(model);
  const pw = c.getWidth() / c.getZoom();
  const ph = c.getHeight() / c.getZoom();
  const group = TB.buildTable(model, { left: (pw - width) / 2, top: (ph - height) / 2 });
  C.insertObject(group, `Insert table ${rows}×${cols}`);
  return true;
}

function withTable(label: string, fn: (m: TB.TableModel, group: fabric.Group) => void) {
  const group = activeTable();
  if (!group) return false;
  const model = TB.tableModel(group);
  fn(model, group);
  TB.rebuild(group, model);
  C.commitChange(label);
  return true;
}

export const tableInsertRow = (at: number) => withTable("Insert row", (m) => TB.insertRow(m, at));
export const tableInsertColumn = (at: number) => withTable("Insert column", (m) => TB.insertColumn(m, at));
export const tableDeleteRow = (at: number) => withTable("Delete row", (m) => TB.deleteRow(m, at));
export const tableDeleteColumn = (at: number) => withTable("Delete column", (m) => TB.deleteColumn(m, at));
export const tableMerge = (r0: number, c0: number, r1: number, c1: number) =>
  withTable("Merge cells", (m) => TB.mergeCells(m, r0, c0, r1, c1));
export const tableSplit = (r: number, c: number) => withTable("Split cell", (m) => TB.splitCell(m, r, c));
export const tableAutoFit = () => withTable("Auto-fit table", (m) => TB.autoFit(m));
export const tableDistribute = (axis: "cols" | "rows") =>
  withTable("Distribute table", (m) => TB.distributeEvenly(m, axis));
export const tableSetCell = (r: number, c: number, patch: Partial<TB.TableCell>) =>
  withTable("Cell format", (m) => TB.setCell(m, r, c, patch));
export const tableFill = (raw: string) => withTable("Fill table", (m) => TB.fillFromDelimited(m, raw));
export const tableStyle = (patch: Partial<TB.TableModel>) =>
  withTable("Table style", (m) => Object.assign(m, patch));

/* ------------------------------------------------------------------ */
/* Layout engine                                                       */
/* ------------------------------------------------------------------ */

export function alignSelection(mode: L.AlignMode, ctx: L.LayoutContext, target: L.AlignTarget) {
  const objs = selection();
  if (!objs.length) return false;
  L.alignObjects(objs, mode, ctx, target);
  C.commitChange("Align");
  return true;
}

export function distributeSelection(axis: "h" | "v") {
  const objs = selection();
  if (objs.length < 3) return false;
  L.distributeObjects(objs, axis);
  C.commitChange("Distribute");
  return true;
}

export function spaceSelection(axis: "h" | "v", gap: number) {
  const objs = selection();
  if (objs.length < 2) return false;
  L.setSpacing(objs, axis, gap);
  C.commitChange("Spacing");
  return true;
}

/** Snap the moving object to margins, columns, guides and the baseline grid. */
export function snapToLayout(target: fabric.FabricObject, ctx: L.LayoutContext) {
  const lines = L.snapLines(ctx);
  const b = target.getBoundingRect();
  const t = ctx.snapTolerance;
  const nearest = (value: number, list: number[]) => {
    let best: number | null = null;
    list.forEach((l) => {
      if (Math.abs(l - value) <= t && (best === null || Math.abs(l - value) < Math.abs(best - value))) best = l;
    });
    return best;
  };
  const vHit = nearest(b.left, lines.v) ?? nearest(b.left + b.width, lines.v);
  const hHit = nearest(b.top, lines.h) ?? nearest(b.top + b.height, lines.h);
  const guides: C.Guide[] = [];
  if (vHit !== null) {
    const edge = Math.abs(vHit - b.left) <= t ? b.left : b.left + b.width;
    target.set({ left: (target.left ?? 0) + (vHit - edge) });
    guides.push({ orientation: "v", pos: vHit });
  }
  if (hHit !== null) {
    const edge = Math.abs(hHit - b.top) <= t ? b.top : b.top + b.height;
    target.set({ top: (target.top ?? 0) + (hHit - edge) });
    guides.push({ orientation: "h", pos: hHit });
  } else if (ctx.snapToBaseline && ctx.baseline > 0) {
    const snapped = Math.round(b.top / ctx.baseline) * ctx.baseline;
    if (Math.abs(snapped - b.top) <= t) {
      target.set({ top: (target.top ?? 0) + (snapped - b.top) });
      guides.push({ orientation: "h", pos: snapped });
    }
  }
  target.setCoords();
  return guides;
}

/* ------------------------------------------------------------------ */
/* Effects (shared by the property inspector)                          */
/* ------------------------------------------------------------------ */

export interface EffectSettings {
  shadow: boolean;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  blendMode: fabric.FabricObject["globalCompositeOperation"];
}

export function effectsOf(obj: fabric.FabricObject | null): EffectSettings {
  const shadow = obj?.shadow as fabric.Shadow | null | undefined;
  return {
    shadow: Boolean(shadow),
    shadowColor: shadow?.color ?? "rgba(0,0,0,0.35)",
    shadowBlur: shadow?.blur ?? 8,
    shadowOffsetX: shadow?.offsetX ?? 3,
    shadowOffsetY: shadow?.offsetY ?? 3,
    blendMode: obj?.globalCompositeOperation ?? "source-over",
  };
}

export function applyEffects(patch: Partial<EffectSettings>) {
  const objs = selection();
  if (!objs.length) return false;
  objs.forEach((o) => {
    const current = effectsOf(o);
    const next = { ...current, ...patch };
    o.set({
      shadow: next.shadow
        ? new fabric.Shadow({
            color: next.shadowColor,
            blur: next.shadowBlur,
            offsetX: next.shadowOffsetX,
            offsetY: next.shadowOffsetY,
          })
        : null,
      globalCompositeOperation: next.blendMode,
    });
  });
  C.commitChange("Effects");
  return true;
}

/* ------------------------------------------------------------------ */
/* Object search                                                       */
/* ------------------------------------------------------------------ */

export interface SearchHit {
  id: string;
  name: string;
  kind: string;
  detail: string;
}

export function searchObjects(query: string): SearchHit[] {
  const c = canvas();
  if (!c || !query.trim()) return [];
  const q = query.trim().toLowerCase();
  const hits: SearchHit[] = [];
  const walk = (list: fabric.FabricObject[]) => {
    list.forEach((o) => {
      const name = (o as unknown as { name?: string }).name ?? o.type;
      const text = o instanceof fabric.Textbox ? o.text ?? "" : "";
      const fill = typeof o.fill === "string" ? o.fill : "";
      if (
        name.toLowerCase().includes(q) ||
        o.type.toLowerCase().includes(q) ||
        text.toLowerCase().includes(q) ||
        fill.toLowerCase().includes(q) ||
        String(meta(o).type ?? "").toLowerCase().includes(q)
      ) {
        hits.push({
          id: objectId(o),
          name,
          kind: o.type,
          detail: text ? text.slice(0, 60) : fill || o.type,
        });
      }
      if (o instanceof fabric.Group) walk(o.getObjects());
    });
  };
  walk(c.getObjects());
  return hits.slice(0, 120);
}

/** Every colour used on the current page, most used first. */
export function documentColors(): { color: string; count: number }[] {
  const c = canvas();
  if (!c) return [];
  const tally = new Map<string, number>();
  const add = (value: unknown) => {
    if (typeof value !== "string" || !value || value === "transparent") return;
    tally.set(value, (tally.get(value) ?? 0) + 1);
  };
  const walk = (list: fabric.FabricObject[]) => {
    list.forEach((o) => {
      add(o.fill);
      add(o.stroke);
      if (o instanceof fabric.Group) walk(o.getObjects());
    });
  };
  walk(c.getObjects());
  return [...tally.entries()]
    .map(([color, count]) => ({ color, count }))
    .sort((a, b) => b.count - a.count);
}

/** Fonts referenced by the current page. */
export function documentFonts(): string[] {
  const c = canvas();
  if (!c) return [];
  const fonts = new Set<string>();
  const walk = (list: fabric.FabricObject[]) => {
    list.forEach((o) => {
      if (o instanceof fabric.Textbox && o.fontFamily) fonts.add(o.fontFamily);
      if (o instanceof fabric.Group) walk(o.getObjects());
    });
  };
  walk(c.getObjects());
  return [...fonts].sort();
}
