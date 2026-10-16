import * as fabric from "fabric";
import * as pc from "polygon-clipping";
import { createId } from "./objectModel";

/**
 * Vector engine — polygon flattening, boolean operations, path conversion,
 * stroke outlining and appearance expansion.
 *
 * Everything works on flattened scene-space polygons produced from fabric
 * geometry, so the result is always a real, editable fabric.Path.
 */

export type Point = { x: number; y: number };
export type Ring = [number, number][];
export type BooleanOp = "union" | "subtract" | "intersect" | "exclude";

const CURVE_STEPS = 24;

/** Sample an object's outline in its own local (centered) coordinate space. */
function localOutline(obj: fabric.FabricObject): Point[] {
  const w = obj.width ?? 0;
  const h = obj.height ?? 0;

  if (obj instanceof fabric.Circle) {
    const r = obj.radius ?? Math.min(w, h) / 2;
    return Array.from({ length: CURVE_STEPS * 2 }, (_, i) => {
      const a = (i / (CURVE_STEPS * 2)) * Math.PI * 2;
      return { x: Math.cos(a) * r, y: Math.sin(a) * r };
    });
  }

  if (obj instanceof fabric.Triangle) {
    return [
      { x: -w / 2, y: h / 2 },
      { x: 0, y: -h / 2 },
      { x: w / 2, y: h / 2 },
    ];
  }

  if (obj instanceof fabric.Polygon || obj instanceof fabric.Polyline) {
    const off = obj.pathOffset ?? { x: 0, y: 0 };
    return obj.points.map((p) => ({ x: p.x - off.x, y: p.y - off.y }));
  }

  if (obj instanceof fabric.Path) {
    const infos = fabric.util.getPathSegmentsInfo(obj.path);
    const total = infos[infos.length - 1]?.length ?? 0;
    const steps = Math.max(24, Math.min(400, Math.round(total / 3)));
    const off = obj.pathOffset ?? { x: 0, y: 0 };
    const pts: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const p = fabric.util.getPointOnPath(obj.path, (total * i) / steps, infos);
      if (p) pts.push({ x: p.x - off.x, y: p.y - off.y });
    }
    return pts;
  }

  // Rect (incl. rounded) and every other object: use the rectangle outline.
  const rx = Math.min((obj as fabric.Rect).rx ?? 0, w / 2);
  const ry = Math.min((obj as fabric.Rect).ry ?? 0, h / 2);
  if (rx > 0 || ry > 0) {
    const pts: Point[] = [];
    const corners: [number, number, number][] = [
      [w / 2 - rx, h / 2 - ry, 0],
      [-w / 2 + rx, h / 2 - ry, Math.PI / 2],
      [-w / 2 + rx, -h / 2 + ry, Math.PI],
      [w / 2 - rx, -h / 2 + ry, -Math.PI / 2],
    ];
    for (const [cx, cy, start] of corners) {
      for (let i = 0; i <= CURVE_STEPS / 2; i++) {
        const a = start + (i / (CURVE_STEPS / 2)) * (Math.PI / 2);
        pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
      }
    }
    return pts;
  }
  return [
    { x: -w / 2, y: -h / 2 },
    { x: w / 2, y: -h / 2 },
    { x: w / 2, y: h / 2 },
    { x: -w / 2, y: h / 2 },
  ];
}

/** Object outline flattened into absolute scene coordinates. */
export function sceneOutline(obj: fabric.FabricObject): Point[] {
  const m = obj.calcTransformMatrix();
  return localOutline(obj).map((p) => {
    const t = fabric.util.transformPoint(new fabric.Point(p.x, p.y), m);
    return { x: t.x, y: t.y };
  });
}

const toRing = (pts: Point[]): Ring => {
  const ring: Ring = pts.map((p) => [p.x, p.y]);
  const [fx, fy] = ring[0];
  const [lx, ly] = ring[ring.length - 1];
  if (fx !== lx || fy !== ly) ring.push([fx, fy]);
  return ring;
};

const ringsToPathData = (poly: pc.MultiPolygon): string =>
  poly
    .map((rings) =>
      rings
        .map(
          (ring) =>
            `M ${ring
              .map(([x, y], i) => `${i === 0 ? "" : "L "}${x.toFixed(2)} ${y.toFixed(2)}`)
              .join(" ")} Z`,
        )
        .join(" "),
    )
    .join(" ");

function pathFrom(
  poly: pc.MultiPolygon,
  source: fabric.FabricObject,
  name: string,
): fabric.Path | null {
  const d = ringsToPathData(poly);
  if (!d.trim()) return null;
  return new fabric.Path(d, {
    id: createId(),
    name,
    fill: source.fill,
    stroke: source.stroke,
    strokeWidth: source.strokeWidth,
    opacity: source.opacity,
    fillRule: "evenodd",
    objectCaching: false,
  } as Partial<fabric.Path>);
}

/** Boolean operation over 2+ objects. Returns the resulting path. */
export function booleanOp(objects: fabric.FabricObject[], op: BooleanOp): fabric.Path | null {
  if (objects.length < 2) return null;
  const polys = objects.map((o) => [toRing(sceneOutline(o))] as pc.Polygon);
  const [first, ...rest] = polys;
  let result: pc.MultiPolygon;
  switch (op) {
    case "union":
      result = pc.union(first, ...rest);
      break;
    case "subtract":
      result = pc.difference(first, ...rest);
      break;
    case "intersect":
      result = pc.intersection(first, ...rest);
      break;
    case "exclude":
      result = pc.xor(first, ...rest);
      break;
  }
  const label = op[0].toUpperCase() + op.slice(1);
  return pathFrom(result, objects[0], `${label} Path`);
}

/** Convert any shape into an equivalent editable path (transform baked in). */
export function toPath(obj: fabric.FabricObject): fabric.Path | null {
  const poly: pc.MultiPolygon = [[toRing(sceneOutline(obj))]];
  const path = pathFrom(poly, obj, `${(obj as unknown as { name?: string }).name ?? "Shape"} Path`);
  if (path) path.set({ angle: 0, scaleX: 1, scaleY: 1 });
  return path;
}

/** Turn a stroke into a filled outline path. */
export function outlineStroke(obj: fabric.FabricObject): fabric.Path | null {
  const width = (obj.strokeWidth ?? 0) * Math.max(obj.scaleX ?? 1, obj.scaleY ?? 1);
  if (width <= 0) return null;
  const half = width / 2;
  const pts = sceneOutline(obj);
  const closed = !(obj instanceof fabric.Line || obj instanceof fabric.Polyline);
  const quads: pc.Polygon[] = [];
  const limit = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < limit; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * half;
    const ny = (dx / len) * half;
    quads.push([
      toRing([
        { x: a.x + nx, y: a.y + ny },
        { x: b.x + nx, y: b.y + ny },
        { x: b.x - nx, y: b.y - ny },
        { x: a.x - nx, y: a.y - ny },
      ]),
    ]);
    // round join at each vertex so corners stay solid
    quads.push([
      toRing(
        Array.from({ length: 12 }, (_, k) => {
          const ang = (k / 12) * Math.PI * 2;
          return { x: b.x + Math.cos(ang) * half, y: b.y + Math.sin(ang) * half };
        }),
      ),
    ]);
  }
  const merged = pc.union(quads[0], ...quads.slice(1));
  const path = pathFrom(merged, obj, "Outlined Stroke");
  path?.set({ fill: (obj.stroke as string) ?? "#000000", stroke: undefined, strokeWidth: 0 });
  return path;
}

/**
 * Expand appearance: bake rotation/scale (and, when present, the stroke)
 * into a single flattened path.
 */
export function expandAppearance(obj: fabric.FabricObject): fabric.Path | null {
  const fillPoly: pc.MultiPolygon = [[toRing(sceneOutline(obj))]];
  let combined = fillPoly;
  const stroked = outlineStroke(obj);
  if (stroked && obj.fill && obj.fill === obj.stroke) {
    const strokePoly: pc.MultiPolygon = [[toRing(sceneOutline(stroked))]];
    combined = pc.union(fillPoly, strokePoly);
  }
  const path = pathFrom(combined, obj, "Expanded");
  path?.set({ angle: 0, scaleX: 1, scaleY: 1 });
  return path;
}

/* ------------------------------------------------------------------ */
/* Anchor point editing                                                */
/* ------------------------------------------------------------------ */

export interface Anchor {
  index: number;
  x: number;
  y: number;
  command: string;
}

/** Absolute anchor points of a path, for the node editor overlay. */
export function anchorsOf(path: fabric.Path): Anchor[] {
  const m = path.calcTransformMatrix();
  const off = path.pathOffset ?? { x: 0, y: 0 };
  const out: Anchor[] = [];
  path.path.forEach((seg, index) => {
    const cmd = String(seg[0]);
    if (cmd === "Z" || cmd === "z") return;
    const x = Number(seg[seg.length - 2]);
    const y = Number(seg[seg.length - 1]);
    if (Number.isNaN(x) || Number.isNaN(y)) return;
    const p = fabric.util.transformPoint(new fabric.Point(x - off.x, y - off.y), m);
    out.push({ index, x: p.x, y: p.y, command: cmd });
  });
  return out;
}

/** Move a single anchor point to an absolute scene position. */
export function moveAnchor(path: fabric.Path, index: number, scene: Point) {
  const m = fabric.util.invertTransform(path.calcTransformMatrix());
  const off = path.pathOffset ?? { x: 0, y: 0 };
  const local = fabric.util.transformPoint(new fabric.Point(scene.x, scene.y), m);
  const seg = path.path[index];
  if (!seg) return;
  seg[seg.length - 2] = local.x + off.x;
  seg[seg.length - 1] = local.y + off.y;
  path.setDimensions();
  path.setCoords();
}

/** Convert a straight segment into a smooth cubic bezier (and back). */
export function toggleSegmentCurve(path: fabric.Path, index: number) {
  const seg = path.path[index];
  const prev = path.path[index - 1];
  if (!seg || !prev) return;
  const px = Number(prev[prev.length - 2]);
  const py = Number(prev[prev.length - 1]);
  const x = Number(seg[seg.length - 2]);
  const y = Number(seg[seg.length - 1]);
  if (String(seg[0]) === "L") {
    path.path[index] = [
      "C",
      px + (x - px) / 3,
      py + (y - py) / 3 - 20,
      px + ((x - px) * 2) / 3,
      py + ((y - py) * 2) / 3 + 20,
      x,
      y,
    ] as unknown as (typeof path.path)[number];
  } else if (String(seg[0]) === "C") {
    path.path[index] = ["L", x, y] as unknown as (typeof path.path)[number];
  }
  path.setDimensions();
  path.setCoords();
}
