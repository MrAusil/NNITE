import * as fabric from "fabric";
import QRCode from "qrcode";
import JsBarcode from "jsbarcode";

export type Guide = { orientation: "v" | "h"; pos: number };

type Listener = {
  change?: (label: string) => void;
  selection?: () => void;
  guides?: (g: Guide[]) => void;
  cursor?: (p: { x: number; y: number }) => void;
  tool?: (t: Tool) => void;
};

let canvas: fabric.Canvas | null = null;
let listener: Listener = {};
let snapEnabled = true;
let gridSize = 10;
let smartGuides = true;
let suspend = false;
let clipboard: fabric.FabricObject[] = [];
let uid = 0;

export const nextId = () => `obj_${Date.now().toString(36)}_${uid++}`;


export const getCanvas = () => canvas;
export const setListener = (l: Listener) => {
  listener = l;
};
export const setSnap = (v: boolean) => {
  snapEnabled = v;
};
export const setGridSize = (v: number) => {
  gridSize = v;
};
export const setSmartGuides = (v: boolean) => {
  smartGuides = v;
};

const SERIALIZE_PROPS = ["id", "name", "locked", "selectable", "evented", "nite"];

let pendingLabel: string | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;

const clearPending = () => {
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
};

const emitChange = (label: string) => {
  clearPending();
  pendingLabel = null;
  if (!suspend) listener.change?.(label);
};

/**
 * Coalesces bursts of small edits (typing, dragging a numeric field, repeated
 * ribbon clicks) into a single history entry so the canvas is not re-serialized
 * on every keystroke and undo stays meaningful.
 */
const emitChangeSoon = (label: string, delay = 400) => {
  if (suspend) return;
  pendingLabel = label;
  clearPending();
  pendingTimer = setTimeout(() => {
    pendingTimer = null;
    const l = pendingLabel ?? label;
    pendingLabel = null;
    listener.change?.(l);
  }, delay);
};

/** Force any coalesced edit into history — used before save/export/undo. */
export const flushChange = () => {
  if (pendingTimer === null) return;
  clearPending();
  const l = pendingLabel;
  pendingLabel = null;
  if (l) listener.change?.(l);
};


/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

export function initCanvas(el: HTMLCanvasElement, width: number, height: number) {
  canvas = new fabric.Canvas(el, {
    width,
    height,
    backgroundColor: "#ffffff",
    preserveObjectStacking: true,
    selection: true,
    fireRightClick: true,
    stopContextMenu: true,
    enableRetinaScaling: true,
  });

  // Fabric 7 defaults to centre origin; NITE's document model (properties
  // panel, alignment, templates, exporters) is built on top-left coordinates.
  // Each class carries its own defaults object, so they all need patching.
  [
    fabric.FabricObject,
    fabric.Rect,
    fabric.Circle,
    fabric.Ellipse,
    fabric.Triangle,
    fabric.Polygon,
    fabric.Polyline,
    fabric.Path,
    fabric.Line,
    fabric.Text,
    fabric.IText,
    fabric.Textbox,
    fabric.FabricImage,
    fabric.Group,
  ].forEach((klass) => {
    const d = (klass as unknown as { ownDefaults: Record<string, unknown> }).ownDefaults;
    if (d) {
      d.originX = "left";
      d.originY = "top";
    }
  });

  fabric.FabricObject.ownDefaults.transparentCorners = false;
  fabric.FabricObject.ownDefaults.cornerColor = "#ffffff";
  fabric.FabricObject.ownDefaults.cornerStrokeColor = "#0f6cbd";
  fabric.FabricObject.ownDefaults.borderColor = "#0f6cbd";
  fabric.FabricObject.ownDefaults.cornerSize = 8;
  fabric.FabricObject.ownDefaults.cornerStyle = "rect";
  fabric.FabricObject.ownDefaults.borderScaleFactor = 1.4;

  canvas.on("object:added", () => emitChange("Add object"));
  canvas.on("object:removed", () => emitChange("Delete object"));
  canvas.on("object:modified", (e) => {
    listener.guides?.([]);
    emitChange(e.action === "drag" ? "Move object" : "Modify object");
  });
  canvas.on("text:changed", () => emitChangeSoon("Edit text", 600));
  canvas.on("selection:created", () => listener.selection?.());
  canvas.on("selection:updated", () => listener.selection?.());
  canvas.on("selection:cleared", () => listener.selection?.());
  canvas.on("object:moving", (e) => handleMoving(e.target));
  canvas.on("mouse:move", (e) => {
    const p = canvas!.getScenePoint(e.e);
    listener.cursor?.({ x: Math.round(p.x), y: Math.round(p.y) });
  });

  canvas.on("mouse:down", (e) => onDrawDown(e));
  canvas.on("mouse:move", (e) => onDrawMove(e));
  canvas.on("mouse:up", () => onDrawUp());
  canvas.on("mouse:dblclick", (e) => {
    const t = e.target as any;
    if (t && (t instanceof fabric.Textbox || t instanceof fabric.IText) && !t.isEditing) {
      t.enterEditing();
      t.selectAll?.();
      canvas!.requestRenderAll();
    }
  });
  canvas.on("text:editing:exited", () => flushChange());

  applyToolToCanvas();
  return canvas;
}

export function disposeCanvas() {
  draft = null;
  origin = null;
  clearPending();
  pendingLabel = null;
  canvas?.dispose();
  canvas = null;
}


/* ------------------------------------------------------------------ */
/* Tools — click / drag to create                                      */
/* ------------------------------------------------------------------ */

export type Tool =
  | "select"
  | "text"
  | "rect"
  | "roundRect"
  | "circle"
  | "triangle"
  | "line"
  | "arrow"
  | "star"
  | "polygon"
  | "pen";

let tool: Tool = "select";
let draft: fabric.FabricObject | null = null;
let origin: { x: number; y: number } | null = null;
let penPoints: { x: number; y: number }[] = [];

export const getTool = () => tool;

function applyToolToCanvas() {
  if (!canvas) return;
  const select = tool === "select";
  canvas.selection = select;
  canvas.skipTargetFind = !select;
  canvas.defaultCursor = select ? "default" : "crosshair";
  canvas.hoverCursor = select ? "move" : "crosshair";
  canvas.requestRenderAll();
}

export function setTool(t: Tool) {
  tool = t;
  penPoints = [];
  if (t !== "select") canvas?.discardActiveObject();
  applyToolToCanvas();
  listener.tool?.(t);
  listener.selection?.();
}

const DRAW_BASE = {
  fill: "#0f6cbd",
  stroke: "#0a3f6f",
  strokeWidth: 1,
  objectCaching: false,
};

const starPoints = (r = 50) => {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.44;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    pts.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr });
  }
  return pts;
};

const hexPoints = (r = 50) => {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return pts;
};

function createDraft(p: { x: number; y: number }): fabric.FabricObject | null {
  const base = { ...DRAW_BASE, id: nextId(), left: p.x, top: p.y };
  switch (tool) {
    case "text":
      return new fabric.Textbox("", {
        ...base,
        name: "Text Box",
        fill: "#1f1f1f",
        stroke: undefined,
        strokeWidth: 0,
        width: 10,
        fontSize: 14,
        fontFamily: "Segoe UI",
      });
    case "rect":
      return new fabric.Rect({ ...base, name: "Rectangle", width: 1, height: 1 });
    case "roundRect":
      return new fabric.Rect({ ...base, name: "Rounded Rectangle", width: 1, height: 1, rx: 12, ry: 12 });
    case "circle":
      return new fabric.Ellipse({ ...base, name: "Ellipse", rx: 1, ry: 1 });
    case "triangle":
      return new fabric.Triangle({ ...base, name: "Triangle", width: 1, height: 1 });
    case "line":
      return new fabric.Line([p.x, p.y, p.x, p.y], {
        ...base,
        name: "Line",
        fill: undefined,
        stroke: "#1f1f1f",
        strokeWidth: 2,
      });
    case "arrow":
      return new fabric.Path("M 0 20 L 120 20 L 120 0 L 170 35 L 120 70 L 120 50 L 0 50 Z", {
        ...base,
        name: "Arrow",
      });
    case "star":
      return new fabric.Polygon(starPoints(), { ...base, name: "Star" });
    case "polygon":
      return new fabric.Polygon(hexPoints(), { ...base, name: "Hexagon" });
    default:
      return null;
  }
}

function sizeDraft(obj: fabric.FabricObject, a: { x: number; y: number }, b: { x: number; y: number }, uniform: boolean) {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  if (uniform) {
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * m;
    dy = Math.sign(dy || 1) * m;
  }
  const w = Math.abs(dx);
  const h = Math.abs(dy);
  const left = Math.min(a.x, a.x + dx);
  const top = Math.min(a.y, a.y + dy);

  if (obj instanceof fabric.Line) {
    obj.set({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    obj.setCoords();
    return;
  }
  if (obj instanceof fabric.Ellipse) {
    obj.set({ left, top, rx: Math.max(1, w / 2), ry: Math.max(1, h / 2) });
  } else if (obj instanceof fabric.Textbox) {
    obj.set({ left, top, width: Math.max(20, w) });
  } else if (obj instanceof fabric.Rect || obj instanceof fabric.Triangle) {
    obj.set({ left, top, width: Math.max(1, w), height: Math.max(1, h) });
  } else {
    const bw = (obj.width || 1) as number;
    const bh = (obj.height || 1) as number;
    obj.set({ left, top, scaleX: Math.max(0.01, w / bw), scaleY: Math.max(0.01, h / bh) });
  }
  obj.setCoords();
}

function onDrawDown(e: any) {
  if (!canvas || tool === "select") return;
  const p = canvas.getScenePoint(e.e);
  if (tool === "pen") {
    penPoints.push(p);
    if (penPoints.length === 1) {
      suspend = true;
      draft = new fabric.Polyline([p, p], {
        ...DRAW_BASE,
        id: nextId(),
        name: "Path",
        fill: undefined,
        stroke: "#1f1f1f",
        strokeWidth: 2,
        objectCaching: false,
      });
      canvas.add(draft);
    } else if (draft instanceof fabric.Polyline) {
      rebuildPolyline(draft, [...penPoints, p]);
    }
    canvas.requestRenderAll();
    return;
  }
  origin = p;
  draft = createDraft(p);
  if (draft) {
    suspend = true;
    canvas.add(draft);
    canvas.requestRenderAll();
  }
}

function rebuildPolyline(line: fabric.Polyline, pts: { x: number; y: number }[]) {
  line.set({ points: pts.map((q) => ({ ...q })) });
  line.setBoundingBox?.(true);
  line.setCoords();
}

function onDrawMove(e: any) {
  if (!canvas) return;
  if (tool === "pen" && draft instanceof fabric.Polyline && penPoints.length) {
    const p = canvas.getScenePoint(e.e);
    rebuildPolyline(draft, [...penPoints, p]);
    canvas.requestRenderAll();
    return;
  }
  if (!draft || !origin) return;
  const p = canvas.getScenePoint(e.e);
  sizeDraft(draft, origin, p, !!(e.e as MouseEvent).shiftKey);
  canvas.requestRenderAll();
}

function onDrawUp() {
  if (!canvas || tool === "pen") return;
  const obj = draft;
  const start = origin;
  draft = null;
  origin = null;
  if (!obj || !start) return;

  // A simple click (no drag) drops a sensible default-sized object.
  const tiny = obj instanceof fabric.Line
    ? Math.hypot((obj.x2 ?? 0) - (obj.x1 ?? 0), (obj.y2 ?? 0) - (obj.y1 ?? 0)) < 6
    : obj.getScaledWidth() < 6 || (tool !== "text" && obj.getScaledHeight() < 6);
  if (tiny) {
    if (obj instanceof fabric.Line) obj.set({ x2: start.x + 160, y2: start.y });
    else sizeDraft(obj, start, { x: start.x + (tool === "text" ? 240 : 160), y: start.y + (tool === "text" ? 60 : 110) }, false);
  }
  suspend = false;
  canvas.setActiveObject(obj);
  canvas.requestRenderAll();
  emitChange(`Draw ${obj.name ?? "object"}`);
  setTool("select");
  if (obj instanceof fabric.Textbox) {
    // let fabric finish its own mouse-up cycle before we take the caret
    setTimeout(() => {
      if (!canvas) return;
      canvas.setActiveObject(obj);
      obj.enterEditing();
      obj.hiddenTextarea?.focus();
      canvas.requestRenderAll();
    }, 0);
  }

}

/** Finish a pen path (Enter / Escape / double click). */
export function finishPen(close = false) {
  if (!canvas || !(draft instanceof fabric.Polyline)) {
    penPoints = [];
    return;
  }
  const line = draft;
  draft = null;
  if (penPoints.length < 2) {
    canvas.remove(line);
    penPoints = [];
    suspend = false;
    setTool("select");
    return;
  }
  rebuildPolyline(line, close ? [...penPoints, penPoints[0]] : penPoints);
  penPoints = [];
  suspend = false;
  canvas.setActiveObject(line);
  canvas.requestRenderAll();
  emitChange("Draw path");
  setTool("select");
}


/* ------------------------------------------------------------------ */
/* Snapping + smart guides                                             */
/* ------------------------------------------------------------------ */

function handleMoving(target?: fabric.FabricObject) {
  if (!canvas || !target) return;
  if (snapEnabled) {
    target.set({
      left: Math.round(target.left / gridSize) * gridSize,
      top: Math.round(target.top / gridSize) * gridSize,
    });
  }
  if (!smartGuides) return;

  const t = 5;
  const guides: Guide[] = [];
  const bounds = target.getBoundingRect();
  const cx = bounds.left + bounds.width / 2;
  const cy = bounds.top + bounds.height / 2;
  const pageCX = canvas.getWidth() / canvas.getZoom() / 2;
  const pageCY = canvas.getHeight() / canvas.getZoom() / 2;

  if (Math.abs(cx - pageCX) < t) {
    target.set({ left: target.left + (pageCX - cx) });
    guides.push({ orientation: "v", pos: pageCX });
  }
  if (Math.abs(cy - pageCY) < t) {
    target.set({ top: target.top + (pageCY - cy) });
    guides.push({ orientation: "h", pos: pageCY });
  }

  for (const o of canvas.getObjects()) {
    if (o === target) continue;
    const b = o.getBoundingRect();
    const ocx = b.left + b.width / 2;
    const ocy = b.top + b.height / 2;
    if (Math.abs(cx - ocx) < t) {
      target.set({ left: target.left + (ocx - cx) });
      guides.push({ orientation: "v", pos: ocx });
    }
    if (Math.abs(b.left - bounds.left) < t) guides.push({ orientation: "v", pos: b.left });
    if (Math.abs(cy - ocy) < t) {
      target.set({ top: target.top + (ocy - cy) });
      guides.push({ orientation: "h", pos: ocy });
    }
    if (Math.abs(b.top - bounds.top) < t) guides.push({ orientation: "h", pos: b.top });
  }
  listener.guides?.(guides.slice(0, 4));
}

/* ------------------------------------------------------------------ */
/* Page serialization                                                  */
/* ------------------------------------------------------------------ */

export function serialize(): unknown {
  if (!canvas) return { objects: [], background: "#ffffff" };
  return canvas.toObject(SERIALIZE_PROPS);
}

export async function loadPage(json: unknown, background: string) {
  if (!canvas) return;
  suspend = true;
  canvas.clear();
  if (json && (json as { objects?: unknown[] }).objects?.length) {
    await canvas.loadFromJSON(json);
  }
  canvas.backgroundColor = background;
  canvas.requestRenderAll();
  suspend = false;
}

export async function thumbnail(maxWidth = 150): Promise<string> {
  if (!canvas) return "";
  const zoom = canvas.getZoom();
  const w = canvas.getWidth() / zoom;
  return canvas.toDataURL({ format: "png", multiplier: maxWidth / w });
}

export function withSuspended(fn: () => void) {
  suspend = true;
  try {
    fn();
  } finally {
    suspend = false;
  }
}

/* ------------------------------------------------------------------ */
/* Object factory                                                      */
/* ------------------------------------------------------------------ */

export function specToObject(spec: Record<string, any>): fabric.FabricObject | null {
  const { kind, ...p } = spec;
  const common = { id: nextId(), objectCaching: false };
  switch (kind) {
    case "text":
      return new fabric.Textbox(p.text ?? "Text", {
        ...common,
        ...p,
        name: p.name ?? "Text",
        splitByGrapheme: false,
      });
    case "rect":
      return new fabric.Rect({ ...common, ...p, name: p.name ?? "Rectangle" });
    case "circle":
      return new fabric.Circle({ ...common, ...p, name: p.name ?? "Ellipse" });
    case "triangle":
      return new fabric.Triangle({ ...common, ...p, name: p.name ?? "Triangle" });
    case "line":
      return new fabric.Line(p.points, { ...common, ...p, name: p.name ?? "Line" });
    case "polygon":
      return new fabric.Polygon(p.points, { ...common, ...p, name: p.name ?? "Polygon" });
    case "path":
      return new fabric.Path(p.path, { ...common, ...p, name: p.name ?? "Path" });
    default:
      return null;
  }
}

export function addObject(obj: fabric.FabricObject, select = true) {
  if (!canvas) return;
  canvas.add(obj);
  if (select) canvas.setActiveObject(obj);
  canvas.requestRenderAll();
}

const center = () => {
  const c = canvas!;
  return { x: c.getWidth() / c.getZoom() / 2, y: c.getHeight() / c.getZoom() / 2 };
};

export function addTextBox(preset: "body" | "heading" | "header" | "footer" | "pageNumber" = "body") {
  if (!canvas) return;
  const c = center();
  const map = {
    body: { text: "Type your text here", fontSize: 14, top: c.y - 20, width: 260, fontWeight: "400" },
    heading: { text: "Heading", fontSize: 28, top: c.y - 40, width: 320, fontWeight: "700" },
    header: { text: "Document Header", fontSize: 11, top: 28, width: 300, fontWeight: "600" },
    footer: { text: "Document Footer", fontSize: 10, top: canvas.getHeight() / canvas.getZoom() - 46, width: 300, fontWeight: "400" },
    pageNumber: { text: "Page 1", fontSize: 10, top: canvas.getHeight() / canvas.getZoom() - 46, width: 80, fontWeight: "400" },
  } as const;
  const p = map[preset];
  const obj = new fabric.Textbox(p.text, {
    id: nextId(),
    name: preset === "body" ? "Text Box" : preset,
    left: c.x - p.width / 2,
    top: p.top,
    width: p.width,
    fontSize: p.fontSize,
    fontFamily: "Segoe UI",
    fontWeight: p.fontWeight,
    fill: "#1f1f1f",
    objectCaching: false,
  });
  addObject(obj);
}

export function addWordArt(text = "WordArt") {
  if (!canvas) return;
  const c = center();
  addObject(
    new fabric.Textbox(text, {
      id: nextId(),
      name: "WordArt",
      left: c.x - 160,
      top: c.y - 30,
      width: 320,
      fontSize: 54,
      fontWeight: "700",
      fontFamily: "Segoe UI",
      textAlign: "center",
      fill: "#0f6cbd",
      stroke: "#0a3f6f",
      strokeWidth: 1,
      shadow: new fabric.Shadow({ color: "rgba(0,0,0,0.35)", blur: 6, offsetX: 3, offsetY: 3 }),
      objectCaching: false,
    }),
  );
}

export type ShapeKind =
  | "rect"
  | "roundRect"
  | "circle"
  | "triangle"
  | "line"
  | "arrow"
  | "star"
  | "polygon";

export function addShape(kind: ShapeKind) {
  if (!canvas) return;
  const c = center();
  const base = {
    id: nextId(),
    fill: "#0f6cbd",
    stroke: "#0a3f6f",
    strokeWidth: 1,
    objectCaching: false,
  };
  let obj: fabric.FabricObject;
  switch (kind) {
    case "rect":
      obj = new fabric.Rect({ ...base, name: "Rectangle", left: c.x - 80, top: c.y - 50, width: 160, height: 100 });
      break;
    case "roundRect":
      obj = new fabric.Rect({ ...base, name: "Rounded Rectangle", left: c.x - 80, top: c.y - 50, width: 160, height: 100, rx: 14, ry: 14 });
      break;
    case "circle":
      obj = new fabric.Circle({ ...base, name: "Ellipse", left: c.x - 60, top: c.y - 60, radius: 60 });
      break;
    case "triangle":
      obj = new fabric.Triangle({ ...base, name: "Triangle", left: c.x - 70, top: c.y - 60, width: 140, height: 120 });
      break;
    case "line":
      obj = new fabric.Line([c.x - 100, c.y, c.x + 100, c.y], { ...base, name: "Line", fill: undefined, stroke: "#1f1f1f", strokeWidth: 2 });
      break;
    case "arrow":
      obj = new fabric.Path("M 0 20 L 120 20 L 120 0 L 170 35 L 120 70 L 120 50 L 0 50 Z", {
        ...base,
        name: "Arrow",
        left: c.x - 85,
        top: c.y - 35,
      });
      break;
    case "star": {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 70 : 30;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }
      obj = new fabric.Polygon(pts, { ...base, name: "Star", left: c.x - 70, top: c.y - 70 });
      break;
    }
    case "polygon": {
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        pts.push({ x: Math.cos(a) * 65, y: Math.sin(a) * 65 });
      }
      obj = new fabric.Polygon(pts, { ...base, name: "Hexagon", left: c.x - 65, top: c.y - 65 });
      break;
    }
  }
  addObject(obj!);
}

const ICON_PATHS: Record<string, string> = {
  Check: "M4 12 L9 17 L20 6",
  Star: "M12 2 L15 9 L22 9.5 L17 14 L18.5 21 L12 17.5 L5.5 21 L7 14 L2 9.5 L9 9 Z",
  Heart: "M12 21 C4 15 2 10 5.5 6.5 C8 4 11 5 12 7 C13 5 16 4 18.5 6.5 C22 10 20 15 12 21 Z",
  Mail: "M2 5 H22 V19 H2 Z M2 5 L12 13 L22 5",
  Phone: "M4 3 H9 L11 8 L8.5 10 C10 13 11 14 14 15.5 L16 13 L21 15 V20 C12 20 4 12 4 3 Z",
  Location: "M12 22 C12 22 20 14.5 20 9 A8 8 0 1 0 4 9 C4 14.5 12 22 12 22 Z M12 11 A2.5 2.5 0 1 1 12 6 A2.5 2.5 0 1 1 12 11 Z",
  Globe: "M12 2 A10 10 0 1 0 12 22 A10 10 0 1 0 12 2 M2 12 H22 M12 2 C15 6 15 18 12 22 C9 18 9 6 12 2",
  Calendar: "M3 5 H21 V21 H3 Z M3 10 H21 M8 3 V7 M16 3 V7",
  Clock: "M12 2 A10 10 0 1 0 12 22 A10 10 0 1 0 12 2 M12 6 V12 L16 14",
  Document: "M6 2 H15 L19 6 V22 H6 Z M15 2 V6 H19",
  Lightbulb: "M9 21 H15 M10 18 H14 M12 3 A6 6 0 0 1 15 14 V17 H9 V14 A6 6 0 0 1 12 3 Z",
  Trophy: "M7 4 H17 V10 A5 5 0 0 1 7 10 Z M7 5 H4 V7 A3 3 0 0 0 7 10 M17 5 H20 V7 A3 3 0 0 1 17 10 M10 15 H14 L15 20 H9 Z",
};

export const ICON_NAMES = Object.keys(ICON_PATHS);

export function addIcon(name: string) {
  if (!canvas) return;
  const c = center();
  const path = new fabric.Path(ICON_PATHS[name], {
    id: nextId(),
    name: `Icon: ${name}`,
    left: c.x - 32,
    top: c.y - 32,
    fill: "transparent",
    stroke: "#1f1f1f",
    strokeWidth: 1.6,
    strokeLineCap: "round",
    strokeLineJoin: "round",
    objectCaching: false,
  });
  path.scaleToWidth(64);
  addObject(path);
}

export async function addImageFromUrl(url: string) {
  if (!canvas) return;
  const img = await fabric.FabricImage.fromURL(url, { crossOrigin: "anonymous" });
  const maxW = (canvas.getWidth() / canvas.getZoom()) * 0.6;
  if (img.width > maxW) img.scaleToWidth(maxW);
  const c = center();
  img.set({
    id: nextId(),
    name: "Image",
    left: c.x - (img.getScaledWidth() ?? 0) / 2,
    top: c.y - (img.getScaledHeight() ?? 0) / 2,
  });
  addObject(img);
}

export function addTable(rows: number, cols: number) {
  if (!canvas) return;
  const c = center();
  const cw = 110;
  const ch = 32;
  const w = cols * cw;
  const h = rows * ch;
  const items: fabric.FabricObject[] = [];
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      items.push(
        new fabric.Rect({
          left: col * cw,
          top: r * ch,
          width: cw,
          height: ch,
          fill: r === 0 ? "#eef4fb" : "#ffffff",
          stroke: "#9aa4b0",
          strokeWidth: 1,
          objectCaching: false,
        }),
      );
      items.push(
        new fabric.Textbox(r === 0 ? `Header ${col + 1}` : "", {
          left: col * cw + 6,
          top: r * ch + 9,
          width: cw - 12,
          fontSize: 11,
          fontFamily: "Segoe UI",
          fontWeight: r === 0 ? "600" : "400",
          fill: "#1f1f1f",
          objectCaching: false,
        }),
      );
    }
  }
  const group = new fabric.Group(items, {
    id: nextId(),
    name: `Table ${rows}×${cols}`,
    left: c.x - w / 2,
    top: c.y - h / 2,
    subTargetCheck: true,
    interactive: true,
  });
  (group as any).nite = { type: "table", rows, cols };
  addObject(group);
}

export async function addQRCode(value: string) {
  const url = await QRCode.toDataURL(value || "https://nite.app", {
    margin: 1,
    width: 512,
    color: { dark: "#000000", light: "#ffffff" },
  });
  const img = await fabric.FabricImage.fromURL(url);
  img.scaleToWidth(140);
  const c = center();
  img.set({ id: nextId(), name: "QR Code", left: c.x - 70, top: c.y - 70 });
  (img as any).nite = { type: "qr", value };
  addObject(img);
}

export async function addBarcode(value: string) {
  const el = document.createElement("canvas");
  JsBarcode(el, value || "NITE-0001", {
    format: "CODE128",
    displayValue: true,
    fontSize: 16,
    height: 70,
    margin: 6,
  });
  const img = await fabric.FabricImage.fromURL(el.toDataURL("image/png"));
  img.scaleToWidth(200);
  const c = center();
  img.set({ id: nextId(), name: "Barcode", left: c.x - 100, top: c.y - 40 });
  (img as any).nite = { type: "barcode", value };
  addObject(img);
}

/* ------------------------------------------------------------------ */
/* Editing operations                                                  */
/* ------------------------------------------------------------------ */

export const activeObjects = () => canvas?.getActiveObjects() ?? [];
export const activeObject = () => canvas?.getActiveObject() ?? null;

export function updateActive(props: Record<string, unknown>, label = "Format") {
  if (!canvas) return;
  const objs = canvas.getActiveObjects();
  if (!objs.length) return;
  objs.forEach((o) => {
    o.set(props);
    o.setCoords();
    // text metrics have to be recalculated for the frame to reflow in place
    const t = o as unknown as { initDimensions?: () => void; dirty?: boolean };
    if (o.isType?.("textbox")) t.initDimensions?.();
    t.dirty = true;
  });
  canvas.requestRenderAll();
  // selection is deliberately left untouched: the user keeps editing the same
  // object across as many property changes as they like
  emitChangeSoon(label);
  listener.selection?.();
}


export function deleteSelection() {
  if (!canvas) return;
  const objs = canvas.getActiveObjects();
  if (!objs.length) return;
  suspend = true;
  objs.forEach((o) => canvas!.remove(o));
  canvas.discardActiveObject();
  suspend = false;
  canvas.requestRenderAll();
  emitChange("Delete");
}

export async function copySelection() {
  const obj = canvas?.getActiveObject();
  if (!obj) return;
  const cloned = await obj.clone(SERIALIZE_PROPS);
  clipboard = [cloned];
}

export async function cutSelection() {
  await copySelection();
  deleteSelection();
}

export async function pasteClipboard() {
  if (!canvas || !clipboard.length) return;
  suspend = true;
  for (const item of clipboard) {
    const cloned = await item.clone(SERIALIZE_PROPS);
    cloned.set({ id: nextId(), left: (cloned.left ?? 0) + 16, top: (cloned.top ?? 0) + 16 });
    if (cloned instanceof fabric.ActiveSelection) {
      cloned.canvas = canvas;
      cloned.forEachObject((o) => canvas!.add(o));
      cloned.setCoords();
    } else {
      canvas.add(cloned);
    }
    canvas.setActiveObject(cloned);
  }
  suspend = false;
  canvas.requestRenderAll();
  emitChange("Paste");
}

export async function duplicateSelection() {
  await copySelection();
  await pasteClipboard();
}

export function selectAll() {
  if (!canvas) return;
  const objs = canvas.getObjects().filter((o) => o.selectable !== false);
  if (!objs.length) return;
  canvas.discardActiveObject();
  const sel = new fabric.ActiveSelection(objs, { canvas });
  canvas.setActiveObject(sel);
  canvas.requestRenderAll();
}

export type AlignMode = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

export function align(mode: AlignMode) {
  if (!canvas) return;
  const objs = canvas.getActiveObjects();
  if (!objs.length) return;
  const pw = canvas.getWidth() / canvas.getZoom();
  const ph = canvas.getHeight() / canvas.getZoom();
  const multi = objs.length > 1;
  const bounds = objs.map((o) => o.getBoundingRect());
  const minL = Math.min(...bounds.map((b) => b.left));
  const maxR = Math.max(...bounds.map((b) => b.left + b.width));
  const minT = Math.min(...bounds.map((b) => b.top));
  const maxB = Math.max(...bounds.map((b) => b.top + b.height));

  objs.forEach((o) => {
    const b = o.getBoundingRect();
    switch (mode) {
      case "left":
        o.set({ left: o.left + ((multi ? minL : 0) - b.left) });
        break;
      case "right":
        o.set({ left: o.left + ((multi ? maxR : pw) - (b.left + b.width)) });
        break;
      case "hcenter":
        o.set({ left: o.left + ((multi ? (minL + maxR) / 2 : pw / 2) - (b.left + b.width / 2)) });
        break;
      case "top":
        o.set({ top: o.top + ((multi ? minT : 0) - b.top) });
        break;
      case "bottom":
        o.set({ top: o.top + ((multi ? maxB : ph) - (b.top + b.height)) });
        break;
      case "vcenter":
        o.set({ top: o.top + ((multi ? (minT + maxB) / 2 : ph / 2) - (b.top + b.height / 2)) });
        break;
    }
    o.setCoords();
  });
  canvas.requestRenderAll();
  emitChange("Align");
}

export function distribute(axis: "h" | "v") {
  if (!canvas) return;
  const objs = canvas.getActiveObjects();
  if (objs.length < 3) return;
  const sorted = [...objs].sort((a, b) =>
    axis === "h" ? a.getBoundingRect().left - b.getBoundingRect().left : a.getBoundingRect().top - b.getBoundingRect().top,
  );
  const first = sorted[0].getBoundingRect();
  const last = sorted[sorted.length - 1].getBoundingRect();
  const start = axis === "h" ? first.left : first.top;
  const end = axis === "h" ? last.left + last.width : last.top + last.height;
  const totalSize = sorted.reduce(
    (s, o) => s + (axis === "h" ? o.getBoundingRect().width : o.getBoundingRect().height),
    0,
  );
  const gap = (end - start - totalSize) / (sorted.length - 1);
  let cursor = start;
  sorted.forEach((o) => {
    const b = o.getBoundingRect();
    if (axis === "h") o.set({ left: o.left + (cursor - b.left) });
    else o.set({ top: o.top + (cursor - b.top) });
    cursor += (axis === "h" ? b.width : b.height) + gap;
    o.setCoords();
  });
  canvas.requestRenderAll();
  emitChange("Distribute");
}

export function order(mode: "front" | "back" | "forward" | "backward") {
  if (!canvas) return;
  const objs = canvas.getActiveObjects();
  objs.forEach((o) => {
    if (mode === "front") canvas!.bringObjectToFront(o);
    if (mode === "back") canvas!.sendObjectToBack(o);
    if (mode === "forward") canvas!.bringObjectForward(o);
    if (mode === "backward") canvas!.sendObjectBackwards(o);
  });
  canvas.requestRenderAll();
  emitChange("Reorder");
}

export function groupSelection() {
  if (!canvas) return;
  const active = canvas.getActiveObject();
  if (!(active instanceof fabric.ActiveSelection)) return;
  suspend = true;
  const items = active.getObjects();
  canvas.discardActiveObject();
  items.forEach((o) => canvas!.remove(o));
  const group = new fabric.Group(items, { id: nextId(), name: "Group" });
  canvas.add(group);
  canvas.setActiveObject(group);
  suspend = false;
  canvas.requestRenderAll();
  emitChange("Group");
}

export function ungroupSelection() {
  if (!canvas) return;
  const active = canvas.getActiveObject();
  if (!(active instanceof fabric.Group)) return;
  suspend = true;
  const items = active.removeAll();
  canvas.remove(active);
  items.forEach((o) => canvas!.add(o));
  canvas.setActiveObject(new fabric.ActiveSelection(items, { canvas }));
  suspend = false;
  canvas.requestRenderAll();
  emitChange("Ungroup");
}


export function setLocked(obj: fabric.FabricObject, locked: boolean) {
  obj.set({
    lockMovementX: locked,
    lockMovementY: locked,
    lockRotation: locked,
    lockScalingX: locked,
    lockScalingY: locked,
    selectable: !locked,
    evented: !locked,
    locked,
  } as any);
  canvas?.requestRenderAll();
  emitChange(locked ? "Lock layer" : "Unlock layer");
}

/* ------------------------------------------------------------------ */
/* Text helpers                                                        */
/* ------------------------------------------------------------------ */

export function toggleTextStyle(prop: "fontWeight" | "fontStyle" | "underline" | "linethrough") {
  const objs = activeObjects().filter((o) => o instanceof fabric.Textbox) as fabric.Textbox[];
  if (!objs.length) return;
  objs.forEach((o) => {
    if (prop === "fontWeight") o.set({ fontWeight: o.fontWeight === "700" || o.fontWeight === "bold" ? "400" : "700" });
    else if (prop === "fontStyle") o.set({ fontStyle: o.fontStyle === "italic" ? "normal" : "italic" });
    else o.set({ [prop]: !(o as any)[prop] } as any);
  });
  canvas?.requestRenderAll();
  emitChange("Text format");
  listener.selection?.();
}

export function applyList(kind: "bullet" | "number" | "none") {
  const objs = activeObjects().filter((o) => o instanceof fabric.Textbox) as fabric.Textbox[];
  objs.forEach((o) => {
    const lines = (o.text ?? "").split("\n").map((l) => l.replace(/^(\s*)([•]\s+|\d+\.\s+)/, "$1"));
    const next = lines.map((l, i) =>
      kind === "bullet" ? `•  ${l}` : kind === "number" ? `${i + 1}.  ${l}` : l,
    );
    o.set({ text: next.join("\n") });
  });
  canvas?.requestRenderAll();
  emitChange("List format");
}

/* ------------------------------------------------------------------ */
/* Image adjustments                                                   */
/* ------------------------------------------------------------------ */

export function applyImageFilters(brightness: number, contrast: number) {
  const objs = activeObjects().filter((o) => o instanceof fabric.FabricImage) as fabric.FabricImage[];
  objs.forEach((img) => {
    img.filters = [
      new fabric.filters.Brightness({ brightness }),
      new fabric.filters.Contrast({ contrast }),
    ];
    img.applyFilters();
  });
  canvas?.requestRenderAll();
  emitChange("Image adjust");
}

export function flipActive(axis: "x" | "y") {
  const objs = activeObjects();
  objs.forEach((o) => o.set(axis === "x" ? { flipX: !o.flipX } : { flipY: !o.flipY }));
  canvas?.requestRenderAll();
  emitChange("Flip");
}

export function cropToSelectionBox(ratio: number) {
  const img = activeObject();
  if (!(img instanceof fabric.FabricImage)) return;
  const w = img.width!;
  const h = img.height!;
  const targetH = w / ratio;
  if (targetH <= h) {
    img.set({ cropY: (h - targetH) / 2, height: targetH });
  } else {
    const targetW = h * ratio;
    img.set({ cropX: (w - targetW) / 2, width: targetW });
  }
  canvas?.requestRenderAll();
  emitChange("Crop");
}

/* ------------------------------------------------------------------ */
/* Engine bridge hooks                                                 */
/* ------------------------------------------------------------------ */

/** Re-render, push a history entry and refresh the selection-driven UI. */
export function commitChange(label = "Edit") {
  canvas?.requestRenderAll();
  emitChange(label);
  listener.selection?.();
}

/** Render + refresh panels without creating a history entry. */
export function refreshView() {
  canvas?.requestRenderAll();
  listener.selection?.();
}

/** Add an object built by one of the engines. */
export function insertObject(obj: fabric.FabricObject, label = "Insert", select = true) {
  if (!canvas) return;
  suspend = true;
  canvas.add(obj);
  if (select) canvas.setActiveObject(obj);
  suspend = false;
  commitChange(label);
}

/** Remove objects created/replaced by an engine operation. */
export function removeObjects(objs: fabric.FabricObject[]) {
  if (!canvas) return;
  suspend = true;
  objs.forEach((o) => canvas!.remove(o));
  canvas.discardActiveObject();
  suspend = false;
}
