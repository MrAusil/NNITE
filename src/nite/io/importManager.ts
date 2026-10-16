import type { NiteDocument } from "../types";
import { documentFromConverted, type ConvertedDocument } from "./convert/model";
import { parseDocx } from "./convert/docx";
import { parseOdt, parsePptx, parseXlsx } from "./convert/office";
import { parsePdf, type PdfImportMode } from "./convert/pdf";
import { convertHtml, convertMarkdown, convertPlainText, rtfToText } from "./convert/text";

/**
 * Universal Import Manager.
 *
 *   file → parser → ConvertedDocument → converter → NITE document model
 *
 * Adding a format only means adding a parser to the registry below; the
 * layout engine, editor and exporters are untouched.
 */

export type ImportKind =
  | "nite"
  | "word"
  | "pdf"
  | "text"
  | "markdown"
  | "html"
  | "rtf"
  | "odt"
  | "sheet"
  | "slides"
  | "image"
  | "vector"
  | "unsupported";

export interface ImportProgress {
  fraction: number;
  note: string;
}

export interface ImportOptions {
  pdfMode?: PdfImportMode;
  onProgress?: (p: ImportProgress) => void;
}

export interface ImportReport {
  kind: ImportKind;
  document: NiteDocument;
  pages: number;
  objects: number;
  warnings: string[];
  /** 0..100 fidelity estimate shown to the user */
  accuracy: number;
}

export const IMPORTABLE_EXTENSIONS = [
  "nite", "doc", "docx", "pdf", "txt", "rtf", "html", "htm", "md", "markdown",
  "odt", "csv", "tsv", "xlsx", "pptx", "svg", "png", "jpg", "jpeg", "webp",
  "gif", "bmp", "tif", "tiff", "ico", "eps", "ai",
];

export const OPEN_ACCEPT = IMPORTABLE_EXTENSIONS.map((e) => `.${e}`).join(",");

export const extensionOf = (name: string) => name.slice(name.lastIndexOf(".") + 1).toLowerCase();

export const kindOf = (name: string): ImportKind => {
  const ext = extensionOf(name);
  if (ext === "nite") return "nite";
  if (ext === "doc" || ext === "docx") return "word";
  if (ext === "pdf") return "pdf";
  if (ext === "rtf") return "rtf";
  if (ext === "odt") return "odt";
  if (ext === "md" || ext === "markdown") return "markdown";
  if (ext === "html" || ext === "htm") return "html";
  if (ext === "txt") return "text";
  if (ext === "csv" || ext === "tsv" || ext === "xlsx") return "sheet";
  if (ext === "pptx") return "slides";
  if (ext === "svg" || ext === "eps" || ext === "ai") return "vector";
  if (["png", "jpg", "jpeg", "webp", "gif", "bmp", "tif", "tiff", "ico"].includes(ext)) return "image";
  return "unsupported";
};

export const needsPdfModeChoice = (name: string) => kindOf(name) === "pdf";

const readText = (file: File) => file.text();

const readDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error(`Could not read ${file.name}`));
    r.readAsDataURL(file);
  });

/** Full-resolution image import — never downscaled, transparency preserved. */
async function convertImage(file: File): Promise<ConvertedDocument> {
  const src = await readDataUrl(file);
  const dims = await new Promise<{ w: number; h: number }>((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = src;
  });
  if (!dims.w) throw new Error(`${file.name} could not be decoded as an image`);
  const warnings: string[] = [];
  const ext = extensionOf(file.name);
  if (ext === "tif" || ext === "tiff") warnings.push("TIFF support depends on the browser decoder");
  return {
    title: file.name.replace(/\.[^.]+$/, ""),
    blocks: [{ type: "image", src, width: dims.w, height: dims.h, name: file.name }],
    pageSize: { name: "Custom", width: Math.min(2000, dims.w), height: Math.min(2000, dims.h) },
    orientation: dims.w > dims.h ? "landscape" : "portrait",
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
    warnings,
    accuracy: 1,
  };
}

async function convertVector(file: File): Promise<ConvertedDocument> {
  const ext = extensionOf(file.name);
  const warnings: string[] = [];
  let svg = "";
  if (ext === "svg") svg = await readText(file);
  else {
    /* EPS / AI: many files embed an SVG or PDF payload — best effort. */
    const raw = await readText(file);
    const embedded = /<svg[\s\S]*<\/svg>/i.exec(raw)?.[0];
    if (embedded) {
      svg = embedded;
      warnings.push(`${file.name} was imported from its embedded SVG payload`);
    } else {
      throw new Error(
        `${file.name} uses a PostScript payload NITE cannot convert. Save it as SVG or PDF and import again.`,
      );
    }
  }
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1]?.split(/[\s,]+/).map(Number);
  const w = viewBox?.[2] || Number(/width="([\d.]+)/.exec(svg)?.[1]) || 595;
  const h = viewBox?.[3] || Number(/height="([\d.]+)/.exec(svg)?.[1]) || 842;
  return {
    title: file.name.replace(/\.[^.]+$/, ""),
    blocks: [
      {
        type: "raw",
        fullPage: true,
        spec: {
          type: "Image",
          src: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`,
          left: 0,
          top: 0,
          name: file.name,
        },
      },
    ],
    pageSize: { name: "Custom", width: Math.round(w), height: Math.round(h) },
    orientation: w > h ? "landscape" : "portrait",
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
    warnings,
    accuracy: 0.9,
  };
}

function convertDelimited(raw: string, name: string): ConvertedDocument {
  const sep = raw.includes("\t") ? "\t" : ",";
  const rows = raw
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => l.trim().length)
    .map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, "").trim()));
  if (!rows.length) throw new Error(`${name} is empty`);
  return {
    title: name.replace(/\.[^.]+$/, ""),
    blocks: [
      { type: "heading", level: 2, runs: [{ text: name.replace(/\.[^.]+$/, "") }] },
      { type: "table", rows: rows.slice(0, 400).map((r) => r.slice(0, 12)), header: true },
    ],
    warnings: rows.length > 400 ? ["Only the first 400 rows were imported"] : [],
    accuracy: 1,
  };
}

const countObjects = (doc: NiteDocument) =>
  doc.pages.reduce((n, p) => n + (((p.json as { objects?: unknown[] })?.objects?.length) ?? 0), 0);

/**
 * Convert any supported file into an editable NITE document.
 * `.nite` packages are handled by the caller (the store owns that path).
 */
export async function importAsDocument(
  file: File,
  base: NiteDocument,
  opts: ImportOptions = {},
): Promise<ImportReport> {
  const kind = kindOf(file.name);
  const progress = (fraction: number, note: string) => opts.onProgress?.({ fraction, note });
  progress(0.05, `Reading ${file.name}`);

  let conv: ConvertedDocument;
  switch (kind) {
    case "word": {
      if (extensionOf(file.name) === "doc")
        throw new Error(
          "Legacy .doc files are not supported. Open the file in Word and save it as .docx, then import again.",
        );
      progress(0.25, "Converting Word content");
      conv = await parseDocx(file);
      break;
    }
    case "pdf":
      progress(0.15, "Parsing PDF");
      conv = await parsePdf(file, opts.pdfMode ?? "editable", (f, note) => progress(0.15 + f * 0.7, note));
      break;
    case "odt":
      progress(0.3, "Converting OpenDocument text");
      conv = await parseOdt(file);
      break;
    case "slides":
      progress(0.3, "Converting slides");
      conv = await parsePptx(file);
      break;
    case "sheet":
      progress(0.3, "Converting table data");
      conv =
        extensionOf(file.name) === "xlsx"
          ? await parseXlsx(file)
          : convertDelimited(await readText(file), file.name);
      break;
    case "html":
      conv = convertHtml(await readText(file), file.name);
      break;
    case "markdown":
      conv = convertMarkdown(await readText(file), file.name);
      break;
    case "rtf":
      conv = convertPlainText(rtfToText(await readText(file)), file.name, [
        "RTF tables and images are imported as text",
      ]);
      break;
    case "text":
      conv = convertPlainText(await readText(file), file.name);
      break;
    case "image":
      progress(0.4, "Decoding image at full resolution");
      conv = await convertImage(file);
      break;
    case "vector":
      progress(0.4, "Converting vector artwork");
      conv = await convertVector(file);
      break;
    default:
      throw new Error(`NITE cannot import ${file.name} (unsupported file type)`);
  }

  progress(0.9, "Laying out pages");
  if (!conv.blocks.length) throw new Error(`${file.name} contained no importable content`);
  const document = documentFromConverted(conv, base);
  progress(1, "Done");

  return {
    kind,
    document,
    pages: document.pages.length,
    objects: countObjects(document),
    warnings: conv.warnings,
    accuracy: Math.round(conv.accuracy * 100),
  };
}
