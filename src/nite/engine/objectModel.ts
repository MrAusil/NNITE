import * as fabric from "fabric";

/**
 * NITE object model.
 *
 * Fabric objects stay the rendering primitive, but every object in a NITE
 * document is described by this stable, serializable descriptor. The engine
 * (document model) talks in descriptors; the renderer (fabric) talks in
 * fabric objects.
 */

export interface NiteConstraints {
  /** keep object pinned to these page edges when the page is resized */
  left?: boolean;
  right?: boolean;
  top?: boolean;
  bottom?: boolean;
  /** preserve aspect ratio while scaling */
  aspect?: boolean;
}

export interface NiteMeta {
  /** engine sub-type: table / qr / barcode / image-frame / text-frame … */
  type?: string;
  [key: string]: unknown;
}

export interface NiteObjectDescriptor {
  id: string;
  name: string;
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  layerIndex: number;
  parentId: string | null;
  childIds: string[];
  locked: boolean;
  visible: boolean;
  constraints: NiteConstraints;
  bounds: { left: number; top: number; width: number; height: number };
  matrix: number[];
  meta: NiteMeta;
  selected: boolean;
  layerColor?: string;
}

let counter = 0;
export const createId = (prefix = "obj") =>
  `${prefix}_${Date.now().toString(36)}_${(counter++).toString(36)}`;

/** Properties that must survive (de)serialization for every object. */
export const NITE_SERIALIZE_PROPS = [
  "id",
  "name",
  "locked",
  "visible",
  "selectable",
  "evented",
  "nite",
  "constraints",
  "layerColor",
];

const DEFAULT_NAMES: Record<string, string> = {
  textbox: "Text",
  i_text: "Text",
  text: "Text",
  rect: "Rectangle",
  circle: "Ellipse",
  ellipse: "Ellipse",
  triangle: "Triangle",
  line: "Line",
  polygon: "Polygon",
  polyline: "Polyline",
  path: "Path",
  image: "Image",
  group: "Group",
};

/** Give an object (and its descendants) an id/name so it can be addressed. */
export function ensureIdentity(obj: fabric.FabricObject, layerIndex = 0): fabric.FabricObject {
  const anyObj = obj as unknown as Record<string, unknown>;
  if (!anyObj.id) anyObj.id = createId();
  if (!anyObj.name) anyObj.name = DEFAULT_NAMES[obj.type] ?? obj.type;
  if (!anyObj.nite) anyObj.nite = {};
  if (!anyObj.constraints) anyObj.constraints = {};
  (anyObj.nite as NiteMeta).layerIndex = layerIndex;
  if (obj instanceof fabric.Group) {
    obj.getObjects().forEach((child, i) => ensureIdentity(child, i));
  }
  return obj;
}

export const meta = (obj: fabric.FabricObject): NiteMeta =>
  ((obj as unknown as { nite?: NiteMeta }).nite ??= {});

export function setMeta(obj: fabric.FabricObject, patch: NiteMeta) {
  Object.assign(meta(obj), patch);
}

export const objectId = (obj: fabric.FabricObject) =>
  (obj as unknown as { id?: string }).id ?? "";

export function describe(
  obj: fabric.FabricObject,
  layerIndex = 0,
  parentId: string | null = null,
): NiteObjectDescriptor {
  const b = obj.getBoundingRect();
  const children = obj instanceof fabric.Group ? obj.getObjects() : [];
  const anyObj = obj as unknown as Record<string, unknown>;
  return {
    id: objectId(obj),
    name: (anyObj.name as string) ?? obj.type,
    kind: obj.type,
    x: obj.left ?? 0,
    y: obj.top ?? 0,
    width: obj.width ?? 0,
    height: obj.height ?? 0,
    rotation: obj.angle ?? 0,
    scaleX: obj.scaleX ?? 1,
    scaleY: obj.scaleY ?? 1,
    opacity: obj.opacity ?? 1,
    layerIndex,
    parentId,
    childIds: children.map((c) => objectId(c)),
    locked: Boolean(anyObj.locked),
    visible: obj.visible !== false,
    constraints: (anyObj.constraints as NiteConstraints) ?? {},
    bounds: { left: b.left, top: b.top, width: b.width, height: b.height },
    matrix: obj.calcTransformMatrix(),
    meta: meta(obj),
    selected: Boolean(obj.canvas?.getActiveObjects().includes(obj)),
    layerColor: anyObj.layerColor as string | undefined,
  };
}

/** Flat descriptor tree for the whole canvas — used by the Layers panel. */
export function describeAll(objects: fabric.FabricObject[]): NiteObjectDescriptor[] {
  return objects.map((o, i) => describe(o, i));
}

/** Find an object by id anywhere in the tree (including inside groups). */
export function findById(
  objects: fabric.FabricObject[],
  id: string,
): fabric.FabricObject | null {
  for (const o of objects) {
    if (objectId(o) === id) return o;
    if (o instanceof fabric.Group) {
      const hit = findById(o.getObjects(), id);
      if (hit) return hit;
    }
  }
  return null;
}

/** Re-apply page-edge constraints after a page resize. */
export function applyConstraints(
  obj: fabric.FabricObject,
  prev: { w: number; h: number },
  next: { w: number; h: number },
) {
  const c = (obj as unknown as { constraints?: NiteConstraints }).constraints;
  if (!c) return;
  const b = obj.getBoundingRect();
  if (c.right && !c.left) obj.set({ left: (obj.left ?? 0) + (next.w - prev.w) });
  if (c.bottom && !c.top) obj.set({ top: (obj.top ?? 0) + (next.h - prev.h) });
  if (c.left && c.right) {
    const scale = (next.w - (prev.w - b.width)) / b.width;
    obj.set({ scaleX: (obj.scaleX ?? 1) * Math.max(0.05, scale) });
  }
  obj.setCoords();
}
