import * as fabric from "fabric";
import { createId, meta } from "./objectModel";

/**
 * Table engine — a real cell model that is rebuilt into a fabric group,
 * supporting merge/split, resizing, auto-fit, header/footer rows,
 * per-cell styling, borders, padding and alignment.
 */

export interface TableCell {
  r: number;
  c: number;
  text: string;
  colSpan: number;
  rowSpan: number;
  /** covered by a merged neighbour */
  hidden?: boolean;
  fill?: string;
  color?: string;
  bold?: boolean;
  align?: "left" | "center" | "right";
}

export interface TableModel {
  rows: number;
  cols: number;
  colWidths: number[];
  rowHeights: number[];
  cells: TableCell[];
  headerRow: boolean;
  footerRow: boolean;
  borderColor: string;
  borderWidth: number;
  headerFill: string;
  bodyFill: string;
  altFill: string | null;
  textColor: string;
  fontSize: number;
  fontFamily: string;
  padding: number;
}

export const isTable = (o: fabric.FabricObject | null): o is fabric.Group =>
  !!o && o instanceof fabric.Group && (meta(o).type as string) === "table";

export const tableModel = (group: fabric.Group): TableModel => meta(group).table as TableModel;

export function createTableModel(rows: number, cols: number): TableModel {
  const cells: TableCell[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push({ r, c, text: r === 0 ? `Header ${c + 1}` : "", colSpan: 1, rowSpan: 1 });
    }
  }
  return {
    rows,
    cols,
    colWidths: Array.from({ length: cols }, () => 110),
    rowHeights: Array.from({ length: rows }, () => 32),
    cells,
    headerRow: true,
    footerRow: false,
    borderColor: "#9aa4b0",
    borderWidth: 1,
    headerFill: "#eef4fb",
    bodyFill: "#ffffff",
    altFill: null,
    textColor: "#1f1f1f",
    fontSize: 11,
    fontFamily: "Segoe UI",
    padding: 6,
  };
}

export const cellAt = (m: TableModel, r: number, c: number) =>
  m.cells.find((x) => x.r === r && x.c === c);

const offsetX = (m: TableModel, c: number) =>
  m.colWidths.slice(0, c).reduce((a, b) => a + b, 0);
const offsetY = (m: TableModel, r: number) =>
  m.rowHeights.slice(0, r).reduce((a, b) => a + b, 0);

export const tableSize = (m: TableModel) => ({
  w: m.colWidths.reduce((a, b) => a + b, 0),
  h: m.rowHeights.reduce((a, b) => a + b, 0),
});

/** Build (or rebuild) the fabric group for a table model. */
export function buildTable(m: TableModel, position: { left: number; top: number }): fabric.Group {
  const items: fabric.FabricObject[] = [];
  for (const cell of m.cells) {
    if (cell.hidden) continue;
    const x = offsetX(m, cell.c);
    const y = offsetY(m, cell.r);
    const w = m.colWidths.slice(cell.c, cell.c + cell.colSpan).reduce((a, b) => a + b, 0);
    const h = m.rowHeights.slice(cell.r, cell.r + cell.rowSpan).reduce((a, b) => a + b, 0);
    const isHeader = m.headerRow && cell.r === 0;
    const isFooter = m.footerRow && cell.r === m.rows - 1;
    const fill =
      cell.fill ??
      (isHeader || isFooter
        ? m.headerFill
        : m.altFill && cell.r % 2 === 1
          ? m.altFill
          : m.bodyFill);
    items.push(
      new fabric.Rect({
        left: x,
        top: y,
        width: w,
        height: h,
        fill,
        stroke: m.borderColor,
        strokeWidth: m.borderWidth,
        objectCaching: false,
      }),
    );
    const align = cell.align ?? (isHeader ? "left" : "left");
    items.push(
      new fabric.Textbox(cell.text, {
        left: x + m.padding,
        top: y + Math.max(2, (h - m.fontSize * 1.4) / 2),
        width: Math.max(10, w - m.padding * 2),
        fontSize: m.fontSize,
        fontFamily: m.fontFamily,
        fontWeight: cell.bold || isHeader || isFooter ? "600" : "400",
        fill: cell.color ?? m.textColor,
        textAlign: align,
        objectCaching: false,
      }),
    );
  }
  const group = new fabric.Group(items, {
    id: createId("table"),
    name: `Table ${m.rows}×${m.cols}`,
    left: position.left,
    top: position.top,
    subTargetCheck: true,
    interactive: false,
    objectCaching: false,
  } as Partial<fabric.Group>);
  meta(group).type = "table";
  meta(group).table = m;
  return group;
}

/** Replace an existing table group in-place with a rebuilt one. */
export function rebuild(group: fabric.Group, m: TableModel): fabric.Group {
  const canvas = group.canvas;
  const next = buildTable(m, { left: group.left ?? 0, top: group.top ?? 0 });
  next.set({ angle: group.angle, opacity: group.opacity });
  (next as unknown as { id: string }).id = (group as unknown as { id: string }).id;
  (next as unknown as { name: string }).name = (group as unknown as { name: string }).name;
  if (canvas) {
    const index = canvas.getObjects().indexOf(group);
    canvas.remove(group);
    canvas.insertAt(index < 0 ? canvas.getObjects().length : index, next);
    canvas.setActiveObject(next);
    canvas.requestRenderAll();
  }
  return next;
}

/* ------------------------------------------------------------------ */
/* Structural operations                                               */
/* ------------------------------------------------------------------ */

export function mergeCells(m: TableModel, r0: number, c0: number, r1: number, c1: number) {
  const rStart = Math.min(r0, r1);
  const cStart = Math.min(c0, c1);
  const rEnd = Math.max(r0, r1);
  const cEnd = Math.max(c0, c1);
  const anchor = cellAt(m, rStart, cStart);
  if (!anchor) return m;
  const texts: string[] = [];
  for (let r = rStart; r <= rEnd; r++) {
    for (let c = cStart; c <= cEnd; c++) {
      const cell = cellAt(m, r, c);
      if (!cell) continue;
      if (cell !== anchor) {
        if (cell.text) texts.push(cell.text);
        cell.hidden = true;
        cell.colSpan = 1;
        cell.rowSpan = 1;
      }
    }
  }
  anchor.hidden = false;
  anchor.colSpan = cEnd - cStart + 1;
  anchor.rowSpan = rEnd - rStart + 1;
  anchor.text = [anchor.text, ...texts].filter(Boolean).join(" ");
  return m;
}

export function splitCell(m: TableModel, r: number, c: number) {
  const anchor = cellAt(m, r, c);
  if (!anchor) return m;
  for (let rr = r; rr < r + anchor.rowSpan; rr++) {
    for (let cc = c; cc < c + anchor.colSpan; cc++) {
      const cell = cellAt(m, rr, cc);
      if (cell) {
        cell.hidden = false;
        cell.colSpan = 1;
        cell.rowSpan = 1;
      }
    }
  }
  anchor.colSpan = 1;
  anchor.rowSpan = 1;
  return m;
}

export function insertRow(m: TableModel, at: number) {
  m.cells.forEach((cell) => {
    if (cell.r >= at) cell.r += 1;
  });
  for (let c = 0; c < m.cols; c++) {
    m.cells.push({ r: at, c, text: "", colSpan: 1, rowSpan: 1 });
  }
  m.rowHeights.splice(at, 0, m.rowHeights[Math.max(0, at - 1)] ?? 32);
  m.rows += 1;
  return m;
}

export function insertColumn(m: TableModel, at: number) {
  m.cells.forEach((cell) => {
    if (cell.c >= at) cell.c += 1;
  });
  for (let r = 0; r < m.rows; r++) {
    m.cells.push({ r, c: at, text: "", colSpan: 1, rowSpan: 1 });
  }
  m.colWidths.splice(at, 0, m.colWidths[Math.max(0, at - 1)] ?? 110);
  m.cols += 1;
  return m;
}

export function deleteRow(m: TableModel, at: number) {
  if (m.rows <= 1) return m;
  m.cells = m.cells.filter((cell) => cell.r !== at);
  m.cells.forEach((cell) => {
    if (cell.r > at) cell.r -= 1;
  });
  m.rowHeights.splice(at, 1);
  m.rows -= 1;
  return m;
}

export function deleteColumn(m: TableModel, at: number) {
  if (m.cols <= 1) return m;
  m.cells = m.cells.filter((cell) => cell.c !== at);
  m.cells.forEach((cell) => {
    if (cell.c > at) cell.c -= 1;
  });
  m.colWidths.splice(at, 1);
  m.cols -= 1;
  return m;
}

export function resizeColumn(m: TableModel, index: number, width: number) {
  m.colWidths[index] = Math.max(24, width);
  return m;
}

export function resizeRow(m: TableModel, index: number, height: number) {
  m.rowHeights[index] = Math.max(16, height);
  return m;
}

/** Auto-fit column widths and row heights to the cell content. */
export function autoFit(m: TableModel) {
  const charWidth = m.fontSize * 0.56;
  for (let c = 0; c < m.cols; c++) {
    const longest = Math.max(
      ...m.cells.filter((x) => x.c === c && x.colSpan === 1).map((x) => x.text.length),
      4,
    );
    m.colWidths[c] = Math.min(320, Math.max(48, longest * charWidth + m.padding * 2 + 8));
  }
  for (let r = 0; r < m.rows; r++) {
    m.rowHeights[r] = Math.max(m.fontSize * 2, m.fontSize * 1.6 + m.padding);
  }
  return m;
}

/** Distribute all columns (or rows) evenly across the current total. */
export function distributeEvenly(m: TableModel, axis: "cols" | "rows") {
  if (axis === "cols") {
    const total = m.colWidths.reduce((a, b) => a + b, 0);
    m.colWidths = m.colWidths.map(() => total / m.cols);
  } else {
    const total = m.rowHeights.reduce((a, b) => a + b, 0);
    m.rowHeights = m.rowHeights.map(() => total / m.rows);
  }
  return m;
}

export function setCell(m: TableModel, r: number, c: number, patch: Partial<TableCell>) {
  const cell = cellAt(m, r, c);
  if (cell) Object.assign(cell, patch);
  return m;
}

/** Fill a table from CSV/TSV text — handy for pasting real data. */
export function fillFromDelimited(m: TableModel, raw: string) {
  const rows = raw.trim().split(/\r?\n/).map((line) => line.split(/\t|,/));
  while (m.rows < rows.length) insertRow(m, m.rows);
  const maxCols = Math.max(...rows.map((r) => r.length));
  while (m.cols < maxCols) insertColumn(m, m.cols);
  rows.forEach((cols, r) =>
    cols.forEach((value, c) => setCell(m, r, c, { text: value.trim() })),
  );
  return autoFit(m);
}
