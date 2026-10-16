import * as fabric from "fabric";
import { PDFDocument } from "pdf-lib";
import type { NiteDocument } from "../types";
import { pageDims } from "../store/editorStore";
import { syncedDoc } from "./exporters";

/**
 * Professional export pipeline — DPI-aware rasterising, bleed, crop /
 * registration marks, page ranges, batch export and reusable presets.
 * Additive: the original exporters remain the quick-export path.
 */

export type RasterFormat = "png" | "jpeg" | "webp";
export type PageRangeMode = "all" | "current" | "range" | "selection";

export interface ExportSettings {
  format: RasterFormat | "pdf" | "svg";
  dpi: number;
  quality: number;
  transparent: boolean;
  bleed: number;
  cropMarks: boolean;
  bleedMarks: boolean;
  registrationMarks: boolean;
  markLength: number;
  markOffset: number;
  rangeMode: PageRangeMode;
  /** 1-based page list, used when rangeMode === "range" */
  pages: string;
  colorMode: "rgb" | "grayscale";
}

export const DEFAULT_EXPORT: ExportSettings = {
  format: "pdf",
  dpi: 300,
  quality: 0.95,
  transparent: false,
  bleed: 0,
  cropMarks: false,
  bleedMarks: false,
  registrationMarks: false,
  markLength: 18,
  markOffset: 6,
  rangeMode: "all",
  pages: "",
  colorMode: "rgb",
};

export interface ExportPreset {
  id: string;
  name: string;
  settings: ExportSettings;
}

export const BUILT_IN_PRESETS: ExportPreset[] = [
  { id: "screen", name: "Screen PDF (150 DPI)", settings: { ...DEFAULT_EXPORT, dpi: 150 } },
  { id: "print", name: "Print PDF (300 DPI)", settings: { ...DEFAULT_EXPORT, dpi: 300 } },
  {
    id: "press",
    name: "Press PDF (600 DPI, marks + bleed)",
    settings: {
      ...DEFAULT_EXPORT,
      dpi: 600,
      bleed: 9,
      cropMarks: true,
      bleedMarks: true,
      registrationMarks: true,
    },
  },
  {
    id: "web-png",
    name: "Web PNG (transparent, 144 DPI)",
    settings: { ...DEFAULT_EXPORT, format: "png", dpi: 144, transparent: true },
  },
  {
    id: "social",
    name: "Social JPEG (1200 DPI equivalent crop)",
    settings: { ...DEFAULT_EXPORT, format: "jpeg", dpi: 300, quality: 0.92 },
  },
];

const PRESET_KEY = "nite:export-presets";

export const readPresets = (): ExportPreset[] => {
  if (typeof localStorage === "undefined") return BUILT_IN_PRESETS;
  try {
    const custom = JSON.parse(localStorage.getItem(PRESET_KEY) ?? "[]") as ExportPreset[];
    return [...BUILT_IN_PRESETS, ...custom];
  } catch {
    return BUILT_IN_PRESETS;
  }
};

export const savePreset = (preset: ExportPreset) => {
  if (typeof localStorage === "undefined") return;
  const custom = readPresets().filter((p) => !BUILT_IN_PRESETS.some((b) => b.id === p.id));
  localStorage.setItem(PRESET_KEY, JSON.stringify([...custom.filter((p) => p.id !== preset.id), preset]));
};

export const deletePreset = (id: string) => {
  if (typeof localStorage === "undefined") return;
  const custom = readPresets().filter((p) => !BUILT_IN_PRESETS.some((b) => b.id === p.id) && p.id !== id);
  localStorage.setItem(PRESET_KEY, JSON.stringify(custom));
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const download = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

/** DPI → fabric multiplier (documents are measured in 72 dpi points). */
export const dpiScale = (dpi: number) => Math.max(0.1, dpi / 72);

export function resolvePages(doc: NiteDocument, settings: ExportSettings): number[] {
  const all = doc.pages.map((_, i) => i);
  switch (settings.rangeMode) {
    case "current":
      return [Math.max(0, doc.pages.findIndex((p) => p.id === doc.activePageId))];
    case "range": {
      const set = new Set<number>();
      settings.pages.split(",").forEach((part) => {
        const [a, b] = part.split("-").map((n) => parseInt(n.trim(), 10));
        if (Number.isNaN(a)) return;
        const from = a - 1;
        const to = Number.isNaN(b) ? from : b - 1;
        for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
          if (i >= 0 && i < doc.pages.length) set.add(i);
        }
      });
      return set.size ? [...set].sort((x, y) => x - y) : all;
    }
    default:
      return all;
  }
}

async function renderStatic(doc: NiteDocument, index: number, transparent: boolean) {
  const { w, h } = pageDims(doc);
  const el = document.createElement("canvas");
  const canvas = new fabric.StaticCanvas(el, {
    width: w,
    height: h,
    backgroundColor: transparent ? "" : doc.background,
  });
  const json = doc.pages[index]?.json as { objects?: unknown[] } | undefined;
  if (json?.objects?.length) await canvas.loadFromJSON(json);
  canvas.backgroundColor = transparent ? "" : doc.background;
  canvas.renderAll();
  return { canvas, w, h };
}

function drawMarks(
  ctx: CanvasRenderingContext2D,
  pad: number,
  pageW: number,
  pageH: number,
  scale: number,
  settings: ExportSettings,
) {
  const len = settings.markLength * scale;
  const off = settings.markOffset * scale;
  const bleed = settings.bleed * scale;
  ctx.save();
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = Math.max(1, 0.5 * scale);

  const trim = { l: pad, t: pad, r: pad + pageW, b: pad + pageH };
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  if (settings.cropMarks) {
    [
      [trim.l, trim.t, -1, -1],
      [trim.r, trim.t, 1, -1],
      [trim.l, trim.b, -1, 1],
      [trim.r, trim.b, 1, 1],
    ].forEach(([x, y, sx, sy]) => {
      line(x + sx * off, y, x + sx * (off + len), y);
      line(x, y + sy * off, x, y + sy * (off + len));
    });
  }

  if (settings.bleedMarks && bleed > 0) {
    ctx.setLineDash([4 * scale, 3 * scale]);
    ctx.strokeRect(trim.l - bleed, trim.t - bleed, pageW + bleed * 2, pageH + bleed * 2);
    ctx.setLineDash([]);
  }

  if (settings.registrationMarks) {
    const r = 6 * scale;
    const targets = [
      [trim.l + pageW / 2, trim.t - off - len / 2],
      [trim.l + pageW / 2, trim.b + off + len / 2],
      [trim.l - off - len / 2, trim.t + pageH / 2],
      [trim.r + off + len / 2, trim.t + pageH / 2],
    ];
    targets.forEach(([x, y]) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      line(x - r * 1.8, y, x + r * 1.8, y);
      line(x, y - r * 1.8, x, y + r * 1.8);
    });
  }
  ctx.restore();
}

function toGrayscale(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const v = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(data, 0, 0);
}

/** Render one page with bleed and printer marks baked in. */
export async function renderPageWithMarks(
  doc: NiteDocument,
  index: number,
  settings: ExportSettings,
): Promise<{ dataURL: string; width: number; height: number }> {
  const scale = dpiScale(settings.dpi);
  const { canvas, w, h } = await renderStatic(doc, index, settings.transparent);
  const pageURL = canvas.toDataURL({ format: "png", multiplier: scale });
  canvas.dispose();

  const marks = settings.cropMarks || settings.bleedMarks || settings.registrationMarks;
  const padPt = marks ? settings.bleed + settings.markOffset + settings.markLength + 6 : 0;
  const pad = padPt * scale;
  const out = document.createElement("canvas");
  out.width = Math.round(w * scale + pad * 2);
  out.height = Math.round(h * scale + pad * 2);
  const ctx = out.getContext("2d")!;
  if (!settings.transparent) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
  }
  const img = new Image();
  img.src = pageURL;
  await img.decode();
  ctx.drawImage(img, pad, pad, w * scale, h * scale);
  if (marks) drawMarks(ctx, pad, w * scale, h * scale, scale, settings);
  if (settings.colorMode === "grayscale") toGrayscale(ctx, out.width, out.height);

  const mime = settings.format === "jpeg" ? "image/jpeg" : settings.format === "webp" ? "image/webp" : "image/png";
  return {
    dataURL: out.toDataURL(mime, settings.quality),
    width: out.width / scale,
    height: out.height / scale,
  };
}

/* ------------------------------------------------------------------ */
/* Export entry points                                                 */
/* ------------------------------------------------------------------ */

export async function exportProPDF(doc: NiteDocument, settings: ExportSettings) {
  const src = syncedDoc(doc);
  const indexes = resolvePages(src, settings);
  const pdf = await PDFDocument.create();
  pdf.setTitle(src.name);
  pdf.setProducer("NITE — Next Intelligent Text & Illustration Editor");
  pdf.setCreator("NITE 1.0");
  for (const i of indexes) {
    const { dataURL, width, height } = await renderPageWithMarks(src, i, {
      ...settings,
      format: "png",
      transparent: false,
    });
    const png = await pdf.embedPng(dataURL);
    const page = pdf.addPage([width, height]);
    page.drawImage(png, { x: 0, y: 0, width, height });
  }
  const bytes = await pdf.save();
  download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${src.name}-${settings.dpi}dpi.pdf`);
  return indexes.length;
}

export async function exportProRaster(doc: NiteDocument, settings: ExportSettings) {
  const src = syncedDoc(doc);
  const indexes = resolvePages(src, settings);
  const format = (settings.format === "pdf" || settings.format === "svg" ? "png" : settings.format) as RasterFormat;
  for (const i of indexes) {
    const { dataURL } = await renderPageWithMarks(src, i, { ...settings, format });
    const blob = await (await fetch(dataURL)).blob();
    const ext = format === "jpeg" ? "jpg" : format;
    download(blob, `${src.name}-page-${i + 1}-${settings.dpi}dpi.${ext}`);
  }
  return indexes.length;
}

export async function exportProSVG(doc: NiteDocument, settings: ExportSettings) {
  const src = syncedDoc(doc);
  const indexes = resolvePages(src, settings);
  for (const i of indexes) {
    const { canvas } = await renderStatic(src, i, settings.transparent);
    const svg = canvas.toSVG();
    canvas.dispose();
    download(new Blob([svg], { type: "image/svg+xml" }), `${src.name}-page-${i + 1}.svg`);
  }
  return indexes.length;
}

export async function runExport(doc: NiteDocument, settings: ExportSettings) {
  if (settings.format === "pdf") return exportProPDF(doc, settings);
  if (settings.format === "svg") return exportProSVG(doc, settings);
  return exportProRaster(doc, settings);
}

/** Export the current selection as a tightly cropped raster image. */
export async function exportSelection(doc: NiteDocument, settings: ExportSettings, canvas: fabric.Canvas | null) {
  const objects = canvas?.getActiveObjects() ?? [];
  if (!canvas || !objects.length) return 0;
  const scale = dpiScale(settings.dpi);
  const bounds = objects.map((o) => o.getBoundingRect());
  const left = Math.min(...bounds.map((b) => b.left));
  const top = Math.min(...bounds.map((b) => b.top));
  const right = Math.max(...bounds.map((b) => b.left + b.width));
  const bottom = Math.max(...bounds.map((b) => b.top + b.height));
  const format = (settings.format === "pdf" || settings.format === "svg" ? "png" : settings.format) as RasterFormat;
  const url = canvas.toDataURL({
    format: format === "webp" ? "png" : format,
    multiplier: scale,
    left,
    top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
    quality: settings.quality,
  });
  const blob = await (await fetch(url)).blob();
  download(blob, `${doc.name}-selection.${format === "jpeg" ? "jpg" : format}`);
  return 1;
}

/* ------------------------------------------------------------------ */
/* Print engine                                                        */
/* ------------------------------------------------------------------ */

export interface PrintSettings {
  copies: number;
  collate: boolean;
  duplex: boolean;
  scale: number;
  colorMode: "rgb" | "grayscale";
  rangeMode: PageRangeMode;
  pages: string;
  cropMarks: boolean;
  registrationMarks: boolean;
  bleed: number;
  paper: { name: string; width: number; height: number };
  dpi: number;
}

export const DEFAULT_PRINT: PrintSettings = {
  copies: 1,
  collate: true,
  duplex: false,
  scale: 1,
  colorMode: "rgb",
  rangeMode: "all",
  pages: "",
  cropMarks: false,
  registrationMarks: false,
  bleed: 0,
  paper: { name: "A4", width: 595, height: 842 },
  dpi: 300,
};

export const PAPER_PRESETS = [
  { name: "A4", width: 595, height: 842 },
  { name: "A5", width: 420, height: 595 },
  { name: "A3", width: 842, height: 1191 },
  { name: "Letter", width: 612, height: 792 },
  { name: "Legal", width: 612, height: 1008 },
  { name: "Tabloid", width: 792, height: 1224 },
];

/** Rasterise every page selected for print — also used by the print preview. */
export async function printSheets(doc: NiteDocument, settings: PrintSettings) {
  const src = syncedDoc(doc);
  const exportSettings: ExportSettings = {
    ...DEFAULT_EXPORT,
    dpi: settings.dpi,
    bleed: settings.bleed,
    cropMarks: settings.cropMarks,
    registrationMarks: settings.registrationMarks,
    bleedMarks: settings.bleed > 0,
    colorMode: settings.colorMode,
    rangeMode: settings.rangeMode,
    pages: settings.pages,
    format: "png",
  };
  const indexes = resolvePages(src, exportSettings);
  const sheets: string[] = [];
  for (const i of indexes) {
    const { dataURL } = await renderPageWithMarks(src, i, exportSettings);
    sheets.push(dataURL);
  }
  return sheets;
}

export async function printPro(doc: NiteDocument, settings: PrintSettings) {
  const sheets = await printSheets(doc, settings);
  if (!sheets.length) return 0;
  const { width, height } = settings.paper;
  const ordered = settings.collate
    ? Array.from({ length: settings.copies }, () => sheets).flat()
    : sheets.flatMap((s) => Array.from({ length: settings.copies }, () => s));
  const win = window.open("", "_blank", "width=900,height=1000");
  if (!win) return 0;
  const pct = Math.round(settings.scale * 100);
  win.document.write(`<!doctype html><html><head><title>${doc.name}</title><style>
    @page { size: ${width}pt ${height}pt; margin: 0 }
    html,body { margin:0; padding:0; background:#fff }
    img { width:${pct}%; display:block; margin:0 auto; page-break-after:always;
          filter:${settings.colorMode === "grayscale" ? "grayscale(1)" : "none"} }
  </style></head><body>${ordered.map((u) => `<img src="${u}" />`).join("")}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 700);
  return ordered.length;
}
