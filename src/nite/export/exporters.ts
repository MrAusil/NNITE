import * as fabric from "fabric";
import { PDFDocument } from "pdf-lib";
import type { NiteDocument } from "../types";
import { pageDims } from "../store/editorStore";
import { serialize } from "../canvas/controller";

const download = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

/** Snapshot the live canvas into the document so exports always match the screen. */
export const syncedDoc = (doc: NiteDocument): NiteDocument => ({
  ...doc,
  pages: doc.pages.map((p) => (p.id === doc.activePageId ? { ...p, json: serialize() } : p)),
});

async function renderPage(doc: NiteDocument, index: number) {
  const { w, h } = pageDims(doc);
  const el = document.createElement("canvas");
  const canvas = new fabric.StaticCanvas(el, { width: w, height: h, backgroundColor: doc.background });
  const json = doc.pages[index]?.json as { objects?: unknown[] } | undefined;
  if (json?.objects?.length) await canvas.loadFromJSON(json);
  canvas.backgroundColor = doc.background;
  canvas.renderAll();
  return { canvas, w, h };
}

export async function pageDataURL(
  doc: NiteDocument,
  index: number,
  format: "png" | "jpeg" = "png",
  scale = 2,
) {
  const { canvas } = await renderPage(doc, index);
  const url = canvas.toDataURL({
    format,
    multiplier: scale,
    quality: format === "jpeg" ? 0.94 : 1,
  });
  canvas.dispose();
  return url;
}

export async function pageSVG(doc: NiteDocument, index: number) {
  const { canvas } = await renderPage(doc, index);
  const svg = canvas.toSVG();
  canvas.dispose();
  return svg;
}

export async function exportPDF(doc: NiteDocument, opts: { scale?: number } = {}) {
  const src = syncedDoc(doc);
  const { w, h } = pageDims(src);
  const pdf = await PDFDocument.create();
  pdf.setTitle(src.name);
  pdf.setProducer("NITE — Next Intelligent Text & Illustration Editor");
  for (let i = 0; i < src.pages.length; i++) {
    const url = await pageDataURL(src, i, "png", opts.scale ?? 3);
    const png = await pdf.embedPng(url);
    const page = pdf.addPage([w, h]);
    page.drawImage(png, { x: 0, y: 0, width: w, height: h });
  }
  const bytes = await pdf.save();
  download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${src.name}.pdf`);
}

export async function exportImage(
  doc: NiteDocument,
  format: "png" | "jpeg",
  index: number,
  scale = 2,
) {
  const src = syncedDoc(doc);
  const url = await pageDataURL(src, index, format, scale);
  const blob = await (await fetch(url)).blob();
  download(blob, `${src.name}-page-${index + 1}.${format === "jpeg" ? "jpg" : "png"}`);
}

export async function exportSVG(doc: NiteDocument, index: number) {
  const src = syncedDoc(doc);
  const svg = await pageSVG(src, index);
  download(new Blob([svg], { type: "image/svg+xml" }), `${src.name}-page-${index + 1}.svg`);
}

export function exportNiteFile(doc: NiteDocument) {
  const src = syncedDoc(doc);
  const payload = JSON.stringify({ format: "nite", version: 1, document: src }, null, 0);
  download(new Blob([payload], { type: "application/json" }), `${src.name}.nite`);
}

export async function printDocument(doc: NiteDocument, copies = 1) {
  const src = syncedDoc(doc);
  const { w, h } = pageDims(src);
  const urls: string[] = [];
  for (let i = 0; i < src.pages.length; i++) urls.push(await pageDataURL(src, i, "png", 3));
  const win = window.open("", "_blank", "width=900,height=1000");
  if (!win) return;
  const sheets = Array.from({ length: copies }, () => urls).flat();
  win.document.write(`<!doctype html><html><head><title>${src.name}</title><style>
    @page { size: ${w}pt ${h}pt; margin: 0 }
    html,body { margin:0; padding:0; background:#fff }
    img { width:${w}pt; height:${h}pt; display:block; page-break-after:always }
  </style></head><body>${sheets.map((u) => `<img src="${u}" />`).join("")}</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 600);
}
