export type PageSizeName =
  | "A4"
  | "A5"
  | "A3"
  | "Letter"
  | "Legal"
  | "Tabloid"
  | "Business Card"
  | "ID Card"
  | "Square"
  | "Custom";

export interface PageSize {
  name: PageSizeName;
  /** points (1/72 inch) */
  width: number;
  height: number;
}

export const PAGE_SIZES: PageSize[] = [
  { name: "A4", width: 595, height: 842 },
  { name: "A5", width: 420, height: 595 },
  { name: "A3", width: 842, height: 1191 },
  { name: "Letter", width: 612, height: 792 },
  { name: "Legal", width: 612, height: 1008 },
  { name: "Tabloid", width: 792, height: 1224 },
  { name: "Business Card", width: 252, height: 144 },
  { name: "ID Card", width: 243, height: 153 },
  { name: "Square", width: 600, height: 600 },
];

export type Orientation = "portrait" | "landscape";

export interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface NitePage {
  id: string;
  name: string;
  /** serialized fabric canvas content for this page */
  json: unknown;
  thumb?: string;
}

export interface NiteDocument {
  id: string;
  name: string;
  pageSize: PageSize;
  orientation: Orientation;
  margins: Margins;
  columns: number;
  background: string;
  pages: NitePage[];
  activePageId: string;
  createdAt: number;
  updatedAt: number;
}

export interface HistoryEntry {
  label: string;
  pageId: string;
  json: string;
  at: number;
}

export type RibbonTab =
  | "File"
  | "Home"
  | "Insert"
  | "Layout"
  | "Design"
  | "View"
  | "Export"
  | "Help";

export type LeftPanelTab = "pages" | "templates" | "assets";
export type RightPanelTab = "properties" | "layers" | "history" | "inspector";

export interface DocTypeDef {
  id: string;
  label: string;
  size: PageSize;
  orientation: Orientation;
}

export interface TemplateDef {
  id: string;
  name: string;
  category: "Modern" | "Professional" | "Minimal" | "Academic" | "Business" | "Creative";
  docType: string;
  size: PageSize;
  orientation: Orientation;
  accent: string;
  build: (w: number, h: number, accent: string) => Record<string, unknown>[];
}
