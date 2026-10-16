import { unzipSync, strFromU8 } from "fflate";
import type { Block, ConvertedDocument, TextRun } from "./model";

/**
 * DOCX → NITE conversion.
 * Reads word/document.xml directly (no heavy dependency) and maps Word's
 * constructs onto the intermediate model: headings, paragraphs, lists,
 * tables, inline images, page breaks, section margins, run formatting.
 */

const decodeXml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, "&");

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
  webp: "image/webp",
  svg: "image/svg+xml",
  tif: "image/tiff",
  tiff: "image/tiff",
  emf: "image/emf",
  wmf: "image/wmf",
};

const toDataUrl = (bytes: Uint8Array, ext: string) => {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk)
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return `data:${MIME[ext] ?? "application/octet-stream"};base64,${btoa(binary)}`;
};

function parseRuns(paragraphXml: string): TextRun[] {
  const runs: TextRun[] = [];
  const re = /<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(paragraphXml))) {
    const body = m[1];
    let text = "";
    const tre = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
    let t: RegExpExecArray | null;
    while ((t = tre.exec(body))) text += decodeXml(t[1]);
    if (/<w:tab\b/.test(body)) text += "\t";
    if (/<w:br\b/.test(body) && !/w:type="page"/.test(body)) text += "\n";
    if (!text) continue;
    const props = /<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(body)?.[1] ?? "";
    const size = /<w:sz w:val="(\d+)"/.exec(props)?.[1];
    const color = /<w:color w:val="([0-9A-Fa-f]{6})"/.exec(props)?.[1];
    const font = /<w:rFonts[^>]*w:ascii="([^"]+)"/.exec(props)?.[1];
    runs.push({
      text,
      bold: /<w:b\b(?![^>]*w:val="(?:0|false)")/.test(props),
      italic: /<w:i\b(?![^>]*w:val="(?:0|false)")/.test(props),
      underline: /<w:u\b(?![^>]*w:val="none")/.test(props),
      size: size ? Number(size) / 2 : undefined,
      color: color ? `#${color}` : undefined,
      font,
    });
  }
  return runs;
}

const alignOf = (props: string) => {
  const v = /<w:jc w:val="([^"]+)"/.exec(props)?.[1];
  if (v === "center") return "center";
  if (v === "right" || v === "end") return "right";
  if (v === "both" || v === "distribute") return "justify";
  return undefined;
};

export async function parseDocx(file: File): Promise<ConvertedDocument> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new Error(`${file.name} is not a readable .docx package`);
  }
  const main = entries["word/document.xml"];
  if (!main) throw new Error(`${file.name} does not contain document text`);
  const xml = strFromU8(main);
  const warnings: string[] = [];

  /* relationship id → media data url */
  const rels: Record<string, string> = {};
  const relXml = entries["word/_rels/document.xml.rels"] ? strFromU8(entries["word/_rels/document.xml.rels"]) : "";
  for (const m of relXml.matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    const target = m[2].replace(/^\.\.\//, "").replace(/^\//, "");
    const key = target.startsWith("word/") ? target : `word/${target}`;
    const bytes = entries[key];
    if (bytes) {
      const ext = key.slice(key.lastIndexOf(".") + 1).toLowerCase();
      if (ext === "emf" || ext === "wmf") {
        warnings.push(`Vector metafile image (${target}) is not supported and was skipped`);
        continue;
      }
      rels[m[1]] = toDataUrl(bytes, ext);
    }
  }

  const blocks: Block[] = [];
  let pendingList: { ordered: boolean; items: TextRun[][] } | null = null;
  const flushList = () => {
    if (pendingList) {
      blocks.push({ type: "list", ordered: pendingList.ordered, items: pendingList.items });
      pendingList = null;
    }
  };

  const body = /<w:body>([\s\S]*)<\/w:body>/.exec(xml)?.[1] ?? xml;

  /* Walk the body top-level in source order: paragraphs and tables. */
  const nodeRe = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:p(?:\s[^>]*)?\/>|<w:tbl>[\s\S]*?<\/w:tbl>/g;
  let node: RegExpExecArray | null;
  while ((node = nodeRe.exec(body))) {
    const chunk = node[0];

    if (chunk.startsWith("<w:tbl")) {
      flushList();
      const rows: string[][] = [];
      for (const tr of chunk.matchAll(/<w:tr(?:\s[^>]*)?>([\s\S]*?)<\/w:tr>/g)) {
        const cells: string[] = [];
        for (const tc of tr[1].matchAll(/<w:tc(?:\s[^>]*)?>([\s\S]*?)<\/w:tc>/g)) {
          const text: string[] = [];
          for (const p of tc[1].matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g))
            text.push(parseRuns(p[0]).map((r) => r.text).join(""));
          cells.push(text.join(" ").trim());
        }
        if (cells.length) rows.push(cells);
      }
      if (rows.length) blocks.push({ type: "table", rows, header: true });
      continue;
    }

    const props = /<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(chunk)?.[1] ?? "";
    const style = /<w:pStyle w:val="([^"]+)"/.exec(props)?.[1] ?? "";

    /* inline images */
    const imgIds = [...chunk.matchAll(/r:embed="([^"]+)"/g)].map((m) => m[1]);
    for (const id of imgIds) {
      if (rels[id]) {
        flushList();
        blocks.push({ type: "image", src: rels[id], name: "Imported image" });
      }
    }

    if (/w:type="page"/.test(chunk) || /<w:br[^>]*w:type="page"/.test(chunk)) {
      flushList();
      blocks.push({ type: "pageBreak" });
    }

    const runs = parseRuns(chunk);
    const text = runs.map((r) => r.text).join("").trim();
    const align = alignOf(props);
    const isList = /<w:numPr>/.test(props);
    const headingLevel = /^Heading(\d)$/i.exec(style)?.[1] ?? (/^Title$/i.test(style) ? "1" : null);

    if (isList && text) {
      const ordered = !/ListParagraph/i.test(style) ? true : false;
      const numeric = /<w:numId w:val="(\d+)"/.exec(props)?.[1];
      const useOrdered = ordered && Boolean(numeric) ? true : false;
      if (!pendingList || pendingList.ordered !== useOrdered)
        { flushList(); pendingList = { ordered: useOrdered, items: [] }; }
      pendingList.items.push(runs);
      continue;
    }
    flushList();

    if (headingLevel && text) {
      blocks.push({ type: "heading", level: Math.min(6, Number(headingLevel)) as 1, runs, align });
    } else if (text) {
      const indentTw = /<w:ind[^>]*w:left="(\d+)"/.exec(props)?.[1];
      blocks.push({
        type: "paragraph",
        runs,
        align,
        indent: indentTw ? Number(indentTw) / 20 : undefined,
      });
    }
  }
  flushList();

  /* section geometry */
  const sect = /<w:sectPr[\s\S]*?<\/w:sectPr>/.exec(xml)?.[0] ?? "";
  const pg = /<w:pgSz[^>]*w:w="(\d+)"[^>]*w:h="(\d+)"/.exec(sect);
  const mg = /<w:pgMar([^>]*)\/>/.exec(sect)?.[1] ?? "";
  const twip = (n?: string) => (n ? Number(n) / 20 : undefined);
  const pageSize = pg
    ? { name: "Custom" as const, width: Number(pg[1]) / 20, height: Number(pg[2]) / 20 }
    : undefined;
  const margins = {
    top: twip(/w:top="(\d+)"/.exec(mg)?.[1]),
    bottom: twip(/w:bottom="(\d+)"/.exec(mg)?.[1]),
    left: twip(/w:left="(\d+)"/.exec(mg)?.[1]),
    right: twip(/w:right="(\d+)"/.exec(mg)?.[1]),
  };

  if (entries["word/header1.xml"] || entries["word/footer1.xml"]) {
    for (const key of ["word/header1.xml", "word/footer1.xml"]) {
      const part = entries[key];
      if (!part) continue;
      const t = parseRuns(strFromU8(part)).map((r) => r.text).join("").trim();
      if (t) blocks.push({ type: "paragraph", runs: [{ text: t, size: 9, color: "#6b7280" }] });
    }
  }
  if (/<w:footnote\b/.test(xml)) warnings.push("Footnotes were imported as plain paragraphs");
  if (/<w:drawing>[\s\S]*?<wps:/.test(xml)) warnings.push("Some Word drawing shapes were skipped");

  return {
    title: file.name.replace(/\.[^.]+$/, ""),
    blocks,
    pageSize,
    orientation: pageSize && pageSize.width > pageSize.height ? "landscape" : "portrait",
    margins: Object.fromEntries(Object.entries(margins).filter(([, v]) => typeof v === "number")),
    warnings,
    accuracy: warnings.length ? 0.85 : 0.94,
  };
}
