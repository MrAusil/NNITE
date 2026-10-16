import { unzipSync, zipSync, strToU8, strFromU8 } from "fflate";
import type { NiteDocument, NitePage } from "../types";

/**
 * Professional .nite package format.
 *
 * A .nite file is a deflate-compressed archive:
 *
 *   manifest.json      – format id, version, checksum, file listing
 *   document.json      – document settings (everything except page content)
 *   pages.json         – page content (fabric JSON per page)
 *   metadata.json      – author, title, keywords, statistics
 *   settings.json      – per-document editor settings
 *   history.json       – named snapshots / version history
 *   assets/manifest.json + assets/<id>.txt – embedded or linked assets
 *   fonts/manifest.json – fonts referenced by the document
 *   thumbnails/page-N.png – per page previews
 *   preview.png        – document preview
 */

export const NITE_FORMAT = "nite-package";
export const NITE_VERSION = 2;

export interface NiteMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string[];
  company: string;
  createdAt: number;
  updatedAt: number;
  revision: number;
  application: string;
}

export interface NiteAssetRecord {
  id: string;
  name: string;
  kind: "image" | "vector" | "font" | "pattern" | "other";
  linked: boolean;
  /** data URL when embedded, remote URL when linked */
  url: string;
  size: number;
  addedAt: number;
  favorite?: boolean;
  usedCount?: number;
}

export interface NiteSnapshot {
  id: string;
  label: string;
  at: number;
  pages: NitePage[];
}

export interface NitePackage {
  document: NiteDocument;
  metadata: NiteMetadata;
  assets: NiteAssetRecord[];
  fonts: string[];
  snapshots: NiteSnapshot[];
  settings: Record<string, unknown>;
  preview?: string;
  thumbnails: Record<string, string>;
}

export interface NiteManifest {
  format: string;
  version: number;
  checksum: number;
  createdWith: string;
  files: string[];
  pageCount: number;
}

export const emptyMetadata = (title: string): NiteMetadata => ({
  title,
  author: "",
  subject: "",
  keywords: [],
  company: "",
  createdAt: Date.now(),
  updatedAt: Date.now(),
  revision: 1,
  application: "NITE",
});

/** Deterministic FNV-1a checksum used to detect corrupted packages. */
export function checksum(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/* ------------------------------------------------------------------ */
/* Writing                                                             */
/* ------------------------------------------------------------------ */

export function packNite(pkg: NitePackage): Blob {
  const { pages, ...documentSettings } = pkg.document;
  const documentJson = JSON.stringify(documentSettings);
  const pagesJson = JSON.stringify(pages);

  const files: Record<string, Uint8Array> = {
    "document.json": strToU8(documentJson),
    "pages.json": strToU8(pagesJson),
    "metadata.json": strToU8(JSON.stringify(pkg.metadata)),
    "settings.json": strToU8(JSON.stringify(pkg.settings)),
    "history.json": strToU8(JSON.stringify(pkg.snapshots)),
    "assets/manifest.json": strToU8(JSON.stringify(pkg.assets)),
    "fonts/manifest.json": strToU8(JSON.stringify(pkg.fonts)),
  };

  pkg.assets.forEach((a) => {
    files[`assets/${a.kind}s/${a.id}.txt`] = strToU8(a.url);
  });
  Object.entries(pkg.thumbnails).forEach(([pageId, dataUrl]) => {
    files[`thumbnails/${pageId}.txt`] = strToU8(dataUrl);
  });
  if (pkg.preview) files["preview.txt"] = strToU8(pkg.preview);

  const manifest: NiteManifest = {
    format: NITE_FORMAT,
    version: NITE_VERSION,
    checksum: checksum(documentJson + pagesJson),
    createdWith: "NITE 1.0",
    files: Object.keys(files).sort(),
    pageCount: pages.length,
  };
  files["manifest.json"] = strToU8(JSON.stringify(manifest, null, 2));

  const zipped = zipSync(files, { level: 6 });
  return new Blob([zipped as unknown as BlobPart], { type: "application/x-nite" });
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

export interface NiteReadResult {
  pkg: NitePackage;
  manifest: NiteManifest | null;
  /** true when the archive checksum did not match and content was recovered */
  recovered: boolean;
  warnings: string[];
}

const parse = <T,>(raw: string | undefined, fallback: T): T => {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

export async function readNite(file: File | Blob, fallbackName = "Recovered document"): Promise<NiteReadResult> {
  const buffer = new Uint8Array(await file.arrayBuffer());
  const warnings: string[] = [];

  // Legacy v1 files are plain JSON — keep them openable.
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    const text = strFromU8(buffer);
    const legacy = parse<{ document?: NiteDocument } & Partial<NiteDocument>>(text, {});
    const document = (legacy.document ?? (legacy as NiteDocument)) as NiteDocument;
    if (!document?.pages?.length) throw new Error("This file is not a valid NITE document");
    warnings.push("Opened a version 1 document — it will be upgraded on the next save.");
    return {
      pkg: {
        document,
        metadata: emptyMetadata(document.name ?? fallbackName),
        assets: [],
        fonts: [],
        snapshots: [],
        settings: {},
        thumbnails: {},
      },
      manifest: null,
      recovered: false,
      warnings,
    };
  }

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(buffer);
  } catch {
    throw new Error("The .nite package is corrupted and cannot be opened");
  }

  const text = (name: string) => (entries[name] ? strFromU8(entries[name]) : undefined);
  const manifest = parse<NiteManifest | null>(text("manifest.json"), null);
  const documentJson = text("document.json");
  const pagesJson = text("pages.json");

  if (!documentJson || !pagesJson) {
    throw new Error("The .nite package is missing its document content");
  }

  let recovered = false;
  if (manifest && manifest.checksum !== checksum(documentJson + pagesJson)) {
    recovered = true;
    warnings.push("Checksum mismatch — the document was opened in recovery mode.");
  }
  if (manifest && manifest.version > NITE_VERSION) {
    warnings.push(
      `This document was created with a newer version (${manifest.version}). Unknown data is preserved but ignored.`,
    );
  }

  const settingsPart = parse<Partial<NiteDocument>>(documentJson, {});
  const pages = parse<NitePage[]>(pagesJson, []);
  if (!pages.length) throw new Error("The .nite package contains no pages");

  const document = {
    ...(settingsPart as NiteDocument),
    pages,
    name: settingsPart.name ?? fallbackName,
    activePageId: pages.some((p) => p.id === settingsPart.activePageId)
      ? settingsPart.activePageId!
      : pages[0].id,
  } as NiteDocument;

  const thumbnails: Record<string, string> = {};
  Object.keys(entries)
    .filter((k) => k.startsWith("thumbnails/"))
    .forEach((k) => {
      thumbnails[k.replace("thumbnails/", "").replace(/\.txt$/, "")] = strFromU8(entries[k]);
    });

  return {
    pkg: {
      document,
      metadata: parse<NiteMetadata>(text("metadata.json"), emptyMetadata(document.name)),
      assets: parse<NiteAssetRecord[]>(text("assets/manifest.json"), []),
      fonts: parse<string[]>(text("fonts/manifest.json"), []),
      snapshots: parse<NiteSnapshot[]>(text("history.json"), []),
      settings: parse<Record<string, unknown>>(text("settings.json"), {}),
      preview: text("preview.txt"),
      thumbnails,
    },
    manifest,
    recovered,
    warnings,
  };
}

/* ------------------------------------------------------------------ */
/* Validation / packaging report                                       */
/* ------------------------------------------------------------------ */

export interface PackageReport {
  ok: boolean;
  pageCount: number;
  objectCount: number;
  assetCount: number;
  missingAssets: string[];
  fonts: string[];
  approximateSize: number;
}

export function validatePackage(pkg: NitePackage): PackageReport {
  const countObjects = (json: unknown): number => {
    const objects = (json as { objects?: unknown[] } | undefined)?.objects ?? [];
    return objects.reduce<number>(
      (sum, o) => sum + 1 + countObjects(o as { objects?: unknown[] }),
      0,
    );
  };
  const objectCount = pkg.document.pages.reduce((sum, p) => sum + countObjects(p.json), 0);
  const missingAssets = pkg.assets.filter((a) => !a.url).map((a) => a.name);
  const approximateSize =
    JSON.stringify(pkg.document).length + pkg.assets.reduce((s, a) => s + (a.size || a.url.length), 0);
  return {
    ok: missingAssets.length === 0,
    pageCount: pkg.document.pages.length,
    objectCount,
    assetCount: pkg.assets.length,
    missingAssets,
    fonts: pkg.fonts,
    approximateSize,
  };
}
