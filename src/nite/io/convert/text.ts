import type { Block, ConvertedDocument, TextRun } from "./model";

/**
 * HTML / Markdown / RTF / plain-text → NITE conversion.
 * Uses the browser's own DOM parser for HTML so inline formatting,
 * lists, tables and images all become native editable blocks.
 */

/* ------------------------------------------------------------------ */
/* Markdown → HTML (compact but covers real documents)                 */
/* ------------------------------------------------------------------ */

export function markdownToHtml(md: string): string {
  const inline = (s: string) =>
    s
      .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '<img alt="$1" src="$2">')
      .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, '<a href="$2">$1</a>')
      .replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");

  const lines = md.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  let inCode = false;
  const closeList = () => {
    if (list) {
      out.push(`</${list}>`);
      list = null;
    }
  };
  const tableBuf: string[] = [];
  const flushTable = () => {
    if (!tableBuf.length) return;
    const rows = tableBuf
      .filter((l) => !/^\s*\|?[\s:-]+\|[\s:|-]*$/.test(l))
      .map((l) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
    out.push("<table>");
    rows.forEach((cells, i) => {
      const tag = i === 0 ? "th" : "td";
      out.push(`<tr>${cells.map((c) => `<${tag}>${inline(c)}</${tag}>`).join("")}</tr>`);
    });
    out.push("</table>");
    tableBuf.length = 0;
  };

  for (const raw of lines) {
    const line = raw;
    if (/^```/.test(line.trim())) {
      inCode = !inCode;
      out.push(inCode ? "<pre>" : "</pre>");
      continue;
    }
    if (inCode) {
      out.push(`${line}\n`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      closeList();
      tableBuf.push(line.trim());
      continue;
    }
    flushTable();
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      closeList();
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
      continue;
    }
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      closeList();
      out.push("<hr>");
      continue;
    }
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      const want = ul ? "ul" : "ol";
      if (list !== want) {
        closeList();
        out.push(`<${want}>`);
        list = want;
      }
      out.push(`<li>${inline((ul ?? ol)![1])}</li>`);
      continue;
    }
    closeList();
    if (!line.trim()) continue;
    if (/^>\s?/.test(line)) out.push(`<blockquote>${inline(line.replace(/^>\s?/, ""))}</blockquote>`);
    else out.push(`<p>${inline(line)}</p>`);
  }
  flushTable();
  closeList();
  if (inCode) out.push("</pre>");
  return out.join("\n");
}

/* ------------------------------------------------------------------ */
/* HTML → blocks                                                       */
/* ------------------------------------------------------------------ */

function inlineRuns(node: Node, inherited: Partial<TextRun> = {}): TextRun[] {
  const runs: TextRun[] = [];
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = (child.textContent ?? "").replace(/\s+/g, " ");
      if (text) runs.push({ text, ...inherited });
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const next: Partial<TextRun> = { ...inherited };
    if (tag === "b" || tag === "strong") next.bold = true;
    if (tag === "i" || tag === "em") next.italic = true;
    if (tag === "u") next.underline = true;
    if (tag === "code" || tag === "kbd" || tag === "samp") next.font = "Consolas";
    if (tag === "a") {
      next.underline = true;
      next.color = "#0f6cbd";
      next.link = el.getAttribute("href") ?? undefined;
    }
    if (tag === "br") {
      runs.push({ text: "\n", ...inherited });
      return;
    }
    runs.push(...inlineRuns(el, next));
  });
  return runs;
}

export function htmlToBlocks(html: string, warnings: string[]): { title: string; blocks: Block[] } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style,noscript,svg use").forEach((n) => n.remove());
  const blocks: Block[] = [];

  const walk = (root: Element) => {
    Array.from(root.children).forEach((el) => {
      const tag = el.tagName.toLowerCase();
      const align = (el.getAttribute("align") || (el as HTMLElement).style?.textAlign || undefined) as string | undefined;
      const heading = /^h([1-6])$/.exec(tag);
      if (heading) {
        blocks.push({ type: "heading", level: Number(heading[1]) as 1, runs: inlineRuns(el), align });
        return;
      }
      if (tag === "p" || tag === "blockquote" || tag === "pre" || tag === "figcaption") {
        const runs = tag === "pre" ? [{ text: el.textContent ?? "", font: "Consolas", size: 10 }] : inlineRuns(el);
        if (runs.some((r) => r.text.trim())) blocks.push({ type: "paragraph", runs, align, indent: tag === "blockquote" ? 24 : undefined });
        return;
      }
      if (tag === "ul" || tag === "ol") {
        const items = Array.from(el.querySelectorAll(":scope > li")).map((li) => inlineRuns(li));
        if (items.length) blocks.push({ type: "list", ordered: tag === "ol", items });
        return;
      }
      if (tag === "table") {
        const rows = Array.from(el.querySelectorAll("tr")).map((tr) =>
          Array.from(tr.querySelectorAll("th,td")).map((c) => (c.textContent ?? "").trim()),
        );
        if (rows.length) blocks.push({ type: "table", rows, header: Boolean(el.querySelector("th")) });
        return;
      }
      if (tag === "hr") {
        blocks.push({ type: "rule" });
        return;
      }
      if (tag === "img") {
        const src = el.getAttribute("src") ?? "";
        if (/^(data:|https?:)/.test(src))
          blocks.push({
            type: "image",
            src,
            width: Number(el.getAttribute("width")) || undefined,
            height: Number(el.getAttribute("height")) || undefined,
            name: el.getAttribute("alt") || "Image",
          });
        else if (src) warnings.push(`Image "${src}" could not be resolved and was skipped`);
        return;
      }
      if (el.children.length) walk(el);
      else {
        const runs = inlineRuns(el);
        if (runs.some((r) => r.text.trim())) blocks.push({ type: "paragraph", runs, align });
      }
    });
  };

  walk(doc.body);
  return { title: (doc.title || "").trim(), blocks };
}

export function convertHtml(html: string, name: string): ConvertedDocument {
  const warnings: string[] = [];
  const { title, blocks } = htmlToBlocks(html, warnings);
  if (/position\s*:\s*absolute/i.test(html)) warnings.push("Absolute CSS positioning was flattened into flowing text");
  return {
    title: title || name.replace(/\.[^.]+$/, ""),
    blocks,
    warnings,
    accuracy: warnings.length ? 0.8 : 0.9,
  };
}

export function convertMarkdown(md: string, name: string): ConvertedDocument {
  const conv = convertHtml(markdownToHtml(md), name);
  return { ...conv, accuracy: 0.95 };
}

/* ------------------------------------------------------------------ */
/* RTF / plain text                                                    */
/* ------------------------------------------------------------------ */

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

/** Split plain text into headings/paragraphs so imports stay editable. */
export function convertPlainText(text: string, name: string, warnings: string[] = []): ConvertedDocument {
  const blocks: Block[] = [];
  const paragraphs = text.replace(/\r/g, "").split(/\n{2,}/);
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    const lines = trimmed.split("\n");
    const bulletish = lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l));
    if (bulletish && lines.length > 1) {
      blocks.push({
        type: "list",
        ordered: /^\s*\d/.test(lines[0]),
        items: lines.map((l) => [{ text: l.replace(/^\s*([-*•]|\d+[.)])\s+/, "") }]),
      });
      continue;
    }
    const single = lines.length === 1 && trimmed.length < 70 && !/[.;:]$/.test(trimmed);
    blocks.push(
      single
        ? { type: "heading", level: 2, runs: [{ text: trimmed }] }
        : { type: "paragraph", runs: [{ text: trimmed }] },
    );
  }
  return { title: name.replace(/\.[^.]+$/, ""), blocks, warnings, accuracy: 1 };
}
