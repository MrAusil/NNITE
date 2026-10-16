import * as fabric from "fabric";
import { unzipSync, strFromU8 } from "fflate";
import * as C from "../canvas/controller";
import * as B from "../engine/bridge";

/**
 * Import pipeline — PNG / JPEG / SVG / PDF (placed) / TXT / RTF / DOCX / CSV.
 * Every importer returns a human readable description of what it inserted so
 * the UI can report it, and throws a meaningful Error when a file is unusable.
 */

export const IMPORT_ACCEPT =
  ".png,.jpg,.jpeg,.webp,.gif,.svg,.pdf,.txt,.md,.rtf,.docx,.csv,.tsv,image/*";

const readText = (file: File) => file.text();
const readDataURL = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error(`Could not read ${file.name}`));
    r.readAsDataURL(file);
  });

const extension = (name: string) => name.slice(name.lastIndexOf(".") + 1).toLowerCase();

/* ------------------------------------------------------------------ */
/* Text extraction                                                     */
/* ------------------------------------------------------------------ */

/** Strip RTF control words / groups down to readable text. */
export function rtfToText(rtf: string): string {
  return rtf
    .replace(/\\'([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\par[d]?\b/g, "\n")
    .replace(/\\line\b/g, "\n")
    .replace(/\\tab\b/g, "\t")
    .replace(/\{\\\*[^{}]*\}/g, "")
    .replace(/\\[a-z]+-?\d* ?/gi, "")
    .replace(/[{}]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Basic DOCX text extraction — reads word/document.xml out of the package. */
export async function docxToText(file: File): Promise<string> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new Error(`${file.name} is not a readable .docx package`);
  }
  const xml = entries["word/document.xml"];
  if (!xml) throw new Error(`${file.name} does not contain any document text`);
  return strFromU8(xml)
    .replace(/<w:tab[^>]*\/>/g, "\t")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<w:br[^>]*\/>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ------------------------------------------------------------------ */
/* Placement helpers                                                   */
/* ------------------------------------------------------------------ */

const pageBox = () => {
  const c = C.getCanvas();
  if (!c) return { w: 595, h: 842 };
  return { w: c.getWidth() / c.getZoom(), h: c.getHeight() / c.getZoom() };
};

/** Place plain text as a body text frame on the current page. */
export function placeText(text: string, name = "Imported text") {
  const { w } = pageBox();
  const box = new fabric.Textbox(text, {
    left: 56,
    top: 56,
    width: Math.max(200, w - 112),
    fontSize: 12,
    lineHeight: 1.35,
    fontFamily: "Segoe UI",
    fill: "#1f1f1f",
  });
  (box as unknown as Record<string, unknown>).name = name;
  C.insertObject(box, "Import text");
}

/** Parse CSV / TSV into a real, editable NITE table. */
export function placeTable(raw: string, delimiter?: string) {
  const sep = delimiter ?? (raw.includes("\t") ? "\t" : ",");
  const rows = raw
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => l.trim().length)
    .map((l) => l.split(sep));
  if (!rows.length) throw new Error("The data file is empty");
  const cols = Math.min(12, Math.max(...rows.map((r) => r.length)));
  const count = Math.min(60, rows.length);
  if (!B.insertTable(count, cols)) throw new Error("Could not create the table");
  B.tableFill(rows.slice(0, count).map((r) => r.slice(0, cols).join("\t")).join("\n"));
  return { rows: count, cols };
}

async function placeSVG(file: File) {
  const text = await readText(file);
  const parsed = await fabric.loadSVGFromString(text);
  const objects = (parsed.objects ?? []).filter(Boolean) as fabric.FabricObject[];
  if (!objects.length) throw new Error(`${file.name} contains no drawable shapes`);
  const group = fabric.util.groupSVGElements(objects, parsed.options);
  (group as unknown as Record<string, unknown>).name = file.name;
  group.set({ left: 60, top: 60 });
  C.insertObject(group as fabric.FabricObject, "Import SVG");
}

/**
 * PDFs are placed as linked assets: a labelled frame keeps the document
 * layout intact and records the source so it can be relinked or exported.
 */
async function placePDF(file: File) {
  const url = await readDataURL(file);
  const { w } = pageBox();
  const width = Math.min(360, w - 112);
  const frame = new fabric.Rect({
    left: 56,
    top: 56,
    width,
    height: width * 1.414,
    fill: "#f4f6f8",
    stroke: "#8a8f98",
    strokeDashArray: [6, 4],
    strokeWidth: 1,
  });
  const label = new fabric.Textbox(`PDF placed\n${file.name}`, {
    left: 56,
    top: 56 + width * 0.7,
    width,
    fontSize: 12,
    textAlign: "center",
    fill: "#3b4048",
  });
  const group = new fabric.Group([frame, label], { left: 56, top: 56 });
  (group as unknown as Record<string, unknown>).name = file.name;
  (group as unknown as Record<string, unknown>).nite = { type: "pdf-placement", src: url };
  C.insertObject(group, "Place PDF");
  return url;
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export interface ImportResult {
  kind: "image" | "svg" | "pdf" | "text" | "table";
  message: string;
  /** data URL for files that should also be registered in the Asset panel */
  assetUrl?: string;
}

export async function importFile(file: File): Promise<ImportResult> {
  const ext = extension(file.name);

  if (ext === "svg") {
    await placeSVG(file);
    return { kind: "svg", message: `Imported ${file.name}` };
  }
  if (file.type.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif", "bmp"].includes(ext)) {
    const url = await readDataURL(file);
    await C.addImageFromUrl(url);
    return { kind: "image", message: `Imported ${file.name}`, assetUrl: url };
  }
  if (ext === "pdf") {
    const url = await placePDF(file);
    return { kind: "pdf", message: `Placed ${file.name}`, assetUrl: url };
  }
  if (ext === "csv" || ext === "tsv") {
    const { rows, cols } = placeTable(await readText(file));
    return { kind: "table", message: `Imported ${rows}×${cols} table from ${file.name}` };
  }
  if (ext === "docx") {
    const text = await docxToText(file);
    if (!text) throw new Error(`${file.name} contains no text`);
    placeText(text, file.name);
    return { kind: "text", message: `Imported text from ${file.name}` };
  }
  if (ext === "rtf") {
    const text = rtfToText(await readText(file));
    if (!text) throw new Error(`${file.name} contains no text`);
    placeText(text, file.name);
    return { kind: "text", message: `Imported text from ${file.name}` };
  }
  if (ext === "txt" || ext === "md" || file.type.startsWith("text/")) {
    const text = await readText(file);
    if (!text.trim()) throw new Error(`${file.name} is empty`);
    placeText(text, file.name);
    return { kind: "text", message: `Imported text from ${file.name}` };
  }

  throw new Error(`NITE cannot import ${file.name} (unsupported file type)`);
}
