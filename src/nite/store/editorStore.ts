import { create } from "zustand";
import * as C from "../canvas/controller";
import type {
  HistoryEntry,
  LeftPanelTab,
  Margins,
  NiteDocument,
  NitePage,
  Orientation,
  PageSize,
  RibbonTab,
  RightPanelTab,
  TemplateDef,
} from "../types";
import { PAGE_SIZES } from "../types";
import {
  emptyMetadata,
  packNite,
  readNite,
  type NiteMetadata,
  type NitePackage,
  type NiteSnapshot,
} from "../io/niteFile";

const uuid = () => Math.random().toString(36).slice(2, 10);

export const pageDims = (doc: NiteDocument) => {
  const { width, height } = doc.pageSize;
  return doc.orientation === "landscape"
    ? { w: Math.max(width, height), h: Math.min(width, height) }
    : { w: Math.min(width, height), h: Math.max(width, height) };
};

const emptyPage = (n: number): NitePage => ({
  id: uuid(),
  name: `Page ${n}`,
  json: { objects: [] },
});

export const createDocument = (
  name = "Untitled Document",
  pageSize: PageSize = PAGE_SIZES[0],
  orientation: Orientation = "portrait",
): NiteDocument => {
  const page = emptyPage(1);
  return {
    id: uuid(),
    name,
    pageSize,
    orientation,
    margins: { top: 48, right: 48, bottom: 48, left: 48 },
    columns: 1,
    background: "#ffffff",
    pages: [page],
    activePageId: page.id,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
};

export interface RecentFile {
  id: string;
  name: string;
  updatedAt: number;
}

interface EditorState {
  doc: NiteDocument;
  dirty: boolean;
  ready: boolean;

  theme: "light" | "dark";
  activeTab: RibbonTab;
  leftTab: LeftPanelTab;
  rightTab: RightPanelTab;
  leftOpen: boolean;
  rightOpen: boolean;
  assistantOpen: boolean;
  fileMenuOpen: boolean;

  zoom: number;
  fitMode: "none" | "page" | "width";
  showGrid: boolean;
  showGuides: boolean;
  showRulers: boolean;
  paperTexture: boolean;
  snap: boolean;
  gridSize: number;
  tool: C.Tool;


  past: HistoryEntry[];
  future: HistoryEntry[];
  historyLog: { label: string; at: number }[];

  selectionVersion: number;
  cursor: { x: number; y: number };
  objectCount: number;
  selectionCount: number;

  assets: { id: string; name: string; url: string }[];
  recents: RecentFile[];

  /* document package state */
  metadata: NiteMetadata;
  snapshots: NiteSnapshot[];
  lastSavedAt: number | null;
  autosaveAt: number | null;
  recovery: { docId: string; name: string; at: number } | null;
  exportOpen: boolean;
  printOpen: boolean;
  preflightOpen: boolean;
  findOpen: boolean;

  // actions
  setUI: (p: Partial<EditorState>) => void;
  bootstrap: () => Promise<void>;
  commit: (label: string) => void;
  refreshSelection: () => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;

  newDocument: (size: PageSize, orientation: Orientation, name?: string) => Promise<void>;
  applyTemplate: (t: TemplateDef) => Promise<void>;
  setPageSize: (size: PageSize) => void;
  setOrientation: (o: Orientation) => void;
  setMargins: (m: Partial<Margins>) => void;
  setColumns: (n: number) => void;
  setBackground: (color: string) => void;
  addWatermark: (text: string) => void;

  addPage: () => Promise<void>;
  deletePage: (id: string) => Promise<void>;
  duplicatePage: (id: string) => Promise<void>;
  renamePage: (id: string, name: string) => void;
  movePage: (id: string, dir: -1 | 1) => void;
  gotoPage: (id: string) => Promise<void>;

  setZoom: (z: number, fit?: EditorState["fitMode"]) => void;
  toggleTheme: () => void;

  addAsset: (name: string, url: string) => void;
  saveDocument: (asName?: string) => void;
  openDocumentData: (data: NiteDocument) => Promise<void>;
  openRecent: (id: string) => Promise<void>;
  refreshRecents: () => void;

  /* .nite package + session safety */
  syncActivePage: () => NiteDocument;
  setMetadata: (patch: Partial<NiteMetadata>) => void;
  saveNitePackage: (asName?: string) => Promise<void>;
  openNiteFile: (file: File) => Promise<void>;
  takeSnapshot: (label: string) => void;
  restoreSnapshot: (id: string) => Promise<void>;
  autosave: () => void;
  restoreRecovery: () => Promise<void>;
  discardRecovery: () => void;
  closeDocument: () => Promise<boolean>;
}

const STORAGE_PREFIX = "nite:doc:";
const RECENTS_KEY = "nite:recents";
const SESSION_KEY = "nite:session";
const RECOVERY_KEY = "nite:recovery";
const VIEW_KEY = "nite:view:";

const readRecents = (): RecentFile[] => {
  if (typeof localStorage === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(RECENTS_KEY) ?? "[]");
  } catch {
    return [];
  }
};

const persist = (doc: NiteDocument) => {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_PREFIX + doc.id, JSON.stringify(doc));
  localStorage.setItem(SESSION_KEY, doc.id);
  const recents = readRecents().filter((r) => r.id !== doc.id);
  recents.unshift({ id: doc.id, name: doc.name, updatedAt: doc.updatedAt });
  localStorage.setItem(RECENTS_KEY, JSON.stringify(recents.slice(0, 10)));
};

export const useEditor = create<EditorState>((set, get) => ({
  doc: createDocument(),
  dirty: false,
  ready: false,

  theme: "light",
  activeTab: "Home",
  leftTab: "pages",
  rightTab: "properties",
  leftOpen: true,
  rightOpen: true,
  assistantOpen: false,
  fileMenuOpen: false,

  zoom: 1,
  fitMode: "page",
  showGrid: false,
  showGuides: true,
  showRulers: true,
  paperTexture: false,
  snap: false,
  gridSize: 10,
  tool: "select",


  past: [],
  future: [],
  historyLog: [{ label: "Document created", at: Date.now() }],

  selectionVersion: 0,
  cursor: { x: 0, y: 0 },
  objectCount: 0,
  selectionCount: 0,

  metadata: emptyMetadata("Untitled Document"),
  snapshots: [],
  lastSavedAt: null,
  autosaveAt: null,
  recovery: null,
  exportOpen: false,
  printOpen: false,
  preflightOpen: false,
  findOpen: false,

  assets: [],
  recents: [],

  setUI: (p) => set(p as Partial<EditorState>),

  bootstrap: async () => {
    const recents = readRecents();
    let doc: NiteDocument | null = null;
    if (typeof localStorage !== "undefined") {
      const last = localStorage.getItem(SESSION_KEY);
      if (last) {
        try {
          doc = JSON.parse(localStorage.getItem(STORAGE_PREFIX + last) ?? "null");
        } catch {
          doc = null;
        }
      }
    }
    if (doc) set({ doc, metadata: emptyMetadata(doc.name) });
    let recovery: EditorState["recovery"] = null;
    if (typeof localStorage !== "undefined") {
      try {
        const raw = localStorage.getItem(RECOVERY_KEY);
        const parsed = raw
          ? (JSON.parse(raw) as { docId: string; name: string; at: number })
          : null;
        // Only offer recovery for a session that was not closed cleanly.
        if (parsed && parsed.docId !== doc?.id) recovery = parsed;
      } catch {
        recovery = null;
      }
      const view = localStorage.getItem(VIEW_KEY + (doc?.id ?? ""));
      if (view) {
        try {
          const { zoom } = JSON.parse(view) as { zoom?: number };
          if (typeof zoom === "number") set({ zoom, fitMode: "none" });
        } catch {
          /* ignore malformed view state */
        }
      }
    }
    set({ recents, ready: true, recovery });
    const active = get().doc;
    const page = active.pages.find((p) => p.id === active.activePageId) ?? active.pages[0];
    await C.loadPage(page.json, active.background);
    get().refreshSelection();
  },

  commit: (label) => {
    const { doc, past } = get();
    const json = C.serialize();
    const prev = doc.pages.find((p) => p.id === doc.activePageId);
    const entry: HistoryEntry = {
      label,
      pageId: doc.activePageId,
      json: JSON.stringify(prev?.json ?? { objects: [] }),
      at: Date.now(),
    };
    const pages = doc.pages.map((p) => (p.id === doc.activePageId ? { ...p, json } : p));
    const next = { ...doc, pages, updatedAt: Date.now() };
    set({
      doc: next,
      dirty: true,
      past: [...past, entry].slice(-100),
      future: [],
      historyLog: [{ label, at: Date.now() }, ...get().historyLog].slice(0, 60),
      objectCount: C.getCanvas()?.getObjects().length ?? 0,
    });
  },

  refreshSelection: () =>
    set((s) => ({
      selectionVersion: s.selectionVersion + 1,
      selectionCount: C.activeObjects().length,
      objectCount: C.getCanvas()?.getObjects().length ?? 0,
    })),

  undo: async () => {
    C.flushChange();
    const { past, doc } = get();
    const entry = past[past.length - 1];

    if (!entry) return;
    const current = C.serialize();
    const restored = JSON.parse(entry.json);
    const pages = doc.pages.map((p) => (p.id === entry.pageId ? { ...p, json: restored } : p));
    set({
      doc: { ...doc, pages },
      past: past.slice(0, -1),
      future: [...get().future, { ...entry, json: JSON.stringify(current) }],
      historyLog: [{ label: `Undo ${entry.label}`, at: Date.now() }, ...get().historyLog].slice(
        0,
        60,
      ),
    });
    if (entry.pageId === doc.activePageId) {
      await C.loadPage(restored, doc.background);
    }
    get().refreshSelection();
  },

  redo: async () => {
    C.flushChange();
    const { future, doc } = get();
    const entry = future[future.length - 1];

    if (!entry) return;
    const current = C.serialize();
    const restored = JSON.parse(entry.json);
    const pages = doc.pages.map((p) => (p.id === entry.pageId ? { ...p, json: restored } : p));
    set({
      doc: { ...doc, pages },
      future: future.slice(0, -1),
      past: [...get().past, { ...entry, json: JSON.stringify(current) }],
      historyLog: [{ label: `Redo ${entry.label}`, at: Date.now() }, ...get().historyLog].slice(
        0,
        60,
      ),
    });
    if (entry.pageId === doc.activePageId) {
      await C.loadPage(restored, doc.background);
    }
    get().refreshSelection();
  },

  newDocument: async (size, orientation, name) => {
    const doc = createDocument(name ?? "Untitled Document", size, orientation);
    set({
      doc,
      past: [],
      future: [],
      dirty: false,
      historyLog: [{ label: "New document", at: Date.now() }],
    });
    await C.loadPage({ objects: [] }, doc.background);
    get().refreshSelection();
  },

  applyTemplate: async (t) => {
    const doc = createDocument(t.name, t.size, t.orientation);
    const dims =
      t.orientation === "landscape"
        ? { w: Math.max(t.size.width, t.size.height), h: Math.min(t.size.width, t.size.height) }
        : { w: Math.min(t.size.width, t.size.height), h: Math.max(t.size.width, t.size.height) };
    set({
      doc,
      past: [],
      future: [],
      dirty: false,
      historyLog: [{ label: `Template: ${t.name}`, at: Date.now() }],
    });
    await C.loadPage({ objects: [] }, doc.background);
    const canvas = C.getCanvas();
    if (canvas) {
      C.withSuspended(() => {
        t.build(dims.w, dims.h, t.accent).forEach((spec) => {
          const obj = C.specToObject(spec);
          if (obj) canvas.add(obj);
        });
        canvas.requestRenderAll();
      });
      const json = C.serialize();
      set((s) => ({
        doc: {
          ...s.doc,
          pages: s.doc.pages.map((p) => (p.id === s.doc.activePageId ? { ...p, json } : p)),
        },
      }));
    }
    get().refreshSelection();
  },

  setPageSize: (size) => set((s) => ({ doc: { ...s.doc, pageSize: size }, dirty: true })),
  setOrientation: (o) => set((s) => ({ doc: { ...s.doc, orientation: o }, dirty: true })),
  setMargins: (m) =>
    set((s) => ({ doc: { ...s.doc, margins: { ...s.doc.margins, ...m } }, dirty: true })),
  setColumns: (n) => set((s) => ({ doc: { ...s.doc, columns: n }, dirty: true })),
  setBackground: (color) => {
    const canvas = C.getCanvas();
    if (canvas) {
      canvas.backgroundColor = color;
      canvas.requestRenderAll();
    }
    set((s) => ({ doc: { ...s.doc, background: color }, dirty: true }));
    get().commit("Background");
  },

  addWatermark: (label) => {
    const canvas = C.getCanvas();
    if (!canvas) return;
    const w = canvas.getWidth() / canvas.getZoom();
    const h = canvas.getHeight() / canvas.getZoom();
    const obj = C.specToObject({
      kind: "text",
      text: label,
      left: w / 2 - 220,
      top: h / 2 - 40,
      width: 440,
      fontSize: 64,
      fontWeight: "700",
      textAlign: "center",
      fill: "#000000",
      opacity: 0.08,
      angle: -30,
      name: "Watermark",
    });
    if (obj) C.addObject(obj, false);
  },

  addPage: async () => {
    const { doc } = get();
    const json = C.serialize();
    const page = emptyPage(doc.pages.length + 1);
    const pages = doc.pages.map((p) => (p.id === doc.activePageId ? { ...p, json } : p));
    set({ doc: { ...doc, pages: [...pages, page], activePageId: page.id }, dirty: true });
    await C.loadPage(page.json, doc.background);
    get().refreshSelection();
  },

  deletePage: async (id) => {
    const { doc } = get();
    if (doc.pages.length === 1) return;
    const idx = doc.pages.findIndex((p) => p.id === id);
    const pages = doc.pages.filter((p) => p.id !== id);
    const activePageId =
      doc.activePageId === id ? pages[Math.max(0, idx - 1)].id : doc.activePageId;
    set({ doc: { ...doc, pages, activePageId }, dirty: true });
    if (doc.activePageId === id) {
      await C.loadPage(pages.find((p) => p.id === activePageId)!.json, doc.background);
      get().refreshSelection();
    }
  },

  duplicatePage: async (id) => {
    const { doc } = get();
    const current =
      doc.activePageId === id ? C.serialize() : doc.pages.find((p) => p.id === id)!.json;
    const src = doc.pages.find((p) => p.id === id)!;
    const copy: NitePage = {
      id: uuid(),
      name: `${src.name} copy`,
      json: JSON.parse(JSON.stringify(current)),
    };
    const idx = doc.pages.findIndex((p) => p.id === id);
    const pages = [...doc.pages];
    pages.splice(idx + 1, 0, copy);
    set({ doc: { ...doc, pages }, dirty: true });
  },

  renamePage: (id, name) =>
    set((s) => ({
      doc: { ...s.doc, pages: s.doc.pages.map((p) => (p.id === id ? { ...p, name } : p)) },
      dirty: true,
    })),

  movePage: (id, dir) =>
    set((s) => {
      const pages = [...s.doc.pages];
      const i = pages.findIndex((p) => p.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= pages.length) return {} as never;
      [pages[i], pages[j]] = [pages[j], pages[i]];
      return { doc: { ...s.doc, pages }, dirty: true };
    }),

  gotoPage: async (id) => {
    const { doc } = get();
    if (id === doc.activePageId) return;
    const json = C.serialize();
    const thumb = await C.thumbnail();
    const pages = doc.pages.map((p) => (p.id === doc.activePageId ? { ...p, json, thumb } : p));
    set({ doc: { ...doc, pages, activePageId: id } });
    await C.loadPage(pages.find((p) => p.id === id)!.json, doc.background);
    get().refreshSelection();
  },

  setZoom: (z, fit = "none") => {
    const zoom = Math.min(8, Math.max(0.1, z));
    set({ zoom, fitMode: fit });
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(VIEW_KEY + get().doc.id, JSON.stringify({ zoom }));
      } catch {
        /* ignore quota errors — zoom persistence is best effort */
      }
    }
  },

  toggleTheme: () => {
    const theme = get().theme === "light" ? "dark" : "light";
    document.documentElement.classList.toggle("dark", theme === "dark");
    set({ theme });
  },

  addAsset: (name, url) => set((s) => ({ assets: [{ id: uuid(), name, url }, ...s.assets] })),

  saveDocument: (asName) => {
    const { doc } = get();
    const json = C.serialize();
    const pages = doc.pages.map((p) => (p.id === doc.activePageId ? { ...p, json } : p));
    const next = { ...doc, name: asName ?? doc.name, pages, updatedAt: Date.now() };
    persist(next);
    set({ doc: next, dirty: false, recents: readRecents() });
  },

  openDocumentData: async (data) => {
    set({
      doc: data,
      past: [],
      future: [],
      dirty: false,
      historyLog: [{ label: `Opened ${data.name}`, at: Date.now() }],
    });
    const page = data.pages.find((p) => p.id === data.activePageId) ?? data.pages[0];
    await C.loadPage(page.json, data.background);
    get().refreshSelection();
  },

  openRecent: async (id) => {
    if (typeof localStorage === "undefined") return;
    const raw = localStorage.getItem(STORAGE_PREFIX + id);
    if (!raw) return;
    await get().openDocumentData(JSON.parse(raw) as NiteDocument);
  },

  refreshRecents: () => set({ recents: readRecents() }),

  /* ---------------------------------------------------------------- */
  /* .nite package, autosave, recovery                                  */
  /* ---------------------------------------------------------------- */

  syncActivePage: () => {
    // make sure any coalesced edit has reached history before we snapshot
    C.flushChange();
    const { doc } = get();
    const json = C.serialize();

    const next = {
      ...doc,
      pages: doc.pages.map((p) => (p.id === doc.activePageId ? { ...p, json } : p)),
      updatedAt: Date.now(),
    };
    set({ doc: next });
    return next;
  },

  setMetadata: (patch) =>
    set((s) => ({ metadata: { ...s.metadata, ...patch, updatedAt: Date.now() }, dirty: true })),

  saveNitePackage: async (asName) => {
    const doc = get().syncActivePage();
    const named = asName ? { ...doc, name: asName } : doc;
    const state = get();
    const pkg: NitePackage = {
      document: named,
      metadata: {
        ...state.metadata,
        title: named.name,
        updatedAt: Date.now(),
        revision: state.metadata.revision + 1,
      },
      assets: state.assets.map((a) => ({
        id: a.id,
        name: a.name,
        kind: "image",
        linked: false,
        url: a.url,
        size: a.url.length,
        addedAt: Date.now(),
      })),
      fonts: [],
      snapshots: state.snapshots,
      settings: {
        zoom: state.zoom,
        showGrid: state.showGrid,
        showGuides: state.showGuides,
        showRulers: state.showRulers,
        paperTexture: state.paperTexture,
        snap: state.snap,
        gridSize: state.gridSize,
      },
      thumbnails: Object.fromEntries(
        named.pages.filter((p) => p.thumb).map((p) => [p.id, p.thumb as string]),
      ),
    };
    const blob = packNite(pkg);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${named.name.replace(/[\\/:*?"<>|]/g, "-")}.nite`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    persist(named);
    set({
      doc: named,
      metadata: pkg.metadata,
      dirty: false,
      lastSavedAt: Date.now(),
      recents: readRecents(),
    });
  },

  openNiteFile: async (file) => {
    const { pkg, warnings, recovered } = await readNite(file, file.name.replace(/\.nite$/i, ""));
    await get().openDocumentData(pkg.document);
    const settings = pkg.settings as { zoom?: number } | undefined;
    set({
      metadata: pkg.metadata,
      snapshots: pkg.snapshots ?? [],
      assets: (pkg.assets ?? [])
        .filter((a) => a.kind === "image" && a.url)
        .map((a) => ({ id: a.id, name: a.name, url: a.url })),
      zoom: typeof settings?.zoom === "number" ? settings.zoom : get().zoom,
      lastSavedAt: Date.now(),
      dirty: recovered,
    });
    if (warnings.length && typeof console !== "undefined") console.warn(warnings.join("\n"));
    return void warnings;
  },

  takeSnapshot: (label) => {
    const doc = get().syncActivePage();
    const snap: NiteSnapshot = {
      id: uuid(),
      label,
      at: Date.now(),
      pages: JSON.parse(JSON.stringify(doc.pages)),
    };
    set((s) => ({ snapshots: [snap, ...s.snapshots].slice(0, 40) }));
  },

  restoreSnapshot: async (id) => {
    const snap = get().snapshots.find((s) => s.id === id);
    if (!snap) return;
    const { doc } = get();
    const activePageId = snap.pages.some((p) => p.id === doc.activePageId)
      ? doc.activePageId
      : snap.pages[0].id;
    const pages = JSON.parse(JSON.stringify(snap.pages)) as NitePage[];
    const next: NiteDocument = { ...doc, pages, activePageId };
    set({
      doc: next,
      dirty: true,
      historyLog: [
        { label: `Restored “${snap.label}”`, at: Date.now() },
        ...get().historyLog,
      ].slice(0, 60),
    });
    await C.loadPage(next.pages.find((p) => p.id === activePageId)!.json, next.background);
    get().refreshSelection();
  },

  autosave: () => {
    if (typeof localStorage === "undefined") return;
    if (!get().dirty) return;
    const doc = get().syncActivePage();
    try {
      localStorage.setItem(STORAGE_PREFIX + doc.id, JSON.stringify(doc));
      localStorage.setItem(
        RECOVERY_KEY,
        JSON.stringify({ docId: doc.id, name: doc.name, at: Date.now() }),
      );
      localStorage.setItem(VIEW_KEY + doc.id, JSON.stringify({ zoom: get().zoom }));
      set({ autosaveAt: Date.now() });
    } catch {
      /* quota exceeded — keep editing, the user can still save manually */
    }
  },

  restoreRecovery: async () => {
    const rec = get().recovery;
    if (!rec) return;
    await get().openRecent(rec.docId);
    get().discardRecovery();
    set({
      dirty: true,
      historyLog: [{ label: "Recovered document", at: Date.now() }, ...get().historyLog],
    });
  },

  discardRecovery: () => {
    if (typeof localStorage !== "undefined") localStorage.removeItem(RECOVERY_KEY);
    set({ recovery: null });
  },

  closeDocument: async () => {
    if (get().dirty) {
      const keep = window.confirm(
        `“${get().doc.name}” has unsaved changes.\n\nClick OK to discard them, or Cancel to go back and save.`,
      );
      if (!keep) return false;
    }
    if (typeof localStorage !== "undefined") localStorage.removeItem(RECOVERY_KEY);
    await get().newDocument(PAGE_SIZES[0], "portrait");
    set({ metadata: emptyMetadata("Untitled Document"), snapshots: [], recovery: null });
    return true;
  },
}));
