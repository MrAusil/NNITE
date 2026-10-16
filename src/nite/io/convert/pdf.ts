import type { Block, ConvertedDocument, TextRun } from "./model";

/**
 * PDF import with two modes.
 *
 *  - "editable": extract text runs, positioning and embedded images so every
 *    paragraph becomes a real NITE text frame that can be edited.
 *  - "visual": render each page at high resolution and place it as page art,
 *    guaranteeing pixel-accurate fidelity when extraction is not viable.
 */

export type PdfImportMode = "editable" | "visual";

type PdfModule = typeof import("pdfjs-dist");
let pdfjs: PdfModule | null = null;

async function loadPdfjs(): Promise<PdfModule> {
  if (pdfjs) return pdfjs;
  const mod = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default as string;
  mod.GlobalWorkerOptions.workerSrc = worker;
  pdfjs = mod;
  return mod;
}

interface TextPiece {
  text: string;
  x: number;
  y: number;
  size: number;
  font: string;
  width: number;
}

/** Group text pieces into lines, then lines into paragraphs. */
function piecesToBlocks(pieces: TextPiece[], bodySize: number): Block[] {
  if (!pieces.length) return [];
  const sorted = [...pieces].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; size: number; x: number; text: string; font: string }[] = [];
  for (const p of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - p.y) <= Math.max(2, p.size * 0.4)) {
      const gap = p.x - last.x > p.size * 0.3 ? " " : "";
      last.text = `${last.text}${last.text.endsWith(" ") ? "" : gap}${p.text}`;
      last.size = Math.max(last.size, p.size);
      last.x = p.x + p.width;
    } else lines.push({ y: p.y, size: p.size, x: p.x + p.width, text: p.text, font: p.font });
  }

  const blocks: Block[] = [];
  let buffer: string[] = [];
  let bufSize = bodySize;
  const flush = () => {
    const text = buffer.join(" ").replace(/\s+/g, " ").trim();
    buffer = [];
    if (!text) return;
    const runs: TextRun[] = [{ text }];
    if (bufSize > bodySize * 1.55) blocks.push({ type: "heading", level: 1, runs });
    else if (bufSize > bodySize * 1.2) blocks.push({ type: "heading", level: 3, runs });
    else blocks.push({ type: "paragraph", runs });
  };

  lines.forEach((line, i) => {
    const prev = lines[i - 1];
    const bigGap = prev ? prev.y - line.y > line.size * 1.9 : false;
    const sizeChange = prev ? Math.abs(prev.size - line.size) > 1.2 : false;
    if (buffer.length && (bigGap || sizeChange)) flush();
    bufSize = line.size;
    if (/^\s*([-•*]|\d+[.)])\s+/.test(line.text)) {
      flush();
      blocks.push({
        type: "list",
        ordered: /^\s*\d/.test(line.text),
        items: [[{ text: line.text.replace(/^\s*([-•*]|\d+[.)])\s+/, "") }]],
      });
      return;
    }
    buffer.push(line.text.trim());
  });
  flush();
  return blocks;
}

export async function parsePdf(
  file: File,
  mode: PdfImportMode,
  onProgress?: (fraction: number, note: string) => void,
): Promise<ConvertedDocument> {
  const pdf = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  let doc: import("pdfjs-dist").PDFDocumentProxy;
  try {
    doc = await pdf.getDocument({ data }).promise;
  } catch {
    throw new Error(`${file.name} could not be opened as a PDF`);
  }

  const warnings: string[] = [];
  const blocks: Block[] = [];
  const meta = await doc.getMetadata().catch(() => null);
  const title = ((meta?.info as { Title?: string } | undefined)?.Title || "").trim();
  const first = await doc.getPage(1);
  const vp = first.getViewport({ scale: 1 });
  const pageSize = { name: "Custom" as const, width: Math.round(vp.width), height: Math.round(vp.height) };
  const orientation = vp.width > vp.height ? ("landscape" as const) : ("portrait" as const);

  for (let i = 1; i <= doc.numPages; i++) {
    onProgress?.(i / doc.numPages, `Converting page ${i} of ${doc.numPages}`);
    const page = await doc.getPage(i);
    if (i > 1) blocks.push({ type: "pageBreak" });

    if (mode === "visual") {
      const viewport = page.getViewport({ scale: Math.min(3, 2400 / Math.max(vp.width, vp.height)) });
      const el = document.createElement("canvas");
      el.width = Math.ceil(viewport.width);
      el.height = Math.ceil(viewport.height);
      const ctx = el.getContext("2d");
      if (!ctx) throw new Error("This browser cannot render PDF pages");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      await page.render({ canvas: el, canvasContext: ctx, viewport } as never).promise;
      blocks.push({
        type: "raw",
        fullPage: true,
        spec: {
          type: "Image",
          src: el.toDataURL("image/png"),
          left: 0,
          top: 0,
          scaleX: pageSize.width / el.width,
          scaleY: pageSize.height / el.height,
          name: `${file.name} — page ${i}`,
          selectable: true,
        },
      });
      continue;
    }

    const content = await page.getTextContent();
    const pieces: TextPiece[] = [];
    for (const item of content.items as { str?: string; transform?: number[]; width?: number; fontName?: string }[]) {
      if (!item.str || !item.str.trim() || !item.transform) continue;
      pieces.push({
        text: item.str,
        x: item.transform[4],
        y: item.transform[5],
        size: Math.abs(item.transform[3]) || 11,
        font: item.fontName ?? "Segoe UI",
        width: item.width ?? 0,
      });
    }
    const sizes = pieces.map((p) => Math.round(p.size));
    const tally = new Map<number, number>();
    sizes.forEach((s) => tally.set(s, (tally.get(s) ?? 0) + 1));
    const bodySize = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
    const pageBlocks = piecesToBlocks(pieces, bodySize);

    /* embedded images become editable image objects */
    try {
      const ops = await page.getOperatorList();
      const imageNames = ops.fnArray.reduce<string[]>((acc, fn, idx) => {
        if (fn === pdf.OPS.paintImageXObject) acc.push(ops.argsArray[idx][0] as string);
        return acc;
      }, []);
      for (const name of imageNames.slice(0, 12)) {
        const img: unknown = await new Promise((resolve) => {
          try {
            page.objs.get(name, resolve);
          } catch {
            resolve(null);
          }
        });
        const bitmap = img as { width?: number; height?: number; bitmap?: ImageBitmap; data?: Uint8ClampedArray } | null;
        if (!bitmap?.width || !bitmap?.height) continue;
        const el = document.createElement("canvas");
        el.width = bitmap.width;
        el.height = bitmap.height;
        const ctx = el.getContext("2d");
        if (!ctx) continue;
        if (bitmap.bitmap) ctx.drawImage(bitmap.bitmap, 0, 0);
        else if (bitmap.data) {
          const src = bitmap.data;
          const out = ctx.createImageData(bitmap.width, bitmap.height);
          const channels = src.length / (bitmap.width * bitmap.height);
          for (let p = 0, s = 0; p < out.data.length; p += 4, s += channels) {
            out.data[p] = src[s];
            out.data[p + 1] = channels >= 3 ? src[s + 1] : src[s];
            out.data[p + 2] = channels >= 3 ? src[s + 2] : src[s];
            out.data[p + 3] = channels === 4 ? src[s + 3] : 255;
          }
          ctx.putImageData(out, 0, 0);
        } else continue;
        pageBlocks.push({
          type: "image",
          src: el.toDataURL("image/png"),
          width: bitmap.width,
          height: bitmap.height,
          name: `PDF image ${name}`,
        });
      }
    } catch {
      warnings.push(`Some images on page ${i} could not be extracted`);
    }

    if (!pageBlocks.length)
      warnings.push(`Page ${i} contains no extractable text — try Visual import for that page`);
    blocks.push(...pageBlocks);
  }

  if (mode === "editable") warnings.push("Vector artwork and exact glyph positions are approximated in editable mode");

  return {
    title: title || file.name.replace(/\.[^.]+$/, ""),
    blocks,
    pageSize,
    orientation,
    margins: mode === "visual" ? { top: 0, right: 0, bottom: 0, left: 0 } : { top: 56, right: 56, bottom: 56, left: 56 },
    warnings,
    accuracy: mode === "visual" ? 1 : 0.7,
  };
}
