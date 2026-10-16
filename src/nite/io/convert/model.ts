/**
 * Intermediate document model used by every importer.
 *
 *   file → parser → Block[] → converter (layout) → NITE pages → canvas
 *
 * Keeping this layer format-agnostic means new formats only need a parser;
 * the layout/flow engine and the editor never change.
 */

import type { Margins, NiteDocument, NitePage, Orientation, PageSize } from "../../types";

export interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  font?: string;
  size?: number;
  color?: string;
  link?: string;
}

export type Block =
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; runs: TextRun[]; align?: string }
  | { type: "paragraph"; runs: TextRun[]; align?: string; indent?: number }
  | { type: "list"; ordered: boolean; items: TextRun[][] }
  | { type: "table"; rows: string[][]; header?: boolean }
  | { type: "image"; src: string; width?: number; height?: number; name?: string }
  | { type: "rule" }
  | { type: "pageBreak" }
  /** already-built fabric object spec (used by the visual PDF/vector importers) */
  | { type: "raw"; spec: Record<string, unknown>; height?: number; fullPage?: boolean };

export interface ConvertedDocument {
  title: string;
  blocks: Block[];
  pageSize?: PageSize;
  orientation?: Orientation;
  margins?: Partial<Margins>;
  /** features that could not be represented */
  warnings: string[];
  /** 0..1 estimate of how faithfully the source was converted */
  accuracy: number;
}

export const runsToText = (runs: TextRun[]) => runs.map((r) => r.text).join("");

export const plainRun = (text: string, extra: Partial<TextRun> = {}): TextRun[] => [{ text, ...extra }];

/* ------------------------------------------------------------------ */
/* Typography scale — mirrors Word's built-in styles                   */
/* ------------------------------------------------------------------ */

const HEADING_SIZES: Record<number, number> = { 1: 26, 2: 20, 3: 16, 4: 14, 5: 12.5, 6: 12 };
const BODY_SIZE = 11;
const BODY_FONT = "Segoe UI";
const HEADING_FONT = "Segoe UI Semibold";
const LINE_HEIGHT = 1.32;

/** Rough but stable text metrics — fast enough for hundreds of pages. */
function measure(text: string, fontSize: number, width: number, lineHeight = LINE_HEIGHT) {
  const perChar = fontSize * 0.505;
  const perLine = Math.max(1, Math.floor(width / perChar));
  const paragraphs = text.split("\n");
  let lines = 0;
  for (const p of paragraphs) {
    const words = p.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines += 1;
      continue;
    }
    let len = 0;
    let used = 1;
    for (const wd of words) {
      const add = (len ? 1 : 0) + wd.length;
      if (len + add > perLine && len > 0) {
        used += 1;
        len = wd.length;
      } else len += add;
    }
    lines += used;
  }
  return Math.ceil(lines * fontSize * lineHeight) + 2;
}

/** Build fabric char-level styles for mixed-format runs on a single logical line. */
function runStyles(runs: TextRun[]) {
  const styles: Record<string, Record<string, unknown>> = {};
  let index = 0;
  let mixed = false;
  for (const r of runs) {
    const style: Record<string, unknown> = {};
    if (r.bold) style.fontWeight = "bold";
    if (r.italic) style.fontStyle = "italic";
    if (r.underline) style.underline = true;
    if (r.font) style.fontFamily = r.font;
    if (r.size) style.fontSize = r.size;
    if (r.color) style.fill = r.color;
    if (Object.keys(style).length) {
      mixed = true;
      for (let i = 0; i < r.text.length; i++) styles[String(index + i)] = { ...style };
    }
    index += r.text.length;
  }
  return mixed ? { 0: styles } : undefined;
}

interface FlowContext {
  pageW: number;
  pageH: number;
  margins: Margins;
}

/**
 * Flow the intermediate blocks into real NITE pages of editable objects.
 * Every produced object is a normal fabric spec, so it is selectable,
 * movable, restyleable and searchable exactly like hand-drawn content.
 */
export function layoutBlocks(conv: ConvertedDocument, ctx: FlowContext): NitePage[] {
  const { pageW, pageH, margins } = ctx;
  const contentW = pageW - margins.left - margins.right;
  const bottom = pageH - margins.bottom;

  const pages: Record<string, unknown>[][] = [[]];
  let y = margins.top;

  const newPage = () => {
    pages.push([]);
    y = margins.top;
  };
  const room = (h: number) => {
    if (y + h <= bottom) return;
    if (y > margins.top) newPage();
  };
  const push = (spec: Record<string, unknown>, h: number, gapAfter: number) => {
    room(h);
    pages[pages.length - 1].push({ ...spec, top: y });
    y += h + gapAfter;
  };

  const textSpec = (
    runs: TextRun[],
    opts: { fontSize: number; font: string; bold?: boolean; align?: string; left?: number; width?: number; name?: string; fill?: string },
  ) => {
    const text = runsToText(runs).replace(/\s+$/, "");
    const width = opts.width ?? contentW;
    const h = measure(text || " ", opts.fontSize, width);
    const spec: Record<string, unknown> = {
      type: "Textbox",
      text: text || " ",
      left: opts.left ?? margins.left,
      width,
      fontSize: opts.fontSize,
      fontFamily: opts.font,
      fontWeight: opts.bold ? "bold" : "normal",
      lineHeight: LINE_HEIGHT,
      textAlign: opts.align ?? "left",
      fill: opts.fill ?? "#1f1f1f",
      objectCaching: false,
      name: opts.name,
    };
    const styles = runStyles(runs);
    if (styles) spec.styles = styles;
    return { spec, h };
  };

  for (const block of conv.blocks) {
    switch (block.type) {
      case "pageBreak":
        if (pages[pages.length - 1].length) newPage();
        break;

      case "heading": {
        const size = HEADING_SIZES[block.level] ?? 14;
        const { spec, h } = textSpec(block.runs, {
          fontSize: size,
          font: HEADING_FONT,
          bold: true,
          align: block.align,
          name: `Heading ${block.level}`,
        });
        push(spec, h, size * 0.45);
        break;
      }

      case "paragraph": {
        const indent = block.indent ?? 0;
        const { spec, h } = textSpec(block.runs, {
          fontSize: BODY_SIZE,
          font: BODY_FONT,
          align: block.align,
          left: margins.left + indent,
          width: contentW - indent,
          name: "Paragraph",
        });
        push(spec, h, BODY_SIZE * 0.55);
        break;
      }

      case "list": {
        block.items.forEach((item, i) => {
          const marker = block.ordered ? `${i + 1}. ` : "•  ";
          const runs: TextRun[] = [{ text: marker }, ...item];
          const { spec, h } = textSpec(runs, {
            fontSize: BODY_SIZE,
            font: BODY_FONT,
            left: margins.left + 18,
            width: contentW - 18,
            name: block.ordered ? "Numbered item" : "Bullet item",
          });
          push(spec, h, 3);
        });
        y += BODY_SIZE * 0.4;
        break;
      }

      case "table": {
        const rows = block.rows;
        const cols = Math.max(1, Math.max(...rows.map((r) => r.length)));
        const cellW = contentW / cols;
        const rowH = 22;
        rows.forEach((row, ri) => {
          room(rowH);
          const top = y;
          for (let ci = 0; ci < cols; ci++) {
            pages[pages.length - 1].push({
              type: "Rect",
              left: margins.left + ci * cellW,
              top,
              width: cellW,
              height: rowH,
              fill: ri === 0 && block.header !== false ? "#eef4fb" : "#ffffff",
              stroke: "#b9c0c9",
              strokeWidth: 0.75,
              name: `Cell ${ri + 1}.${ci + 1}`,
            });
            pages[pages.length - 1].push({
              type: "Textbox",
              text: row[ci] ?? "",
              left: margins.left + ci * cellW + 4,
              top: top + 5,
              width: cellW - 8,
              fontSize: 9.5,
              fontFamily: BODY_FONT,
              fontWeight: ri === 0 && block.header !== false ? "bold" : "normal",
              fill: "#1f1f1f",
              name: `Text ${ri + 1}.${ci + 1}`,
            });
          }
          y += rowH;
        });
        y += 12;
        break;
      }

      case "image": {
        const natW = block.width ?? contentW;
        const natH = block.height ?? contentW * 0.7;
        const scale = Math.min(1, contentW / natW, (bottom - margins.top) / natH);
        const w = natW * scale;
        const h = natH * scale;
        room(h);
        pages[pages.length - 1].push({
          type: "Image",
          src: block.src,
          left: margins.left + (contentW - w) / 2,
          top: y,
          scaleX: scale,
          scaleY: scale,
          name: block.name ?? "Image",
        });
        y += h + 10;
        break;
      }

      case "rule": {
        room(10);
        pages[pages.length - 1].push({
          type: "Line",
          x1: margins.left,
          y1: y,
          x2: margins.left + contentW,
          y2: y,
          left: margins.left,
          top: y,
          stroke: "#c8ced6",
          strokeWidth: 1,
          name: "Rule",
        });
        y += 14;
        break;
      }

      case "raw": {
        if (block.fullPage) {
          if (pages[pages.length - 1].length) newPage();
          pages[pages.length - 1].push(block.spec);
          y = bottom;
        } else {
          const h = block.height ?? 100;
          room(h);
          pages[pages.length - 1].push({ ...block.spec, top: y });
          y += h + 8;
        }
        break;
      }
    }
  }

  return pages.map((objects, i) => ({
    id: `page_${Date.now().toString(36)}_${i}`,
    name: `Page ${i + 1}`,
    json: { version: "6.0.0", objects },
  }));
}

/** Build a full NITE document from a converted source. */
export function documentFromConverted(
  conv: ConvertedDocument,
  base: NiteDocument,
): NiteDocument {
  const pageSize = conv.pageSize ?? base.pageSize;
  const orientation = conv.orientation ?? base.orientation;
  const w = orientation === "landscape" ? Math.max(pageSize.width, pageSize.height) : Math.min(pageSize.width, pageSize.height);
  const h = orientation === "landscape" ? Math.min(pageSize.width, pageSize.height) : Math.max(pageSize.width, pageSize.height);
  const margins: Margins = { ...base.margins, ...conv.margins };
  const pages = layoutBlocks(conv, { pageW: w, pageH: h, margins });
  return {
    ...base,
    id: `doc_${Date.now().toString(36)}`,
    name: conv.title || base.name,
    pageSize,
    orientation,
    margins,
    pages: pages.length ? pages : base.pages,
    activePageId: pages[0]?.id ?? base.activePageId,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}
