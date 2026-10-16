import {
  AlignmentType,
  Document as DocxDocument,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun as DocxTextRun,
  WidthType,
} from "docx";
import type { NiteDocument } from "../types";
import { pageDims } from "../store/editorStore";
import { syncedDoc, pageDataURL } from "./exporters";

/**
 * Document-level exports: DOCX, HTML, Markdown, TXT, RTF, CSV, ODT, WEBP.
 * Content is read back out of the page object model so structure (headings,
 * paragraphs, tables, images) survives the round trip.
 */

const download = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

interface RawObject {
  type?: string;
  text?: string;
  left?: number;
  top?: number;
  width?: number;
  fontSize?: number;
  fontWeight?: string | number;
  fontStyle?: string;
  underline?: boolean;
  fontFamily?: string;
  textAlign?: string;
  fill?: string;
  src?: string;
  scaleX?: number;
  scaleY?: number;
  height?: number;
  objects?: RawObject[];
}

export interface ExtractedItem {
  kind: "heading" | "paragraph" | "image";
  level?: 1 | 2 | 3;
  text?: string;
  src?: string;
  width?: number;
  align?: string;
  bold?: boolean;
  italic?: boolean;
  font?: string;
  size?: number;
  left: number;
  top: number;
}

const isText = (o: RawObject) => /text|Text/.test(o.type ?? "") && typeof o.text === "string";

/** Read a page's structure back out of its serialized objects. */
export function extractPage(doc: NiteDocument, index: number): ExtractedItem[] {
  const json = doc.pages[index]?.json as { objects?: RawObject[] } | undefined;
  const objects = json?.objects ?? [];
  const items: ExtractedItem[] = [];
  const visit = (list: RawObject[], dx = 0, dy = 0) => {
    for (const o of list) {
      if (o.objects?.length) {
        visit(o.objects, dx + (o.left ?? 0), dy + (o.top ?? 0));
        continue;
      }
      const left = (o.left ?? 0) + dx;
      const top = (o.top ?? 0) + dy;
      if (isText(o)) {
        const size = o.fontSize ?? 12;
        const bold = o.fontWeight === "bold" || Number(o.fontWeight) >= 600;
        const kind: ExtractedItem["kind"] = size >= 15 || (bold && size >= 13) ? "heading" : "paragraph";
        items.push({
          kind,
          level: size >= 22 ? 1 : size >= 17 ? 2 : 3,
          text: (o.text ?? "").replace(/\u0000/g, ""),
          align: o.textAlign,
          bold,
          italic: o.fontStyle === "italic",
          font: o.fontFamily,
          size,
          left,
          top,
        });
      } else if (/image/i.test(o.type ?? "") && o.src) {
        items.push({ kind: "image", src: o.src, width: (o.width ?? 0) * (o.scaleX ?? 1), left, top });
      }
    }
  };
  visit(objects);
  return items.sort((a, b) => a.top - b.top || a.left - b.left);
}

const allItems = (doc: NiteDocument) =>
  doc.pages.map((_, i) => extractPage(doc, i));

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ------------------------------- DOCX ------------------------------- */

const dataUrlToBytes = (src: string) => {
  const base64 = src.slice(src.indexOf(",") + 1);
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const imageKind = (src: string): "png" | "jpg" | "gif" | "bmp" =>
  /jpe?g/.test(src.slice(0, 30)) ? "jpg" : /gif/.test(src.slice(0, 30)) ? "gif" : /bmp/.test(src.slice(0, 30)) ? "bmp" : "png";

export async function exportDOCX(doc: NiteDocument) {
  const src = syncedDoc(doc);
  const { w, h } = pageDims(src);
  const children: (Paragraph | Table)[] = [];

  allItems(src).forEach((page, pi) => {
    if (pi > 0) children.push(new Paragraph({ pageBreakBefore: true, children: [] }));
    for (const item of page) {
      if (item.kind === "image" && item.src?.startsWith("data:image/")) {
        try {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new ImageRun({
                  type: imageKind(item.src),
                  data: dataUrlToBytes(item.src),
                  transformation: { width: Math.min(560, item.width || 400), height: Math.min(700, (item.width || 400) * 0.7) },
                  altText: { title: "Image", description: "Imported from NITE", name: "Image" },
                }),
              ],
            }),
          );
        } catch {
          /* skip undecodable image */
        }
        continue;
      }
      const text = (item.text ?? "").trim();
      if (!text) continue;
      const alignment =
        item.align === "center" ? AlignmentType.CENTER : item.align === "right" ? AlignmentType.RIGHT : item.align === "justify" ? AlignmentType.JUSTIFIED : AlignmentType.LEFT;
      if (item.kind === "heading") {
        children.push(
          new Paragraph({
            heading: item.level === 1 ? HeadingLevel.HEADING_1 : item.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
            alignment,
            children: [new DocxTextRun({ text, bold: true, font: item.font ?? "Arial" })],
          }),
        );
      } else {
        children.push(
          new Paragraph({
            alignment,
            spacing: { after: 120 },
            children: text.split("\n").flatMap((line, i) => [
              ...(i ? [new DocxTextRun({ text: "", break: 1 })] : []),
              new DocxTextRun({
                text: line,
                bold: item.bold,
                italics: item.italic,
                font: item.font ?? "Arial",
                size: Math.round((item.size ?? 11) * 2),
              }),
            ]),
          }),
        );
      }
    }
  });

  const out = new DocxDocument({
    styles: { default: { document: { run: { font: "Arial", size: 22 } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: Math.round(w * 20), height: Math.round(h * 20) },
            margin: {
              top: Math.round(src.margins.top * 20),
              bottom: Math.round(src.margins.bottom * 20),
              left: Math.round(src.margins.left * 20),
              right: Math.round(src.margins.right * 20),
            },
          },
        },
        children,
      },
    ],
  });
  const blob = await Packer.toBlob(out);
  download(blob, `${src.name}.docx`);
}

/* ------------------------- HTML / Markdown -------------------------- */

export function exportHTML(doc: NiteDocument) {
  const src = syncedDoc(doc);
  const body = allItems(src)
    .map((page, pi) => {
      const inner = page
        .map((item) => {
          if (item.kind === "image") return `<figure><img src="${item.src}" alt="Figure" /></figure>`;
          const text = escapeHtml(item.text ?? "").replace(/\n/g, "<br />");
          if (!text.trim()) return "";
          const style = `text-align:${item.align ?? "left"}`;
          return item.kind === "heading"
            ? `<h${item.level ?? 2} style="${style}">${text}</h${item.level ?? 2}>`
            : `<p style="${style}">${text}</p>`;
        })
        .join("\n");
      return `<section class="page" aria-label="Page ${pi + 1}">\n${inner}\n</section>`;
    })
    .join("\n");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(src.name)}</title>
<style>
  body { margin:0; background:#f3f3f3; font-family: "Segoe UI", system-ui, sans-serif; color:#1f1f1f }
  .page { background:#fff; max-width:${Math.round(pageDims(src).w)}px; margin:24px auto; padding:48px 56px;
          box-shadow:0 2px 14px rgba(0,0,0,.16) }
  img { max-width:100% }
  h1,h2,h3 { font-weight:600; margin:0 0 .4em }
  p { line-height:1.45; margin:0 0 .8em }
</style></head><body>
${body}
</body></html>`;
  download(new Blob([html], { type: "text/html" }), `${src.name}.html`);
}

export function documentToMarkdown(doc: NiteDocument) {
  return allItems(doc)
    .map((page) =>
      page
        .map((item) => {
          if (item.kind === "image") return `![Figure](${item.src})`;
          const text = (item.text ?? "").trim();
          if (!text) return "";
          return item.kind === "heading" ? `${"#".repeat(item.level ?? 2)} ${text}` : text;
        })
        .filter(Boolean)
        .join("\n\n"),
    )
    .join("\n\n---\n\n");
}

export function exportMarkdown(doc: NiteDocument) {
  const src = syncedDoc(doc);
  download(new Blob([documentToMarkdown(src)], { type: "text/markdown" }), `${src.name}.md`);
}

export function documentToText(doc: NiteDocument) {
  return allItems(doc)
    .map((page) => page.map((i) => (i.kind === "image" ? "[image]" : (i.text ?? "").trim())).filter(Boolean).join("\n\n"))
    .join("\n\n\f\n\n");
}

export function exportTXT(doc: NiteDocument) {
  const src = syncedDoc(doc);
  download(new Blob([documentToText(src)], { type: "text/plain" }), `${src.name}.txt`);
}

export function exportRTF(doc: NiteDocument) {
  const src = syncedDoc(doc);
  const esc = (s: string) =>
    s.replace(/[\\{}]/g, (c) => `\\${c}`).replace(/[\u0080-\uFFFF]/g, (c) => `\\u${c.charCodeAt(0)}?`);
  const body = allItems(src)
    .map((page, pi) => {
      const inner = page
        .map((item) => {
          if (item.kind === "image") return "";
          const text = (item.text ?? "").trim();
          if (!text) return "";
          const size = Math.round((item.size ?? 11) * 2);
          const bold = item.kind === "heading" || item.bold ? "\\b " : "";
          const end = bold ? "\\b0" : "";
          return `\\pard\\sa120\\fs${size}${bold}${esc(text).replace(/\n/g, "\\line ")}${end}\\par`;
        })
        .filter(Boolean)
        .join("\n");
      return pi ? `\\page\n${inner}` : inner;
    })
    .join("\n");
  const rtf = `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Segoe UI;}}\n${body}\n}`;
  download(new Blob([rtf], { type: "application/rtf" }), `${src.name}.rtf`);
}

export function exportCSV(doc: NiteDocument) {
  const src = syncedDoc(doc);
  /* rebuild rows from cell text grouped by vertical position */
  const rows: string[][] = [];
  allItems(src).forEach((page) => {
    const groups = new Map<number, ExtractedItem[]>();
    page.forEach((item) => {
      if (item.kind === "image") return;
      const key = Math.round(item.top / 6);
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    });
    [...groups.entries()]
      .sort((a, b) => a[0] - b[0])
      .forEach(([, list]) =>
        rows.push(
          list
            .sort((a, b) => a.left - b.left)
            .map((i) => (i.text ?? "").replace(/\n/g, " ").trim()),
        ),
      );
  });
  const csv = rows
    .map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(","))
    .join("\n");
  download(new Blob([csv], { type: "text/csv" }), `${src.name}.csv`);
}

/** Minimal but valid flat-ODT (.fodt) — opens in Word, LibreOffice and Pages. */
export function exportODT(doc: NiteDocument) {
  const src = syncedDoc(doc);
  const esc = escapeHtml;
  const body = allItems(src)
    .map((page) =>
      page
        .map((item) => {
          const text = (item.text ?? "").trim();
          if (!text || item.kind === "image") return "";
          return item.kind === "heading"
            ? `<text:h text:outline-level="${item.level ?? 2}">${esc(text)}</text:h>`
            : `<text:p>${esc(text)}</text:p>`;
        })
        .filter(Boolean)
        .join("\n"),
    )
    .join('\n<text:p text:style-name="PageBreak" />\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.text">
  <office:body><office:text>
${body}
  </office:text></office:body>
</office:document>`;
  download(new Blob([xml], { type: "application/vnd.oasis.opendocument.text" }), `${src.name}.fodt`);
}

/** WEBP page export at production resolution. */
export async function exportWEBP(doc: NiteDocument, index: number, scale = 3) {
  const src = syncedDoc(doc);
  const png = await pageDataURL(src, index, "png", scale);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not rasterise the page"));
    el.src = png;
  });
  const el = document.createElement("canvas");
  el.width = img.naturalWidth;
  el.height = img.naturalHeight;
  const ctx = el.getContext("2d");
  if (!ctx) throw new Error("This browser cannot encode WEBP");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => el.toBlob(resolve, "image/webp", 0.95));
  if (!blob) throw new Error("WEBP encoding is not supported in this browser");
  download(blob, `${src.name}-page-${index + 1}.webp`);
}
