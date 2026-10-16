import { unzipSync, strFromU8 } from "fflate";
import type { Block, ConvertedDocument } from "./model";

/**
 * OpenDocument (ODT), spreadsheet (XLSX) and presentation (PPTX) parsers.
 * All three are ZIP + XML packages, so they share the same helpers.
 */

const strip = (s: string) =>
  s
    .replace(/<text:s\/>/g, " ")
    .replace(/<text:tab\/>/g, "\t")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, "&");

const openZip = (buf: ArrayBuffer, name: string) => {
  try {
    return unzipSync(new Uint8Array(buf));
  } catch {
    throw new Error(`${name} is not a readable package`);
  }
};

/* ------------------------------- ODT ------------------------------- */

export async function parseOdt(file: File): Promise<ConvertedDocument> {
  const entries = openZip(await file.arrayBuffer(), file.name);
  const part = entries["content.xml"];
  if (!part) throw new Error(`${file.name} contains no document content`);
  const xml = strFromU8(part);
  const body = /<office:text>([\s\S]*)<\/office:text>/.exec(xml)?.[1] ?? xml;
  const blocks: Block[] = [];
  const warnings: string[] = [];

  const nodeRe =
    /<text:h\b[^>]*>[\s\S]*?<\/text:h>|<text:p\b[^>]*>[\s\S]*?<\/text:p>|<text:p\b[^>]*\/>|<text:list\b[^>]*>[\s\S]*?<\/text:list>|<table:table\b[^>]*>[\s\S]*?<\/table:table>/g;
  let m: RegExpExecArray | null;
  while ((m = nodeRe.exec(body))) {
    const chunk = m[0];
    if (chunk.startsWith("<table:table")) {
      const rows: string[][] = [];
      for (const tr of chunk.matchAll(/<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/g)) {
        const cells = [...tr[1].matchAll(/<table:table-cell\b[^>]*>([\s\S]*?)<\/table:table-cell>/g)].map((c) =>
          strip(c[1]).trim(),
        );
        if (cells.length) rows.push(cells);
      }
      if (rows.length) blocks.push({ type: "table", rows, header: true });
      continue;
    }
    if (chunk.startsWith("<text:list")) {
      const items = [...chunk.matchAll(/<text:list-item>([\s\S]*?)<\/text:list-item>/g)]
        .map((i) => strip(i[1]).trim())
        .filter(Boolean);
      if (items.length) blocks.push({ type: "list", ordered: false, items: items.map((t) => [{ text: t }]) });
      continue;
    }
    const text = strip(chunk).trim();
    if (!text) continue;
    if (chunk.startsWith("<text:h")) {
      const level = Number(/text:outline-level="(\d+)"/.exec(chunk)?.[1] ?? 2);
      blocks.push({ type: "heading", level: Math.min(6, Math.max(1, level)) as 1, runs: [{ text }] });
    } else blocks.push({ type: "paragraph", runs: [{ text }] });
  }

  if (/<draw:image/.test(xml)) warnings.push("Embedded ODT images were skipped");
  return {
    title: file.name.replace(/\.[^.]+$/, ""),
    blocks,
    warnings,
    accuracy: warnings.length ? 0.78 : 0.86,
  };
}

/* ------------------------------ XLSX ------------------------------- */

export async function parseXlsx(file: File): Promise<ConvertedDocument> {
  const entries = openZip(await file.arrayBuffer(), file.name);
  const sharedXml = entries["xl/sharedStrings.xml"] ? strFromU8(entries["xl/sharedStrings.xml"]) : "";
  const shared = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => strip(m[1]));

  const sheetKeys = Object.keys(entries)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
    .sort();
  if (!sheetKeys.length) throw new Error(`${file.name} contains no worksheets`);

  const blocks: Block[] = [];
  const warnings: string[] = [];
  const colIndex = (ref: string) => {
    const letters = /^([A-Z]+)/.exec(ref)?.[1] ?? "A";
    return [...letters].reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
  };

  sheetKeys.forEach((key, si) => {
    const xml = strFromU8(entries[key]);
    const rows: string[][] = [];
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = [];
      for (const c of r[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
        const attrs = c[1];
        const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1] ?? "A1";
        const type = /t="([^"]+)"/.exec(attrs)?.[1];
        const raw = /<v>([\s\S]*?)<\/v>/.exec(c[2])?.[1] ?? strip(/<is>([\s\S]*?)<\/is>/.exec(c[2])?.[1] ?? "");
        const value = type === "s" ? shared[Number(raw)] ?? "" : strip(raw);
        const idx = colIndex(ref);
        while (cells.length < idx) cells.push("");
        cells[idx] = value;
      }
      if (cells.some((v) => v !== "")) rows.push(cells);
    }
    if (!rows.length) return;
    if (si > 0) blocks.push({ type: "pageBreak" });
    blocks.push({ type: "heading", level: 2, runs: [{ text: `Sheet ${si + 1}` }] });
    const capped = rows.slice(0, 400);
    if (rows.length > capped.length) warnings.push(`Sheet ${si + 1} was truncated to 400 rows`);
    blocks.push({ type: "table", rows: capped.map((r) => r.slice(0, 12)), header: true });
    if (rows.some((r) => r.length > 12)) warnings.push(`Sheet ${si + 1} was truncated to 12 columns`);
  });

  if (Object.keys(entries).some((k) => k.startsWith("xl/charts/")))
    warnings.push("Charts are not supported and were skipped");

  return { title: file.name.replace(/\.[^.]+$/, ""), blocks, warnings, accuracy: warnings.length ? 0.75 : 0.88 };
}

/* ------------------------------ PPTX ------------------------------- */

export async function parsePptx(file: File): Promise<ConvertedDocument> {
  const entries = openZip(await file.arrayBuffer(), file.name);
  const slides = Object.keys(entries)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .sort((a, b) => Number(/(\d+)/.exec(a)![1]) - Number(/(\d+)/.exec(b)![1]));
  if (!slides.length) throw new Error(`${file.name} contains no slides`);
  const blocks: Block[] = [];
  const warnings: string[] = ["Slide artwork, animations and layouts were converted to text blocks"];

  slides.forEach((key, i) => {
    if (i > 0) blocks.push({ type: "pageBreak" });
    const xml = strFromU8(entries[key]);
    const frames = [...xml.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)];
    blocks.push({ type: "heading", level: 1, runs: [{ text: `Slide ${i + 1}` }] });
    frames.forEach((sp) => {
      const paras = [...sp[1].matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)]
        .map((p) => strip(p[1]).trim())
        .filter(Boolean);
      if (!paras.length) return;
      if (paras.length > 1)
        blocks.push({ type: "list", ordered: false, items: paras.map((t) => [{ text: t }]) });
      else blocks.push({ type: "paragraph", runs: [{ text: paras[0] }] });
    });
  });

  return {
    title: file.name.replace(/\.[^.]+$/, ""),
    blocks,
    orientation: "landscape",
    warnings,
    accuracy: 0.65,
  };
}
